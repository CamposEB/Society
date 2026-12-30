-- Títulos de perfil por conquista (sem moeda, sem compra).
-- user_titles: desbloqueios concedidos (automáticos ou manuais).
-- equipped_achievement: ponteiro do título equipado; NULL = comportamento
-- legado (mostra o título personalizado antigo, se houver), 'none' = nenhum.
CREATE TABLE IF NOT EXISTS user_titles (
  user_id TEXT NOT NULL REFERENCES users(id),
  title_key TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, title_key)
);
CREATE INDEX IF NOT EXISTS idx_user_titles_user ON user_titles(user_id);

ALTER TABLE users ADD COLUMN equipped_achievement TEXT;
