// Seed LOCAL da fase 2: perguntas de exemplo do quiz, meta inicial
// (de conteudo/meta.json) e os itens REAIS da loja (preços em moedas de
// prêmio de torneio, editáveis depois na tela de moderação — rodar este
// seed de novo restaura estes valores iniciais e o estoque inicial).
// Sem torneio fictício e sem votos fictícios.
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

// Loja: itens reais do jogo (item_type=game → a compra gera um pedido
// pendente para a equipe entregar; preços significativos, editáveis na
// moderação). Formato: [slug, nome, descrição, categoria, tipo, preço,
// classe CSS, URL da imagem, ícone, estoque (null=ilimitado), ordem].
const itensLoja = [
  ["membro-estrela", "Membro Estrela", "Membro Estrela da Society por 30 dias — a equipe entrega e ativa conforme o combinado no grupo.", "membership", "game", 500, "", "/api/media/shop%2Fstarlight.webp", null, null, 10],
  ["passe-semanal", "Passe Semanal", "Passe semanal do jogo — entregue pela equipe após a compra.", "pass", "game", 300, "", "/api/media/shop%2Fweekly-pass.webp", null, 20, 20],
  ["passe-mensal", "Passe Mensal", "Passe mensal do jogo — entregue pela equipe após a compra.", "pass", "game", 900, "", "/api/media/shop%2Fmonthly-pass.webp", null, null, 30],
  ["skin-epica", "Skin Épica", "Skin épica à escolha no catálogo vigente — a equipe confirma a skin com você na entrega.", "skin", "game", 2500, "", "/api/media/shop%2Fskin.webp", null, 10, 40],
  ["diamantes-86", "86 Diamantes", "Pack de 86 diamantes — entregue pela equipe após a compra.", "diamonds", "game", 450, "", "/api/media/shop%2Fdiamonds.webp", null, null, 50],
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

for (const [slug, nome, desc, slot, tipo, preco, css, imagem, icone, estoque, ordem] of itensLoja) {
  linhas.push(
    `INSERT INTO shop_items (id, slug, name, description, slot, item_type, price_coins, css_class, image_url, icon, stock, active, sort_order, created_at)
     VALUES (${q(slug)}, ${q(slug)}, ${q(nome)}, ${q(desc)}, ${q(slot)}, ${q(tipo)}, ${preco}, ${q(css || null)}, ${q(imagem || null)}, ${q(icone || null)}, ${estoque == null ? "NULL" : estoque}, 1, ${ordem}, ${now})
     ON CONFLICT(slug) DO UPDATE SET name = excluded.name, description = excluded.description,
       slot = excluded.slot, item_type = excluded.item_type, price_coins = excluded.price_coins,
       css_class = excluded.css_class, image_url = excluded.image_url, icon = excluded.icon,
       stock = excluded.stock, active = 1, sort_order = excluded.sort_order;`,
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
// Contadores de voto SEMPRE 0: voto fictício não entra no banco — a tier
// list nasce zerada e só cresce com votos de usuários reais (1 por pessoa).
try {
  const metaJson = JSON.parse(readFileSync(new URL("conteudo/meta.json", raiz), "utf8").replace(/^\uFEFF/, ""));
  for (const entry of metaJson) {
    linhas.push(
      `INSERT OR IGNORE INTO meta_entries (id, hero, lane, tier, note, author_id, status, useful_count, disagree_count, patch, created_at, updated_at)
       VALUES (${q(`seed-meta-${entry.id}`)}, ${q(entry.hero)}, ${q(entry.lane)}, ${q(entry.tier || null)}, ${q(entry.notes || null)},
               NULL, 'approved', 0, 0, ${q(entry.patch || null)}, ${now}, ${now});`,
    );
  }
  console.log(`Meta inicial: ${metaJson.length} indicações de conteudo/meta.json`);
} catch (e) {
  console.log("Aviso: não foi possível ler conteudo/meta.json; meta inicial pulada.", e.message);
}

mkdirSync(new URL(".wrangler/", raiz), { recursive: true });
const sqlPath = new URL(".wrangler/seed-fase2.sql", raiz);
writeFileSync(sqlPath, linhas.join("\n"));
// SOCIETY_PERSIST_TO: usado pelo test-local.mjs para semear o banco ISOLADO
// do teste (nunca o banco local de desenvolvimento).
const persistTo = process.env.SOCIETY_PERSIST_TO || "";
execSync(`npx wrangler d1 execute mlbb-society --local ${persistTo ? `--persist-to "${persistTo}"` : ""} --file .wrangler/seed-fase2.sql`, {
  cwd: raiz,
  stdio: "pipe",
  env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
});
console.log(`Seed da fase 2 aplicado: ${itensLoja.length} itens de loja reais, ${perguntas.length} perguntas, nenhum torneio fictício.`);
