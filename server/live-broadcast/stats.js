'use strict';

const { db } = require('../db/database');

function boundedEnv(name, fallback, min, max) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

const seconds = boundedEnv('ST_LIVE_BROADCAST_STATS_SECONDS', 0, 0, 300);
const interval = seconds === 0 ? 0 : Math.max(15, seconds);
const retention = boundedEnv('ST_LIVE_BROADCAST_RETENTION_HOURS', 72, 1, 720) * 3600;
const states = new Set(['connecting', 'reconnecting', 'standby', 'playing', 'failed', 'denied']);
const protocols = new Set(['webrtc', 'hls', 'mock']);
const errors = new Set(['authorization', 'session', 'transport', 'stall', 'media', 'signaling', 'unsupported', 'heartbeat']);
const metricLimits = {
  width: 16384, height: 16384, fps: 1000, packetsLost: 1e9, jitterMs: 60000,
  rttMs: 60000, bitrateKbps: 1e6, droppedFrames: 1e10, reconnections: 1e7,
};

function sanitize(input) {
  if (!input || !states.has(input.state)) return null;
  const result = { state: input.state };
  if (protocols.has(input.protocol)) result.protocol = input.protocol;
  if (errors.has(input.error)) result.error = input.error;
  for (const [key, max] of Object.entries(metricLimits)) {
    const value = input[key];
    if (Number.isFinite(value) && value >= 0 && value <= max) result[key] = Math.round(value * 10) / 10;
  }
  return result;
}

function record(device, live, metrics, now = Math.floor(Date.now() / 1000)) {
  if (!interval) return;
  db.prepare(`
    INSERT INTO live_broadcast_stats (device_id, content_id, updated_at, last_playing_at, metrics)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (device_id, content_id) DO UPDATE SET updated_at = excluded.updated_at,
      last_playing_at = COALESCE(excluded.last_playing_at, live_broadcast_stats.last_playing_at),
      metrics = excluded.metrics
    WHERE excluded.updated_at - live_broadcast_stats.updated_at >= ?
       OR json_extract(excluded.metrics, '$.state') IS NOT json_extract(live_broadcast_stats.metrics, '$.state')
  `).run(device.id, live.id, now, metrics.state === 'playing' ? now : null, JSON.stringify(metrics), Math.min(interval, 10));
}

function list(workspaceId, now = Math.floor(Date.now() / 1000)) {
  return db.prepare(`
    SELECT s.device_id, d.name AS device, d.status AS device_status, c.filename AS broadcast,
      s.updated_at, s.last_playing_at, s.metrics, t.cpu_usage, t.ram_free_mb, t.ram_total_mb, t.reported_at AS device_reported_at
    FROM live_broadcast_stats s JOIN devices d ON d.id = s.device_id
    JOIN content c ON c.id = s.content_id
    LEFT JOIN device_telemetry t ON t.id = (
      SELECT id FROM device_telemetry WHERE device_id = d.id ORDER BY reported_at DESC, id DESC LIMIT 1
    )
    WHERE d.workspace_id = ? AND c.workspace_id = ? AND s.updated_at >= ?
    ORDER BY s.updated_at DESC, s.device_id LIMIT 200
  `).all(workspaceId, workspaceId, now - retention).map(row => ({ ...row, metrics: JSON.parse(row.metrics) }));
}

function prune(now = Math.floor(Date.now() / 1000)) {
  // Bound SQLite write lock time, including the first run after reducing retention.
  db.prepare(`
    DELETE FROM live_broadcast_stats WHERE rowid IN (
      SELECT rowid FROM live_broadcast_stats WHERE updated_at < ? ORDER BY updated_at LIMIT 1000
    )
  `).run(now - retention);
}

module.exports = { interval, sanitize, record, list, prune };
