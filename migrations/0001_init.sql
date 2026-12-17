-- Society MLBB — relançamento Cloudflare (migration inicial)
-- Timestamps em segundos (epoch). IDs com crypto.randomUUID().

CREATE TABLE users (
  id TEXT PRIMARY KEY,                 -- uuid
  nick TEXT UNIQUE NOT NULL,           -- 3-14 chars, [A-Za-z0-9_]
  display_name TEXT NOT NULL,
  email TEXT UNIQUE,                   -- pode ser NULL (login só por usuário/senha ou OAuth sem email)
  password_hash TEXT,                  -- NULL para contas só OAuth; formato pbkdf2$...
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'user',   -- user|mod|admin|dev
  rank TEXT, lane TEXT, main_hero TEXT, game_id TEXT, bio TEXT,
  coins INTEGER NOT NULL DEFAULT 0,    -- reservado p/ fase 2
  status TEXT NOT NULL DEFAULT 'active', -- active|muted|banned
  muted_until INTEGER,
  needs_nick INTEGER NOT NULL DEFAULT 0, -- 1 = conta OAuth/email sem nick definitivo ainda
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_users_nick_lower ON users(lower(nick));
CREATE UNIQUE INDEX idx_users_email_lower ON users(lower(email)) WHERE email IS NOT NULL;

CREATE TABLE auth_identities (
  provider TEXT NOT NULL,              -- google|discord
  provider_uid TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  email TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_uid)
);
CREATE INDEX idx_auth_identities_user ON auth_identities(user_id);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,                 -- hash SHA-256 do token do cookie
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE password_reset_tokens (
  id TEXT PRIMARY KEY,                 -- hash SHA-256 do token enviado por email
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,         -- expiração curta: 1 hora após a solicitação
  used_at INTEGER,                     -- preenchido no uso; token é de uso único
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_password_reset_user ON password_reset_tokens(user_id, created_at DESC);
CREATE INDEX idx_password_reset_expiry ON password_reset_tokens(expires_at);

CREATE TABLE builds (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id),
  hero TEXT NOT NULL,
  lane TEXT,                           -- EXP|Jungle|Mid|Gold|Roam
  items_json TEXT NOT NULL,            -- lista ordenada de itens, mínimo 3
  emblem TEXT, spell TEXT, patch TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending|approved|rejected|hidden
  likes_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_builds_hero ON builds(hero, status, likes_count DESC);
CREATE INDEX idx_builds_recent ON builds(status, created_at DESC);
CREATE INDEX idx_builds_author ON builds(author_id, created_at DESC);

CREATE TABLE build_likes (
  build_id TEXT NOT NULL REFERENCES builds(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (build_id, user_id)
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL,           -- build|user
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open|resolved|dismissed
  created_at INTEGER NOT NULL,
  resolved_by TEXT, resolved_at INTEGER
);
CREATE INDEX idx_reports_status ON reports(status, created_at DESC);

CREATE TABLE moderation_actions (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,                -- approve|reject|hide|mute|ban|unban
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL
);

-- Limites de tentativas (login, recuperação, escritas). Persistido no D1
-- porque a memória de uma isolate do Workers não é compartilhada.
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL DEFAULT 0
);
