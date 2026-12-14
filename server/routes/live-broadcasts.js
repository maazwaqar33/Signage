'use strict';

const { randomUUID } = require('node:crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { db } = require('../db/database');
const { MIME, CONTENT_ID, profiles, profileFor, normalize, hlsUrl } = require('../live-broadcast/config');
const { lease, transport, workspaceAccess } = require('../live-broadcast/http');
const { diagnose } = require('../live-broadcast/diagnose');
const stats = require('../live-broadcast/stats');
const fallback = require('../live-broadcast/fallback');
const router = express.Router();
router.use(require('../lib/backstop-limiter'));
router.use(transport, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const context = workspaceAccess(req);
  if (!context) return res.sendStatus(404);
  req.liveCanWrite = context.actingAs || ['workspace_admin', 'workspace_editor'].includes(context.workspaceRole);
  next();
});

function write(req, res, next) {
  if (!req.liveCanWrite) return res.sendStatus(403);
  if (!req.is('application/json')) return res.sendStatus(415);
  next();
}

function profileInput(req) {
  const input = req.body || {};
  const profile = profileFor(input.profileId, req.workspaceId);
  const settings = normalize(input, profile);
  if (settings.fallbackImageId && !fallback.image(req.workspaceId, settings.fallbackImageId)) {
    throw Object.assign(new Error('Choose a current image uploaded to this workspace'), { status: 400, expose: true });
  }
  return { profile, settings };
}

function find(req, res, next) {
  const id = req.params.id;
  if (!CONTENT_ID.test(id)) return res.sendStatus(404);
  const row = db.prepare(`
    SELECT b.settings, c.*
    FROM live_broadcasts b JOIN content c ON c.id = b.content_id
    WHERE c.id = ? AND c.workspace_id = ? AND c.mime_type = ?
  `).get(id, req.workspaceId, MIME);
  if (!row) return res.sendStatus(404);
  req.liveBroadcast = row;
  next();
}

router.get('/options', (req, res) => {
  const visible = [...profiles.values()].filter(profile => profileFor(profile.id, req.workspaceId));
  res.json({
    canWrite: Boolean(req.liveCanWrite),
    statsInterval: stats.interval,
    fallbackImages: fallback.images(req.workspaceId),
    profiles: visible.map(({ id, name, applications, mock, authentication, hls, origin }) => ({
      id, name, applications: applications || ['live'], mock: Boolean(mock), authentication, hls: Boolean(hls),
      ...(req.liveCanWrite && origin ? { origin } : {}),
    })),
  });
});

router.get('/diagnostics', (req, res) => res.json({ devices: stats.list(req.workspaceId) }));

router.post('/preview', write, (req, res) => {
  const { settings } = profileInput(req);
  return res.json({ url: lease(settings, req.workspaceId) });
});

const probeLimit = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false,
  validate: { trustProxy: false, xForwardedForHeader: false } });
router.post('/diagnose', write, probeLimit, async (req, res) => {
  const { profile, settings } = profileInput(req);
  if (!profile.hls) return res.status(400).json({ error: 'Diagnostics require a profile approved for HLS' });
  const playerOrigin = req.get('Origin');
  const origin = playerOrigin && URL.parse(playerOrigin)?.origin === playerOrigin && /^https:\/\//.test(playerOrigin) ? playerOrigin : undefined;
  const result = await diagnose(hlsUrl(profile, settings), origin);
  return res.json(result);
});

router.post('/', write, (req, res) => {
  const { settings } = profileInput(req);
  const folder = req.body.folder_id || null;
  if (folder && (typeof folder !== 'string' || !db.prepare(
    'SELECT 1 FROM content_folders WHERE id = ? AND workspace_id = ?',
  ).get(folder, req.workspaceId))) return res.status(400).json({ error: 'Invalid folder for this workspace' });
  const id = randomUUID();
  const item = db.transaction(() => {
    db.prepare(`
      INSERT INTO content (id, user_id, workspace_id, filename, filepath, mime_type, file_size, folder_id)
      VALUES (?, ?, ?, ?, '', ?, 0, ?)
    `).run(id, req.user.id, req.workspaceId, settings.name, MIME, folder);
    db.prepare('INSERT INTO live_broadcasts (content_id, settings) VALUES (?, ?)').run(id, JSON.stringify(settings));
    return db.prepare('SELECT * FROM content WHERE id = ?').get(id);
  })();
  require('../lib/revisions').recordCurrent(db, 'content', id, { actor: require('../lib/releases').actorOf(req), summary: 'Added Live Broadcast' });
  return res.status(201).json(item);
});

router.get('/:id', find, (req, res) => {
  res.json({ ...JSON.parse(req.liveBroadcast.settings), name: req.liveBroadcast.filename });
});

router.put('/:id', write, find, (req, res) => {
  const row = req.liveBroadcast;
  const corporate = require('../lib/corporate/guard');
  try {
    corporate.assertMediaWritable(req, 'content', row.id);
  } catch (error) {
    if (corporate.send(res, error, req)) return;
    throw error;
  }
  const policy = require('../lib/release-policy');
  if (!policy.mayChangeLiveUnreviewed(db, req.workspaceId, req.user)) {
    return res.status(403).json({ error: 'A reviewer must change playback settings in this workspace' });
  }
  const { settings } = profileInput(req);
  db.transaction(() => {
    db.prepare('UPDATE live_broadcasts SET settings = ? WHERE content_id = ?').run(JSON.stringify(settings), row.id);
    db.prepare('UPDATE content SET filename = ?, updated_at = CAST(strftime(\'%s\',\'now\') AS INTEGER) WHERE id = ?').run(settings.name, row.id);
  })();
  return res.json({ id: row.id });
});

module.exports = router;
