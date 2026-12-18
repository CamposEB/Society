-- Limpeza de dados fictícios (builds e torneios de seed/teste).
-- ATENÇÃO: apaga TODAS as builds e TODOS os torneios do banco onde rodar,
-- além dos usuários de teste/seed (email @exemplo.com / @exemplo.local).
-- Usuários reais (ex.: a conta do Campos) NÃO são apagados.
-- Quiz, meta, loja e moedas de usuários reais ficam intactos.
--
-- Local (recomendado agora):
--   npx wrangler d1 execute society --local --file scripts/limpar-ficticios.sql
-- Produção: SÓ com aprovação do Campos e backup antes:
--   npx wrangler d1 export society --remote --output backup-antes-limpeza.sql
--   npx wrangler d1 execute society --remote --file scripts/limpar-ficticios.sql

-- Builds e dependências
DELETE FROM build_likes;
DELETE FROM reports WHERE target_type = 'build';
DELETE FROM builds;

-- Torneios e dependências
DELETE FROM tournament_matches;
DELETE FROM tournament_entries;
DELETE FROM tournaments;

-- Usuários fictícios de seed/teste e dependências
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM auth_identities WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM password_reset_tokens WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM coin_ledger WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM user_items WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM meta_votes WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
UPDATE meta_entries SET author_id = NULL WHERE author_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM quiz_attempts WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM reports WHERE reporter_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM moderation_actions WHERE actor_id IN (SELECT id FROM users WHERE email LIKE '%@exemplo.%');
DELETE FROM users WHERE email LIKE '%@exemplo.%';
