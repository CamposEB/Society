-- Uma fila e uma partida oficial em andamento por vez.
CREATE TABLE custom_queue (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  game_rank TEXT NOT NULL,
  main_lane TEXT NOT NULL,
  alt_lane TEXT NOT NULL CHECK (alt_lane <> main_lane),
  joined_at INTEGER NOT NULL,
  checked_at INTEGER
);

CREATE TABLE custom_matches (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('playing','reported','validated','cancelled')),
  roster TEXT NOT NULL CHECK (json_valid(roster)),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  result TEXT CHECK (result IS NULL OR json_valid(result)),
  reported_by TEXT REFERENCES users(id),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at INTEGER
);
CREATE UNIQUE INDEX custom_active ON custom_matches ((1))
  WHERE state IN ('playing','reported');
CREATE INDEX custom_history ON custom_matches (state, reviewed_at DESC);

CREATE TABLE custom_standings (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  rating INTEGER NOT NULL,
  games INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  mvps INTEGER NOT NULL
);
CREATE INDEX ledger_source_week ON coin_ledger (user_id, reason, created_at);
