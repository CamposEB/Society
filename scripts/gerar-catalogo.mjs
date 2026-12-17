// Gera os catálogos usados pela API e pelas páginas novas a partir das
// fontes atuais do site:
//   - heróis: docs/data/official/index.json (heroes[].name)
//   - itens:  BUILD_ITEM_CATALOG em docs/js/community-static.js
// Rode após atualizar o catálogo oficial:  node scripts/gerar-catalogo.mjs
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8").replace(/^\uFEFF/, "");

// --- heróis ---
const official = JSON.parse(read("docs/data/official/index.json"));
const heroNames = [...new Set((official.heroes || []).map((h) => String(h.name || "").trim()).filter(Boolean))];
if (!heroNames.length) throw new Error("Nenhum herói em docs/data/official/index.json");

// --- itens ---
const src = read("docs/js/community-static.js");
const match = src.match(/BUILD_ITEM_CATALOG\s*=\s*(\[[\s\S]*?\n\]);/);
if (!match) throw new Error("BUILD_ITEM_CATALOG não encontrado em docs/js/community-static.js");
const items = Function(`return ${match[1]}`)();
const itemData = items.map((i) => ({
  name: i.name,
  category: i.category || "",
  file: i.file || "",
  ...(Array.isArray(i.aliases) && i.aliases.length ? { aliases: i.aliases } : {}),
}));
if (!itemData.length) throw new Error("Nenhum item extraído");

const server = `// GERADO por scripts/gerar-catalogo.mjs — NÃO EDITE À MÃO.
// Fontes: docs/data/official/index.json (heróis) e BUILD_ITEM_CATALOG
// em docs/js/community-static.js (itens).

export const HERO_NAMES = ${JSON.stringify(heroNames)};

export const ITEM_CATALOG = ${JSON.stringify(itemData, null, 2)};

function normKey(s) {
  return String(s || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().trim();
}

const heroByNorm = new Map(HERO_NAMES.map((n) => [normKey(n), n]));

export function canonicalHeroName(name) {
  return heroByNorm.get(normKey(name)) || null;
}

const itemByNorm = new Map();
for (const item of ITEM_CATALOG) {
  itemByNorm.set(normKey(item.name), item.name);
  for (const alias of item.aliases || []) itemByNorm.set(normKey(alias), item.name);
}

export function canonicalItemName(name) {
  return itemByNorm.get(normKey(name)) || null;
}
`;
writeFileSync(new URL("functions/_lib/catalog.js", root), server);

const client = `// GERADO por scripts/gerar-catalogo.mjs — NÃO EDITE À MÃO.
// Fonte: BUILD_ITEM_CATALOG em docs/js/community-static.js
window.SOCIETY_ITEMS = ${JSON.stringify(itemData)};
`;
writeFileSync(new URL("docs/js/itens-catalog.js", root), client);

console.log(`heróis: ${heroNames.length} · itens: ${itemData.length}`);
console.log("functions/_lib/catalog.js e docs/js/itens-catalog.js atualizados.");
