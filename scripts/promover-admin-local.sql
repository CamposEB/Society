-- Promove um usuário existente a admin SOMENTE no banco local de dev.
-- Troque 'seunick' pelo nick da sua conta de teste.
--   npx wrangler d1 execute society --local --file scripts/promover-admin-local.sql
-- Para produção, o mesmo comando com --remote (só quando você decidir).
UPDATE users SET role = 'admin' WHERE lower(nick) = lower('seunick');
