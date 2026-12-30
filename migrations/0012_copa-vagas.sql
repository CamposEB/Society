-- Configuração simples do site (hoje: vagas da Copa do Infinito).
-- Editável pela moderação DEV/ADM; alimenta card, página e atalho da home.
CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id),
  updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO site_settings(key,value,updated_by,updated_at) VALUES('copa_inscritas','27',NULL,0);
INSERT OR IGNORE INTO site_settings(key,value,updated_by,updated_at) VALUES('copa_total','32',NULL,0);
