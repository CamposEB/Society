-- SEED SOMENTE PARA DESENVOLVIMENTO LOCAL. NUNCA rode com --remote.
-- Cria 1 admin de teste e 1 jogador de demonstração (sem builds fictícias:
-- a comunidade começa do zero, com convite para a primeira build real).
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
