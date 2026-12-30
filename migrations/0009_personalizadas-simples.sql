-- Personalizadas simples: lista aberta/fechada pela moderação e rota secundária do perfil.
ALTER TABLE users ADD COLUMN alt_lane TEXT;

CREATE TABLE custom_open (
  id INTEGER PRIMARY KEY CHECK (id=1),
  is_open INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT REFERENCES users(id),
  updated_at INTEGER NOT NULL DEFAULT 0
);
INSERT INTO custom_open(id,is_open,updated_by,updated_at) VALUES(1,0,NULL,0);
