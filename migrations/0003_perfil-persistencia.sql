-- Society MLBB — Perfil persistido no D1 (antes só no localStorage do navegador).
-- Aparência/privacidade do editor do perfil passam a sincronizar entre aparelhos.
-- Avatar/banner continuam data-URL JPEG otimizados no cliente (limites validados
-- no servidor); sem R2 nesta versão. Timestamps em segundos (epoch).

ALTER TABLE users ADD COLUMN profile_frame TEXT;        -- slug CSS da moldura (ex.: gold)
ALTER TABLE users ADD COLUMN profile_theme TEXT;        -- slug CSS do tema (ex.: classic)
ALTER TABLE users ADD COLUMN profile_accent TEXT;       -- cor de destaque #RRGGBB
ALTER TABLE users ADD COLUMN profile_title TEXT;        -- título livre do editor
ALTER TABLE users ADD COLUMN banner_url TEXT;           -- banner enviado (data:image/jpeg ou https)
ALTER TABLE users ADD COLUMN avatar_shape TEXT NOT NULL DEFAULT 'round'; -- round|squircle|square
ALTER TABLE users ADD COLUMN name_color TEXT NOT NULL DEFAULT 'default'; -- default|role
ALTER TABLE users ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public';  -- public|friends|private
ALTER TABLE users ADD COLUMN show_stats INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN show_activity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN stream_url TEXT;           -- canal Twitch/YouTube/Kick
ALTER TABLE users ADD COLUMN stars INTEGER;             -- estrelas pós-MD10 (rank Mítico+)
ALTER TABLE users ADD COLUMN favorite_heroes TEXT;      -- JSON: lista de heróis favoritos (máx. 5)
ALTER TABLE users ADD COLUMN notifications_json TEXT;   -- JSON: {messages, invites, events, activity}
