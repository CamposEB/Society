-- Society MLBB — Fase 2: perfil completo, moedas/loja, meta, quiz e torneios.
-- Só acrescenta; não altera destrutivamente o schema da fase 1.
-- Timestamps em segundos (epoch). IDs com crypto.randomUUID().

-- Perfil completo: cosméticos equipados e título
ALTER TABLE users ADD COLUMN equipped_frame TEXT;   -- id do item de moldura
ALTER TABLE users ADD COLUMN equipped_banner TEXT;  -- id do item de banner
ALTER TABLE users ADD COLUMN equipped_title TEXT;   -- id do item de título
ALTER TABLE users ADD COLUMN equipped_badge TEXT;   -- id do item de emblema

-- Moedas: ledger imutável; users.coins é o saldo cacheado
CREATE TABLE coin_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,              -- positivo = crédito, negativo = débito
  reason TEXT NOT NULL,                 -- quiz|build_approved|build_likes|meta_approved|
                                        -- tournament|daily|shop_buy|admin_adjust|clawback
  source_type TEXT, source_id TEXT,     -- origem (build, tentativa, torneio, item...)
  idempotency_key TEXT UNIQUE,          -- ex.: 'build_approved:<build_id>'
  actor_id TEXT,                        -- quem ajustou (admin), se aplicável
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_ledger_user ON coin_ledger(user_id, created_at DESC);

-- Loja de cosméticos (só visual, sem vantagem no jogo)
CREATE TABLE shop_items (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  slot TEXT NOT NULL,                   -- frame|banner|title|badge
  price_coins INTEGER NOT NULL CHECK (price_coins >= 0),
  css_class TEXT,                       -- visual via CSS (sem arte da Moonton)
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE user_items (
  user_id TEXT NOT NULL REFERENCES users(id),
  item_id TEXT NOT NULL REFERENCES shop_items(id),
  acquired_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, item_id)
);

-- Meta por rota: indicações da comunidade com votos
CREATE TABLE meta_entries (
  id TEXT PRIMARY KEY,
  hero TEXT NOT NULL,                   -- validado contra o catálogo da fase 1
  lane TEXT NOT NULL,                   -- EXP|Jungle|Mid|Gold|Roam
  tier TEXT,                            -- S|A|B|C (opcional)
  note TEXT,
  author_id TEXT REFERENCES users(id),  -- NULL = seed/moderação
  status TEXT NOT NULL DEFAULT 'pending', -- pending|approved|hidden
  useful_count INTEGER NOT NULL DEFAULT 0,
  disagree_count INTEGER NOT NULL DEFAULT 0,
  patch TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_meta_lane ON meta_entries(lane, status, useful_count DESC);

CREATE TABLE meta_votes (
  entry_id TEXT NOT NULL REFERENCES meta_entries(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  vote TEXT NOT NULL,                   -- useful|disagree
  created_at INTEGER NOT NULL,
  PRIMARY KEY (entry_id, user_id)       -- 1 voto por pessoa; pode trocar
);

-- Quiz diário
CREATE TABLE quiz_questions (
  id TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  options_json TEXT NOT NULL,           -- lista de alternativas (texto)
  correct_index INTEGER NOT NULL,       -- NUNCA enviado ao navegador antes da resposta
  explanation TEXT,                     -- mostrada depois de responder
  category TEXT,                        -- herois|itens|rotas|geral
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE quiz_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  quiz_date TEXT NOT NULL,              -- AAAA-MM-DD no fuso America/Sao_Paulo
  question_ids_json TEXT NOT NULL,      -- perguntas sorteadas p/ esse usuário/dia
  answers_json TEXT,                    -- respostas enviadas (NULL = não respondeu)
  score INTEGER,                        -- acertos, calculado no servidor
  coins_awarded INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  UNIQUE (user_id, quiz_date)           -- 1 tentativa por dia
);
CREATE INDEX idx_quiz_ranking ON quiz_attempts(quiz_date, score DESC);

-- Torneios
CREATE TABLE tournaments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  format TEXT NOT NULL DEFAULT 'single_elimination', -- mata-mata simples
  status TEXT NOT NULL DEFAULT 'draft', -- draft|open|ongoing|finished|cancelled
  max_entries INTEGER NOT NULL DEFAULT 16,
  prize_coins INTEGER NOT NULL DEFAULT 0,  -- prêmio ao campeão (moedas cosméticas)
  registration_deadline INTEGER,
  starts_at INTEGER,
  created_by TEXT NOT NULL REFERENCES users(id),
  champion_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE tournament_entries (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  seed INTEGER,                         -- posição na chave
  status TEXT NOT NULL DEFAULT 'registered', -- registered|eliminated|champion|withdrawn
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tournament_id, user_id)
);

CREATE TABLE tournament_matches (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  round INTEGER NOT NULL,               -- 1 = primeira rodada
  position INTEGER NOT NULL,            -- posição na rodada
  player1_id TEXT REFERENCES users(id),
  player2_id TEXT REFERENCES users(id),
  winner_id TEXT REFERENCES users(id),
  score TEXT,                           -- ex.: '2x1' (texto curto validado)
  status TEXT NOT NULL DEFAULT 'pending', -- pending|reported|confirmed|bye
  reported_by TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_matches_tournament ON tournament_matches(tournament_id, round, position);
