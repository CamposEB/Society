-- Society MLBB — Foto de perfil e capa no R2.
-- Substitui data-URL (base64) por chave de objeto R2 (bucket privado, servido
-- por /api/media/<chave>). Salva ponto focal e zoom para recorte/reposicionamento.
-- Timestamps em segundos (epoch).

ALTER TABLE users ADD COLUMN avatar_r2_key TEXT;          -- chave do objeto no R2 (avatar)
ALTER TABLE users ADD COLUMN banner_r2_key TEXT;          -- chave do objeto no R2 (banner)
ALTER TABLE users ADD COLUMN avatar_focal_x REAL NOT NULL DEFAULT 0.5; -- ponto focal X (0..1)
ALTER TABLE users ADD COLUMN avatar_focal_y REAL NOT NULL DEFAULT 0.5; -- ponto focal Y (0..1)
ALTER TABLE users ADD COLUMN avatar_zoom REAL NOT NULL DEFAULT 1.0;    -- zoom (1.0 = sem zoom)
ALTER TABLE users ADD COLUMN banner_focal_x REAL NOT NULL DEFAULT 0.5; -- ponto focal X (0..1)
ALTER TABLE users ADD COLUMN banner_focal_y REAL NOT NULL DEFAULT 0.5; -- ponto focal Y (0..1)
ALTER TABLE users ADD COLUMN banner_zoom REAL NOT NULL DEFAULT 1.0;    -- zoom (1.0 = sem zoom)
