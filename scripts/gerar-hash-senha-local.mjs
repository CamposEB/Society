// Gera um hash no formato da API (pbkdf2$100000$salt$hash) para uso
// SOMENTE em seed local. Uso: node scripts/gerar-hash-senha-local.mjs "senha"
import { pbkdf2Sync, randomBytes } from "node:crypto";

const senha = process.argv[2];
if (!senha) {
  console.error('Uso: node scripts/gerar-hash-senha-local.mjs "sua-senha"');
  process.exit(1);
}
const salt = randomBytes(16);
const hash = pbkdf2Sync(senha, salt, 100000, 32, "sha256");
console.log(`pbkdf2$100000$${salt.toString("base64")}$${hash.toString("base64")}`);
