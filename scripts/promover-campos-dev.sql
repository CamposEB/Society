-- Promove a conta do Campos a desenvolvedor (role='dev') no D1.
-- O cargo vem SEMPRE do banco (users.role), nunca de nick fixo no código.
--
-- Local (já aplicado em 2026-12-17; rode só se recriar o banco):
--   npx wrangler d1 execute society --local --file scripts/promover-campos-dev.sql
--
-- Produção (SÓ com aprovação do Campos, depois de criar o D1 remoto e
-- aplicar as migrations com --remote):
--   npx wrangler d1 execute society --remote --file scripts/promover-campos-dev.sql
--   npx wrangler d1 execute society --remote --command "SELECT nick, role FROM users WHERE lower(nick) = 'campos'"
--
-- Efeito: badge DEV no perfil/sidebar/builds, acesso à central de moderação
-- e permissões de admin/dev nas APIs (mod/queue, mod/action, moedas, papéis).

UPDATE users SET role = 'dev' WHERE lower(nick) = 'campos';
