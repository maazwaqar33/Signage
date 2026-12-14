'use strict';

const path = require('node:path');
const { db } = require('../db/database');
const config = require('../config');
const { CONTENT_ID } = require('./config');

const IMAGE_RULES = `
  workspace_id = ? AND filepath != '' AND remote_url IS NULL
  AND mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
  AND file_size BETWEEN 1 AND 10000000 AND COALESCE(is_active, 1) = 1
  AND (expires_at IS NULL OR expires_at > CAST(strftime('%s','now') AS INTEGER))
`;

function images(workspaceId) {
  return db.prepare('SELECT id, filename FROM content WHERE ' + IMAGE_RULES + ' ORDER BY filename, id LIMIT 100').all(workspaceId);
}

function image(workspaceId, id) {
  if (typeof id !== 'string' || !CONTENT_ID.test(id)) return null;
  return db.prepare('SELECT filepath, mime_type FROM content WHERE ' + IMAGE_RULES + ' AND id = ?').get(workspaceId, id);
}

function send(res, workspaceId, id) {
  const row = image(workspaceId, id);
  if (!row) return res.sendStatus(404);
  const filename = path.basename(row.filepath);
  if (!/^[A-Za-z0-9_.-]{1,255}$/.test(filename)) return res.sendStatus(404);
  res.set('Content-Type', row.mime_type);
  return res.sendFile(filename, { root: config.contentDir, cacheControl: false, lastModified: false }, error => {
    if (error && !res.headersSent) res.sendStatus(404);
  });
}

module.exports = { images, image, send };
