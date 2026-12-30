-- Estado "ao vivo" marcado manualmente pelo streamer no perfil.
-- A detecção automática por plataforma é resolvida em leitura (sem gravar).
ALTER TABLE users ADD COLUMN stream_live INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN stream_live_url TEXT;
ALTER TABLE users ADD COLUMN stream_live_at INTEGER;
