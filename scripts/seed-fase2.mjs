// Seed LOCAL da fase 2: cosméticos da loja, perguntas de exemplo do quiz,
// meta inicial (de conteudo/meta.json) e um torneio de exemplo aberto.
// NUNCA rode com --remote: este script sempre usa --local.
//
// Uso:
//   npx wrangler d1 migrations apply society --local
//   npx wrangler d1 execute society --local --file scripts/seed-local.sql   (usuários de teste, se ainda não tiver)
//   node scripts/seed-fase2.mjs
//
// As perguntas abaixo são EXEMPLOS marcados para revisão — vieram do quiz
// estático atual (docs/js/quiz.js). Revise/edite pelo painel de moderação
// (POST/PATCH /api/mod/quiz-questions) antes de qualquer uso real.
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const raiz = new URL("..", import.meta.url);
const q = (v) => (v == null ? "NULL" : `'${String(v).replaceAll("'", "''")}'`);
const now = Math.floor(Date.now() / 1000);

function acharDono() {
  try {
    const out = execSync(
      'npx wrangler d1 execute society --local --json --command "SELECT id, nick FROM users WHERE role IN (\'admin\',\'dev\',\'mod\') ORDER BY CASE role WHEN \'admin\' THEN 0 WHEN \'dev\' THEN 1 ELSE 2 END LIMIT 1"',
      { cwd: raiz, encoding: "utf8", env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } },
    );
    const parsed = JSON.parse(out);
    const row = parsed?.[0]?.results?.[0];
    if (row?.id) return row;
  } catch { /* cai para o fallback */ }
  try {
    const out = execSync(
      'npx wrangler d1 execute society --local --json --command "SELECT id, nick FROM users ORDER BY created_at ASC LIMIT 1"',
      { cwd: raiz, encoding: "utf8", env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } },
    );
    const row = JSON.parse(out)?.[0]?.results?.[0];
    if (row?.id) return row;
  } catch { /* sem banco */ }
  return null;
}

const dono = acharDono();
if (!dono) {
  console.error("Nenhum usuário no banco local. Rode antes: npx wrangler d1 execute society --local --file scripts/seed-local.sql");
  process.exit(1);
}
console.log(`Torneio de exemplo criado por @${dono.nick} (${dono.id})`);

const itensLoja = [
  // slug vira o id nos itens de seed (simples e estável)
  ["frame-dourada", "Moldura Dourada", "Moldura dourada clássica da Society para o seu avatar.", "frame", 100, "cos-frame-dourado", 10],
  ["frame-rubi", "Moldura Rubi", "Moldura vermelha intensa para quem joga no limite.", "frame", 250, "cos-frame-rubi", 20],
  ["frame-sombria", "Moldura Sombria", "Moldura escura e discreta, estilo noite de ranqueada.", "frame", 150, "cos-frame-sombrio", 30],
  ["banner-campeao", "Banner Campeão", "Banner dourado de quem já levantou um troféu.", "banner", 500, "cos-banner-campeao", 10],
  ["banner-aurora", "Banner Aurora", "Banner verde-azulado do amanhecer no mapa.", "banner", 300, "cos-banner-aurora", 20],
  ["banner-real", "Banner Real", "Banner roxo da realeza da Society.", "banner", 400, "cos-banner-real", 30],
  ["titulo-lenda", "Lenda da Society", "Título de quem carrega o time nas costas.", "title", 200, "", 10],
  ["titulo-cacador-builds", "Caçador de Builds", "Título para quem vive testando build nova.", "title", 150, "", 20],
  ["emblema-estrela", "Estrela em Alta", "Emblema de quem aparece no topo do ranking.", "badge", 250, "", 10],
  ["emblema-veterano", "Veterano", "Emblema de quem já viu muita temporada.", "badge", 100, "", 20],
];

const perguntas = [
  ["seed-q1", "Qual herói é conhecido como 'Rei da Selva' e tem uma habilidade que o torna invulnerável por um curto período?", ["Lancelot", "Hayabusa", "Gusion", "Ling"], 1, "Hayabusa usa sua ultimate para se tornar invulnerável e atacar múltiplos inimigos.", "herois"],
  ["seed-q2", "Qual desses itens concede redução de cura aos inimigos?", ["Lâmina do Desespero", "Rugido do Maléfico", "Foice da Corrosão", "Alabarda Marinha"], 3, "A Alabarda Marinha (Sea Halberd) é o item físico que aplica o efeito de redução de cura.", "itens"],
  ["seed-q3", "Qual é a rota padrão do herói Khufra?", ["EXP", "Mid", "Roam (Suporte)", "Gold"], 2, "Khufra é um Tank com muito controle de grupo, ideal para a rota de Roam.", "rotas"],
  ["seed-q4", "Quanto tempo leva para a primeira Tartaruga aparecer no mapa?", ["1:00", "2:00", "3:00", "4:00"], 1, "A primeira Tartaruga surge aos 2 minutos de jogo.", "geral"],
  ["seed-q5", "Qual feitiço de batalha é obrigatório para quem joga na selva (jungle)?", ["Flash", "Purificar", "Caçar (Retribuição)", "Teleporte"], 2, "O Caçar (Retribuição) é essencial para causar dano aos monstros e garantir objetivos.", "rotas"],
  ["seed-q6", "Qual herói tem a habilidade de puxar os inimigos com um gancho?", ["Franco", "Layla", "Miya", "Tigreal"], 0, "Franco é um Tank que usa seu gancho (Iron Hook) para puxar o alvo para perto do time.", "herois"],
  ["seed-q7", "O que significa 'CC' no jogo?", ["Cura Constante", "Controle de Grupo", "Crítico Certo", "Custo de Combate"], 1, "CC significa Crowd Control (Controle de Grupo), como stuns, slows e silences.", "geral"],
];

const linhas = ["-- GERADO por scripts/seed-fase2.mjs (só local)"];

for (const [slug, nome, desc, slot, preco, css, ordem] of itensLoja) {
  linhas.push(
    `INSERT INTO shop_items (id, slug, name, description, slot, price_coins, css_class, active, sort_order, created_at)
     VALUES (${q(slug)}, ${q(slug)}, ${q(nome)}, ${q(desc)}, ${q(slot)}, ${preco}, ${q(css || null)}, 1, ${ordem}, ${now})
     ON CONFLICT(slug) DO UPDATE SET name = excluded.name, description = excluded.description,
       slot = excluded.slot, price_coins = excluded.price_coins, css_class = excluded.css_class,
       active = 1, sort_order = excluded.sort_order;`,
  );
}

for (const [id, pergunta, opcoes, correta, explicacao, categoria] of perguntas) {
  linhas.push(
    `INSERT INTO quiz_questions (id, question, options_json, correct_index, explanation, category, active, created_at)
     VALUES (${q(id)}, ${q(pergunta)}, ${q(JSON.stringify(opcoes))}, ${correta}, ${q(explicacao)}, ${q(categoria)}, 1, ${now})
     ON CONFLICT(id) DO UPDATE SET question = excluded.question, options_json = excluded.options_json,
       correct_index = excluded.correct_index, explanation = excluded.explanation,
       category = excluded.category, active = 1;`,
  );
}

// Meta inicial a partir de conteudo/meta.json (aprovações sem autor).
try {
  const metaJson = JSON.parse(readFileSync(new URL("conteudo/meta.json", raiz), "utf8").replace(/^\uFEFF/, ""));
  for (const entry of metaJson) {
    linhas.push(
      `INSERT OR IGNORE INTO meta_entries (id, hero, lane, tier, note, author_id, status, useful_count, disagree_count, patch, created_at, updated_at)
       VALUES (${q(`seed-meta-${entry.id}`)}, ${q(entry.hero)}, ${q(entry.lane)}, ${q(entry.tier || null)}, ${q(entry.notes || null)},
               NULL, 'approved', ${Number(entry.helpful || 0)}, ${Number(entry.not_helpful || 0)}, ${q(entry.patch || null)}, ${now}, ${now});`,
    );
  }
  console.log(`Meta inicial: ${metaJson.length} indicações de conteudo/meta.json`);
} catch (e) {
  console.log("Aviso: não foi possível ler conteudo/meta.json; meta inicial pulada.", e.message);
}

linhas.push(
  `INSERT OR IGNORE INTO tournaments (id, title, description, format, status, max_entries, prize_coins,
                                      registration_deadline, starts_at, created_by, champion_id, created_at, updated_at)
   VALUES ('seed-tournament-1', 'Torneio de Exemplo — Fase 2 (local)',
           'Torneio mata-mata de exemplo para testar inscrições, chave e placares no ambiente local.',
           'single_elimination', 'open', 16, 100, ${now + 7 * 86400}, ${now + 8 * 86400}, ${q(dono.id)}, NULL, ${now}, ${now});`,
);

mkdirSync(new URL(".wrangler/", raiz), { recursive: true });
const sqlPath = new URL(".wrangler/seed-fase2.sql", raiz);
writeFileSync(sqlPath, linhas.join("\n"));
execSync("npx wrangler d1 execute society --local --file .wrangler/seed-fase2.sql", {
  cwd: raiz,
  stdio: "pipe",
  env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
});
console.log(`Seed da fase 2 aplicado: ${itensLoja.length} itens de loja, ${perguntas.length} perguntas, 1 torneio de exemplo.`);
