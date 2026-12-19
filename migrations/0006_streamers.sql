-- Society MLBB - Streamers parceiros (curadoria manual, sem integra??o com APIs externas).
-- Selo de parceiro vem do banco (status approved), nunca hardcoded.

CREATE TABLE IF NOT EXISTS streamer_applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  platform TEXT NOT NULL,
  channel_name TEXT NOT NULL,
  channel_url TEXT NOT NULL,
  lane TEXT,
  main_hero TEXT,
  schedule TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  featured_priority INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by TEXT REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_streamers_user ON streamer_applications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_streamers_status ON streamer_applications(status, featured_priority DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_streamers_one_pending ON streamer_applications(user_id) WHERE status = 'pending';
