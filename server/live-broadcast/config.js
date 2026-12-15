'use strict';

const fs = require('node:fs');
const net = require('node:net');
const jwt = require('jsonwebtoken');

const MIME = 'application/x-st-live-broadcast';
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const CONTENT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function loadProfiles(env = process.env) {
  const profiles = new Map();
  if (env.ST_LIVE_BROADCAST_MOCK === '1') {
    const localRtc = env.ST_LIVE_BROADCAST_LOCAL_RTC === '1';
    profiles.set('mock', { id: 'mock', name: localRtc ? 'Local WebRTC demo' : 'Simulated broadcast', mock: true, localRtc });
  }
  const file = env.ST_LIVE_BROADCAST_PROFILES_FILE;
  if (!file) return profiles;
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(list) || list.length > 50) throw new Error('Expected at most 50 live broadcast profiles');
  for (const row of list) {
    if (!row || typeof row.id !== 'string' || !ID.test(row.id) || profiles.has(row.id) ||
        typeof row.name !== 'string' || !row.name.trim() || row.name.length > 100 ||
        !Array.isArray(row.applications) || !row.applications.length ||
        row.applications.some(app => typeof app !== 'string' || !ID.test(app)) ||
        (row.workspaceIds !== undefined && (!Array.isArray(row.workspaceIds) ||
          row.workspaceIds.some(id => typeof id !== 'string' || !ID.test(id))))) {
      throw new Error('Invalid live broadcast profile identifier, applications or workspace list');
    }
    const endpoint = typeof row.origin === 'string' && URL.parse(row.origin);
    if (!endpoint || endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
        endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
      throw new Error('Live broadcast profile requires an HTTPS origin');
    }
    if (net.isIP(endpoint.hostname.replace(/^\[|\]$/g, ''))) {
      // Browsers and WebViews check the certificate name against the address they connect to.
      console.warn('[live-broadcast] profile ' + row.id + ' uses the IP address ' + endpoint.hostname +
        '; its TLS certificate must list that address or playback will fail. Prefer the certificate\'s hostname.');
    }
    if (!['jwt', 'network'].includes(row.authentication)) throw new Error('Invalid live broadcast authentication');
    const key = typeof row.jwtSecretEnv === 'string' && /^ST_LIVE_AMS_SECRET_[A-Z0-9_]+$/.test(row.jwtSecretEnv)
      ? env[row.jwtSecretEnv] : null;
    if (row.authentication === 'jwt' && (!key || Buffer.byteLength(key) < 32)) {
      throw new Error('Live broadcast JWT secret must have at least 32 bytes');
    }
    if (row.authentication === 'jwt' && row.hls === true) throw new Error('Enable HLS on a network-restricted profile');
    const stun = row.stun || [];
    if (!Array.isArray(stun) || stun.length > 4 ||
        stun.some(value => typeof value !== 'string' || !/^stuns?:[A-Za-z0-9.\-\[\]:]{1,200}$/.test(value))) {
      throw new Error('Invalid live broadcast STUN list');
    }
    profiles.set(row.id, {
      id: row.id, name: row.name, applications: row.applications, workspaceIds: row.workspaceIds,
      origin: endpoint.origin, authentication: row.authentication, key,
      hls: row.hls === true, iceServers: stun.map(urls => ({ urls })),
    });
  }
  return profiles;
}

const profiles = loadProfiles();

function profileFor(id, workspaceId) {
  const profile = profiles.get(id);
  return profile && (!profile.workspaceIds || profile.workspaceIds.includes(workspaceId)) ? profile : null;
}

function bad(message) {
  throw Object.assign(new Error(message), { status: 400, expose: true });
}

function normalize(row, profile) {
  const name = typeof row.name === 'string' && row.name.trim();
  if (!name || name.length > 160 || /[\x00-\x1f\x7f]/.test(name)) bad('Enter a broadcast name between 1 and 160 characters');
  if (!profile) bad('Select an available server profile');
  const { application, streamId, protocol, display, volume, audio, reconnect, hlsFallback, adaptive } = row;
  const fallbackImageId = row.fallbackImageId || null;
  if (typeof application !== 'string' || !ID.test(application) ||
      (!profile.mock && !profile.applications.includes(application))) bad('Select an approved application');
  if (typeof streamId !== 'string' || !ID.test(streamId) || ['constructor', '__proto__', 'prototype', 'length'].includes(streamId) ||
      Object.hasOwn(Array.prototype, streamId) || Object.hasOwn(Object.prototype, streamId) ||
      (/^[1-9]\d+$/.test(streamId) && Number(streamId) > 1_000_000 && Number(streamId) < 4294967295)) {
    bad('Enter a compatible stream ID');
  }
  if (!['auto', 'webrtc', 'hls'].includes(protocol) || (protocol === 'hls' && !profile.hls)) bad('Unsupported protocol for this profile');
  if (!['fit', 'fill', 'stretch'].includes(display)) bad('Invalid display mode');
  if (!Number.isInteger(volume) || volume < 0 || volume > 100) bad('Volume must be an integer from 0 to 100');
  if ([audio, reconnect, hlsFallback, adaptive].some(value => typeof value !== 'boolean')) bad('Invalid playback toggle');
  if (hlsFallback && (protocol !== 'auto' || !profile.hls)) bad('HLS fallback requires Auto and an HLS profile');
  if (adaptive && (!profile.hls || (!hlsFallback && protocol !== 'hls'))) bad('Adaptive manifest requires HLS playback');
  if (fallbackImageId && (typeof fallbackImageId !== 'string' || !CONTENT_ID.test(fallbackImageId))) bad('Invalid fallback image');
  return { name, profileId: profile.id, application, streamId, protocol, display, volume, audio, reconnect, hlsFallback, adaptive, fallbackImageId };
}

function hlsUrl(profile, settings) {
  return new URL('/' + settings.application + '/streams/' + settings.streamId +
    (settings.adaptive ? '_adaptive' : '') + '.m3u8', profile.origin);
}

function playback(profile, settings) {
  const { streamId, display, volume, audio, reconnect } = settings;
  const selected = { streamId, display, volume, audio, reconnect, fallbackImage: Boolean(settings.fallbackImageId) };
  if (profile.mock) return { ...selected, protocols: ['mock'], localRtc: Boolean(profile.localRtc) };
  const protocols = settings.protocol === 'hls' ? ['hls'] : ['webrtc'];
  if (settings.protocol === 'auto' && settings.hlsFallback) protocols.push('hls');
  const endpoints = { protocols };
  if (protocols.includes('webrtc')) {
    endpoints.websocket = 'wss://' + new URL(profile.origin).host + '/' + settings.application + '/websocket';
    endpoints.iceServers = profile.iceServers;
    if (profile.key) {
      // Ant Media's stream JWT convention uses streamId, type and exp (seconds).
      endpoints.token = jwt.sign({ streamId, type: 'play' }, profile.key, {
        algorithm: 'HS256', expiresIn: 90, noTimestamp: true,
      });
    }
  }
  if (protocols.includes('hls')) endpoints.hls = hlsUrl(profile, settings).href;
  return { ...selected, ...endpoints };
}

module.exports = { MIME, ID, CONTENT_ID, profiles, loadProfiles, profileFor, normalize, hlsUrl, playback };
