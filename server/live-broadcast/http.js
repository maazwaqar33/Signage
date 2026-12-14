'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const config = require('../config');
const { db } = require('../db/database');
const { resourceAccess } = require('../lib/tenancy');
const { ID, CONTENT_ID, profiles, profileFor, normalize, playback } = require('./config');
const { PREFIX, broadcast, authenticateDevice } = require('./device');
const stats = require('./stats');
const fallback = require('./fallback');

const ROOT = '/live-broadcast';
const PUBLIC = path.join(__dirname, 'public');
const assets = {
  'ant-media.js': require.resolve('@antmedia/webrtc_adaptor/package.json').replace(/package\.json$/, 'dist/browser/webrtc_adaptor.js'),
  'hls.js': path.join(path.dirname(require.resolve('hls.js')), 'hls.min.js'),
};
const previewKey = crypto.createHmac('sha256', config.jwtSecret).update('live-broadcast:preview:v1').digest();

function lease(settings, workspace) {
  const grant = jwt.sign({ settings, workspace }, previewKey, {
    algorithm: 'HS256', audience: 'live-broadcast-preview', expiresIn: 120,
  });
  return ROOT + '/player#grant=' + encodeURIComponent(grant);
}

function transport(req, res, next) {
  const mockOnly = profiles.size === 1 && profiles.has('mock');
  const host = req.hostname;
  const loopback = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip);
  if (req.secure || (mockOnly && loopback)) return next();
  return res.status(403).json({ error: 'HTTPS is required for Live Broadcast' });
}

function page(req, res) {
  const id = req.params.id;
  const device = typeof id === 'string' && id.startsWith(PREFIX) ? broadcast(id.slice(PREFIX.length)) : null;
  const origins = !id ? [...profiles.values()] : device ? [device.profile] : [];
  const https = [...new Set(origins.filter(profile => profile.origin).map(profile => profile.origin))];
  const wss = https.map(origin => origin.replace(/^https:/, 'wss:'));
  res.set({
    'Content-Security-Policy': [
      "default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'",
      "script-src 'self'", "style-src 'self'", "object-src 'none'", "img-src 'self' blob:",
      ["media-src 'self' blob:", ...https].join(' '),
      ["connect-src 'self'", ...https, ...wss].join(' '),
    ].join('; '),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), autoplay=(self), fullscreen=(self)',
    'X-Frame-Options': 'SAMEORIGIN',
  });
  return res.sendFile('index.html', { root: PUBLIC, lastModified: false, cacheControl: false });
}

function auth(req, res, next) {
  const token = /^Bearer ([A-Za-z0-9_.-]{1,3000})$/.exec(req.get('Authorization') || '')?.[1];
  if (!token) return res.sendStatus(401);
  if (token.includes('.')) {
    let preview;
    try {
      preview = jwt.verify(token, previewKey, { algorithms: ['HS256'], audience: 'live-broadcast-preview' });
    } catch {
      return res.sendStatus(401);
    }
    const profile = profileFor(preview.settings.profileId, preview.workspace);
    if (!profile) return res.sendStatus(404);
    req.live = { profile, workspace_id: preview.workspace, settings: normalize(preview.settings, profile) };
    return next();
  }
  const { deviceId, contentId } = req.body || {};
  if (typeof deviceId !== 'string' || !ID.test(deviceId) ||
      typeof contentId !== 'string' || !CONTENT_ID.test(contentId)) return res.sendStatus(401);
  const live = broadcast(contentId);
  const device = live && authenticateDevice(deviceId, live, token);
  if (!device) return res.sendStatus(404);
  req.live = live;
  req.liveDevice = device;
  return next();
}

function mount(app) {
  const router = express.Router();
  router.use(transport);
  router.get('/player', page);
  router.get(['/player.mjs', '/recovery.mjs', '/player.css'], (req, res) => {
    res.sendFile(req.path.slice(1), { root: PUBLIC });
  });
  for (const [name, file] of Object.entries(assets)) {
    router.get('/vendor/' + name, (_req, res) => res.sendFile(file));
  }
  const perClient = rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-8', legacyHeaders: false,
    validate: { trustProxy: false, xForwardedForHeader: false } });
  router.post(['/session', '/heartbeat', '/stats', '/fallback-image'], perClient, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!req.is('application/json')) return res.sendStatus(415);
    if (req.get('Sec-Fetch-Site') === 'cross-site') return res.sendStatus(403);
    next();
  }, auth);
  router.post('/session', (req, res) => res.json({
    ...playback(req.live.profile, req.live.settings),
    statsSeconds: req.liveDevice ? stats.interval : 0,
    revision: revision(req.live),
  }));
  router.post('/heartbeat', (req, res) => {
    return req.body.revision === revision(req.live) ? res.sendStatus(204) : res.sendStatus(409);
  });
  router.post('/fallback-image', (req, res) => fallback.send(res, req.live.workspace_id, req.live.settings.fallbackImageId));
  router.post('/stats', (req, res) => {
    if (!req.liveDevice || !stats.interval) return res.sendStatus(403);
    const value = stats.sanitize(req.body?.metrics);
    if (!value) return res.sendStatus(400);
    stats.record(req.liveDevice, req.live, value);
    return res.sendStatus(204);
  });
  router.use((_req, res) => res.sendStatus(404));
  app.use(ROOT, router);
  app.get('/api/widgets/:id/render', (req, res, next) => {
    if (!req.params.id.startsWith(PREFIX) || !CONTENT_ID.test(req.params.id.slice(PREFIX.length))) return next();
    return transport(req, res, () => page(req, res));
  });
  const pruneTimer = setInterval(() => {
    try { stats.prune(); } catch { console.warn('[live-broadcast] Retention sweep will retry'); }
  }, 120_000);
  pruneTimer.unref();
}

function revision(live) {
  return crypto.createHash('sha256').update(JSON.stringify(live.settings)).digest('base64url');
}

function workspaceAccess(req) {
  if (!req.workspaceId) return null;
  const ws = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(req.workspaceId);
  return resourceAccess(req, ws);
}

module.exports = { mount, lease, transport, workspaceAccess };
