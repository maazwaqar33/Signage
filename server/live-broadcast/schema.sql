CREATE TABLE IF NOT EXISTS live_broadcasts (
  content_id TEXT PRIMARY KEY REFERENCES content(id) ON DELETE CASCADE,
  settings TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS live_broadcast_stats (
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  content_id TEXT NOT NULL REFERENCES content(id) ON DELETE CASCADE,
  updated_at INTEGER NOT NULL,
  last_playing_at INTEGER,
  metrics TEXT NOT NULL,
  PRIMARY KEY (device_id, content_id)
);

CREATE INDEX IF NOT EXISTS live_broadcast_stats_expiry ON live_broadcast_stats(updated_at);
