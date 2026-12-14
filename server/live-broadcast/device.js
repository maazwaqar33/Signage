'use strict';

const crypto = require('node:crypto');
const { db } = require('../db/database');
const { platformFamily, supports } = require('../lib/player-capabilities');
const { MIME, profiles, profileFor } = require('./config');

const PREFIX = 'live-';
const broadcastOf = db.prepare(`
  SELECT c.id, c.workspace_id, c.filename, b.settings
  FROM live_broadcasts b JOIN content c ON c.id = b.content_id
  WHERE c.id = ? AND c.mime_type = ?
`);
const deviceOf = db.prepare('SELECT * FROM devices WHERE id = ? AND blocked = 0');

function broadcast(id) {
  const row = broadcastOf.get(id, MIME);
  if (!row) return null;
  const settings = JSON.parse(row.settings);
  const profile = profileFor(settings.profileId, row.workspace_id);
  return profile ? { ...row, profile, settings } : null;
}

function panelToken(device, id) {
  return crypto.createHmac('sha256', device.device_token)
    .update(JSON.stringify(['live-broadcast:panel:v1', device.id, device.workspace_id, id]))
    .digest('base64url');
}

function sameToken(received, expected) {
  return typeof received === 'string' && /^[A-Za-z0-9_-]{43}$/.test(received) &&
    crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

// These are the canonical assignment and campaign item lists. Leave specialized
// trigger and kiosk-attract renderers outside the initial compatibility scope.
function itemsIn(payload) {
  const campaign = require('../lib/campaign');
  return [...(payload.assignments || []), ...campaign.campaignItems(payload.campaign)];
}

function adaptPayload(payload, deviceId) {
  if (!itemsIn(payload).some(item => item?.mime_type === MIME)) return payload;
  const device = profiles.size && deviceOf.get(deviceId);
  const supported = device?.device_token && ['web', 'android'].includes(platformFamily(device)) &&
    supports(device, 'playback.widget');
  const seen = new Map();
  function adapt(item) {
    if (item?.mime_type !== MIME) return item;
    if (supported && !seen.has(item.content_id)) seen.set(item.content_id, broadcast(item.content_id));
    const live = seen.get(item.content_id);
    if (!live || live.workspace_id !== device.workspace_id) return null;
    return {
      ...item,
      widget_id: PREFIX + live.id,
      widget_type: 'live-broadcast',
      widget_panel: panelToken(device, live.id),
      widget_allow_same_origin: true,
      widget_rev: item.content_rev || 0,
    };
  }
  payload.assignments = (payload.assignments || []).map(adapt).filter(Boolean);
  if (payload.campaign) {
    payload.campaign.steps = payload.campaign.steps.flatMap(step => {
      if (step.type === 'item') {
        const item = adapt(step.item);
        return item ? [{ ...step, item }] : [];
      }
      const zones = Object.fromEntries(Object.entries(step.zones || {}).map(([zone, items]) =>
        [zone, items.map(adapt).filter(Boolean)]));
      return [{ ...step, zones }];
    });
  }
  return payload;
}

function authenticateDevice(deviceId, live, token) {
  const device = deviceOf.get(deviceId);
  if (!device?.device_token || device.workspace_id !== live.workspace_id ||
      !sameToken(token, panelToken(device, live.id))) return null;
  const payload = require('../ws/deviceSocket').buildPlaylistPayload(device.id);
  const assigned = itemsIn(payload).some(item => item?.widget_id === PREFIX + live.id &&
    sameToken(item.widget_panel, token));
  return assigned ? device : null;
}

module.exports = { PREFIX, broadcast, adaptPayload, authenticateDevice };
