-- SEED SOMENTE PARA DESENVOLVIMENTO LOCAL. NUNCA rode com --remote.
-- Cria 1 admin de teste, 1 jogador de demonstração e 2 builds aprovadas.
-- Senha dos dois usuários de teste: society123 (só local!)
-- Aplicar: npx wrangler d1 execute society --local --file scripts/seed-local.sql

INSERT OR IGNORE INTO users
  (id, nick, display_name, email, password_hash, avatar_url, role, rank, lane, main_hero,
   game_id, bio, coins, status, needs_nick, created_at)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'adminseed', 'Admin (teste local)',
   'adminseed@exemplo.local',
   'pbkdf2$100000$mvEBYgWIUuCQsVpsYv/zoA==$CFMUZ1+ATVCQFYFdnH8lqDg/VJNL91uvE6bAU3M1Ppc=',
   NULL, 'admin', 'Mítico', 'EXP', 'Chou', NULL, 'Conta de teste local.', 0, 'active', 0, 1700000000),
  ('00000000-0000-4000-8000-000000000002', 'jogadorseed', 'Jogador Seed',
   'jogadorseed@exemplo.local',
   'pbkdf2$100000$mvEBYgWIUuCQsVpsYv/zoA==$CFMUZ1+ATVCQFYFdnH8lqDg/VJNL91uvE6bAU3M1Ppc=',
   NULL, 'user', 'Lenda', 'Gold', 'Melissa', NULL, 'Au au.', 0, 'active', 0, 1700000100);

INSERT OR IGNORE INTO builds
  (id, author_id, hero, lane, items_json, emblem, spell, patch, notes, status, likes_count, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000002', 'Chou', 'EXP',
   '["Botas Ligeiras", "Lâmina dos Sete Mares", "Lâmina do Desespero", "Batalha Infinita", "Rugido Maléfico", "Imortalidade"]',
   'Assassino · ignição letal', 'Flash', 'S42', 'Build de exemplo local: entre cedo, saia vivo.',
   'approved', 2, 1700000200, 1700000200),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000002', 'Melissa', 'Gold',
   '["Botas Rápidas", "Fúria do Berserker", "Falador do Vento", "Lâmina do Desespero", "Meteoro de Ouro Rosa", "Imortalidade"]',
   'Mortal · abismo', 'Flash', 'S42', 'Segura o dano até fechar 3 itens.',
   'approved', 1, 1700000300, 1700000300);
