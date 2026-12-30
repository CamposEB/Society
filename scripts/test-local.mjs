// Teste local ponta-a-ponta da API nova.
// Sobe `wrangler pages dev` (porta 8788), aplica migrations locais e roda
// os cenários. Uso:  node scripts/test-local.mjs
// Requer .dev.vars (o script cria um arquivo de teste se não existir).
import { spawn, execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHmac } from "node:crypto";

// Use a per-run port so the suite cannot accidentally hit a developer's
// already-running Pages server (and its D1 state) on the conventional 8788.
const TEST_PORT = 12000 + (process.pid % 40000);
const BASE = `http://127.0.0.1:${TEST_PORT}`;
const SUFFIX = Date.now().toString(36);
// Banco ISOLADO por execução (--persist-to em diretório temporário, apagado
// no fim): o teste nunca polui o banco local de desenvolvimento com
// usuários/builds/torneios/itens fictícios entre rodadas.
const TEST_PERSIST = mkdtempSync(join(tmpdir(), "society-test-"));
const PERSIST = `--persist-to "${TEST_PERSIST}"`;
// Wrangler writes logs/registry under XDG_CONFIG_HOME. Keep those files with
// this isolated run instead of the user's profile (which may be read-only).
const TEST_WRANGLER_CONFIG = join(TEST_PERSIST, "xdg-config");
mkdirSync(TEST_WRANGLER_CONFIG, { recursive: true });
process.env.XDG_CONFIG_HOME = TEST_WRANGLER_CONFIG;
function cleanupTestDb() {
  try { rmSync(TEST_PERSIST, { recursive: true, force: true }); } catch { /* o SO pode segurar arquivos por alguns instantes */ }
}
let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, extra = "") {
  if (cond) {
    passed += 1;
    console.log(`  ok ${name}`);
  } else {
    failed += 1;
    failures.push(`${name} ${extra}`);
    console.log(`  FALHOU ${name} ${extra}`);
  }
}

function cookieFrom(res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  const found = list.length ? list : [res.headers.get("set-cookie") || ""];
  for (const item of found) {
    const m = String(item).match(/society_session=([^;]*)/);
    if (m) return m[1];
  }
  return "";
}

async function api(method, path, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = `society_session=${cookie}`;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, data, text, headers: res.headers, cookie: cookieFrom(res) };
}

function ensureDevVars() {
  const path = new URL("../.dev.vars", import.meta.url);
  if (existsSync(path)) {
    const content = readFileSync(path, "utf8");
    if (!/APP_ORIGIN=http:\/\/localhost:8788/.test(content)) {
      console.log("[test] .dev.vars existente sem APP_ORIGIN de teste; os cenários de email podem falhar.");
    }
    return;
  }
  writeFileSync(path, [
    "GOOGLE_CLIENT_ID=",
    "GOOGLE_CLIENT_SECRET=",
    "DISCORD_CLIENT_ID=",
    "DISCORD_CLIENT_SECRET=",
    "SESSION_SECRET=segredo-de-teste-local-nao-usar-em-producao",
    "APP_ORIGIN=http://localhost:8788",
    "RESEND_API_KEY=",
    "EMAIL_FROM=",
    "",
  ].join("\n"));
  console.log("[test] .dev.vars de teste criado (está no .gitignore).");
}

async function waitForServer(child, getOutput, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) throw new Error(`wrangler encerrou cedo.\n${getOutput()}`);
    try {
      const res = await fetch(BASE + "/", { redirect: "manual" });
      if (res.status < 500) return;
    } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Tempo esgotado esperando o servidor.\n${getOutput()}`);
}

async function main() {
  ensureDevVars();
  console.log("[test] aplicando migrations no banco isolado de teste...");
  execSync(`npx wrangler d1 migrations apply mlbb-society --local ${PERSIST}`, {
    stdio: "inherit",
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
  });
  try {
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "DELETE FROM rate_limits"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
  } catch { /* tabela pode ainda não existir em banco novo */ }

  let output = "";
  // Sem --d1: o binding DB vem do wrangler.toml; --persist-to aponta para o
  // MESMO diretório isolado das migrations/SQLs deste teste.
  const child = spawn(process.execPath, [
    resolve(dirname(fileURLToPath(import.meta.url)), "../node_modules/wrangler/bin/wrangler.js"),
    "pages", "dev", "docs", "--port", String(TEST_PORT), "--persist-to", TEST_PERSIST,
    "--binding", "SOCIETY_TEST_MODE=1",
  ], {
    shell: false,
    windowsHide: true,
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    cwd: new URL("..", import.meta.url),
  });
  const childClosed = new Promise((resolveClose) => child.once("close", resolveClose));
  child.stdout.on("data", (d) => { output += d.toString(); });
  child.stderr.on("data", (d) => { output += d.toString(); });

  const tokensSeen = () => [...output.matchAll(/redefinir-senha\.html\?token=([A-Za-z0-9\-_]+)/g)].map((m) => m[1]);
  async function waitForToken(count, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const found = tokensSeen();
      if (found.length >= count) return found[count - 1];
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error("Token de recuperação não apareceu no console do dev.\n" + output.slice(-3000));
  }

  try {
    await waitForServer(child, () => output);
    console.log("[test] servidor no ar. Cenários:\n");

    // ---------- Etapa 0: banco limpo nasce zerado (sem fictícios) ----------
    console.log("Etapa 0 — estados vazios");
    let r0 = await api("GET", "/api/builds");
    check("banco limpo: nenhuma build fictícia", r0.status === 200 && (r0.data?.builds || []).length === 0, `status=${r0.status}`);
    r0 = await api("GET", "/api/tournaments");
    check("banco limpo: nenhum torneio de teste", r0.status === 200 && (r0.data?.tournaments || []).length === 0, `status=${r0.status}`);
    r0 = await api("GET", "/api/shop");
    check("banco limpo: loja vazia, sem itens de exemplo", r0.status === 200 && (r0.data?.items || []).length === 0, `status=${r0.status}`);
    r0 = await api("GET", "/api/meta");
    check("banco limpo: tier list sem votos/indicações fictícias", r0.status === 200 && (r0.data?.entries || []).length === 0, `status=${r0.status}`);

    // ---------- Etapa 2: auth por senha ----------
    console.log("Etapa 2 — auth senha");
    const nick = `t2${SUFFIX}`.slice(0, 14);
    const email = `teste${SUFFIX}@exemplo.com`;
    const password = "senha12345";

    let r = await api("POST", "/api/auth/register", { body: { nick, email, password } });
    check("cadastro email+nick retorna 201", r.status === 201, `status=${r.status} ${r.text.slice(0, 200)}`);
    check("cadastro devolve sessão (cookie)", Boolean(r.cookie));
    check("usuário criado com nick", r.data?.user?.nick === nick);
    const cookie1 = r.cookie;

    r = await api("POST", "/api/auth/register", { body: { nick, email: `outro${SUFFIX}@exemplo.com`, password } });
    check("nick duplicado retorna 409", r.status === 409, `status=${r.status}`);

    r = await api("POST", "/api/auth/register", { body: { email, password } });
    check("email duplicado retorna 409", r.status === 409, `status=${r.status}`);

    r = await api("POST", "/api/auth/register", { body: { nick: `x${SUFFIX}y`, password: "curta" } });
    check("senha fraca é rejeitada", r.status === 400, `status=${r.status}`);

    r = await api("GET", "/api/me", { cookie: cookie1 });
    check("GET /api/me com sessão retorna usuário", r.status === 200 && r.data?.user?.nick === nick);

    r = await api("GET", "/api/me");
    check("GET /api/me sem sessão retorna 401", r.status === 401);

    r = await api("POST", "/api/auth/login", { body: { identifier: nick, password: "senha-errada" } });
    check("senha errada retorna 401 genérico", r.status === 401 && r.data?.error === "Usuário ou senha incorretos.", `status=${r.status} ${r.text.slice(0, 160)}`);

    r = await api("POST", "/api/auth/login", { body: { identifier: "ninguem", password } });
    check("usuário inexistente retorna o mesmo erro genérico", r.status === 401 && r.data?.error === "Usuário ou senha incorretos.");

    r = await api("POST", "/api/auth/logout", { cookie: cookie1 });
    check("logout retorna ok", r.status === 200);

    r = await api("GET", "/api/me", { cookie: cookie1 });
    check("sessão antiga não funciona após logout", r.status === 401);

    r = await api("POST", "/api/auth/login", { body: { identifier: email, password } });
    check("login por email funciona", r.status === 200 && Boolean(r.cookie), `status=${r.status}`);
    const cookie2 = r.cookie;

    r = await api("POST", "/api/auth/login", { body: { identifier: nick.toUpperCase(), password } });
    check("login por nick ignora maiúsculas", r.status === 200, `status=${r.status}`);

    // Cadastro só com email (nick provisório) + criação do nick
    const emailOnly = `soemail${SUFFIX}@exemplo.com`;
    r = await api("POST", "/api/auth/register", { body: { email: emailOnly, password } });
    check("cadastro só com email marca needs_nick", r.status === 201 && r.data?.user?.needs_nick === true, `status=${r.status} ${r.text.slice(0, 200)}`);
    const cookieEmailOnly = r.cookie;
    const nickNovo = `e${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/me/profile", { cookie: cookieEmailOnly, body: { nick: nickNovo } });
    check("criar nick no 1º acesso funciona", r.status === 200 && r.data?.user?.nick === nickNovo && r.data?.user?.needs_nick === false, `status=${r.status} ${r.text.slice(0, 200)}`);

    // ---------- Etapa 3: recuperação de senha ----------
    console.log("Etapa 3 — recuperação de senha");
    const resetUserEmail = `reset${SUFFIX}@exemplo.com`;
    const resetNick = `r3${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: resetNick, email: resetUserEmail, password } });
    check("usuário da recuperação criado", r.status === 201, `status=${r.status}`);
    const resetCookie = r.cookie;

    const forgotOk = await api("POST", "/api/auth/forgot-password", { body: { email: resetUserEmail } });
    check("forgot com email cadastrado: 200 genérico", forgotOk.status === 200 && /Se houver uma conta/.test(forgotOk.data?.message || ""), `status=${forgotOk.status} ${forgotOk.text.slice(0, 160)}`);
    const token1 = await waitForToken(1);
    check("link de recuperação foi para o console local", Boolean(token1));

    const tokensBefore = tokensSeen().length;
    const forgotMissing = await api("POST", "/api/auth/forgot-password", { body: { email: `naoexiste${SUFFIX}@exemplo.com` } });
    check("forgot com email inexistente: resposta idêntica", forgotMissing.status === forgotOk.status && forgotMissing.data?.message === forgotOk.data?.message, `status=${forgotMissing.status}`);
    await new Promise((res2) => setTimeout(res2, 1200));
    check("email inexistente não gera link", tokensSeen().length === tokensBefore);

    r = await api("POST", "/api/auth/reset-password", { body: { token: token1, new_password: "curta" } });
    check("senha nova fraca é rejeitada", r.status === 400 && /pelo menos 8/.test(r.data?.error || ""), `status=${r.status} ${r.text.slice(0, 160)}`);

    r = await api("POST", "/api/auth/reset-password", { body: { token: token1, new_password: "nova-senha-123" } });
    check("redefinir com token válido funciona", r.status === 200 && r.data?.ok === true, `status=${r.status} ${r.text.slice(0, 160)}`);

    r = await api("GET", "/api/me", { cookie: resetCookie });
    check("sessões antigas são derrubadas após a troca", r.status === 401);

    r = await api("POST", "/api/auth/reset-password", { body: { token: token1, new_password: "outra-senha-123" } });
    check("reusar o mesmo link falha", r.status === 400 && /inválido ou expirado/.test(r.data?.error || ""), `status=${r.status}`);

    r = await api("POST", "/api/auth/login", { body: { identifier: resetUserEmail, password } });
    check("senha antiga não entra mais", r.status === 401);
    r = await api("POST", "/api/auth/login", { body: { identifier: resetUserEmail, password: "nova-senha-123" } });
    check("login com a senha nova funciona", r.status === 200, `status=${r.status}`);

    // Token expirado: pede outro e força expires_at no passado via SQL local.
    const beforeExpiry = tokensSeen().length;
    await api("POST", "/api/auth/forgot-password", { body: { email: resetUserEmail } });
    const token2 = await waitForToken(beforeExpiry + 1);
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE password_reset_tokens SET expires_at = 1 WHERE used_at IS NULL"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    r = await api("POST", "/api/auth/reset-password", { body: { token: token2, new_password: "qualquer-123" } });
    check("token expirado falha com erro genérico", r.status === 400 && /inválido ou expirado/.test(r.data?.error || ""), `status=${r.status} ${r.text.slice(0, 160)}`);

    // Conta só com nick (sem email): resposta continua genérica, sem link.
    const nickOnly = `n3${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: nickOnly, password } });
    check("cadastro só com nick funciona", r.status === 201, `status=${r.status}`);
    const tokensBeforeNickOnly = tokensSeen().length;
    r = await api("POST", "/api/auth/forgot-password", { body: { email: nickOnly } });
    check("forgot para conta sem email: genérico sem link", r.status === 200 && /Se houver uma conta/.test(r.data?.message || ""));
    await new Promise((res2) => setTimeout(res2, 1000));
    check("conta sem email não gera link", tokensSeen().length === tokensBeforeNickOnly);

    // Rate limit do forgot: mesmo email, pedidos repetidos param de gerar link.
    const rlEmail = `rl${SUFFIX}@exemplo.com`;
    r = await api("POST", "/api/auth/register", { body: { nick: `rl${SUFFIX}`.slice(0, 14), email: rlEmail, password } });
    check("usuário do rate-limit criado", r.status === 201, `status=${r.status}`);
    const tokensBeforeRl = tokensSeen().length;
    for (let i = 0; i < 6; i += 1) {
      const attempt = await api("POST", "/api/auth/forgot-password", { body: { email: rlEmail } });
      check(`forgot repetido #${i + 1} continua genérico`, attempt.status === 200 && /Se houver uma conta/.test(attempt.data?.message || ""));
      await new Promise((res2) => setTimeout(res2, 500));
    }
    const rlTokens = tokensSeen().length - tokensBeforeRl;
    check("rate limit barra links após 3 pedidos/hora por email", rlTokens >= 1 && rlTokens <= 3, `links=${rlTokens}`);

    // ---------- Etapa 5: perfil ----------
    console.log("Etapa 5 — perfil");
    const profNick = `p5${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: profNick, email: `perfil${SUFFIX}@exemplo.com`, password } });
    const profCookie = r.cookie;
    check("usuário do perfil criado", r.status === 201);
    r = await api("POST", "/api/me/profile", {
      cookie: profCookie,
      body: { display_name: "Jogador Teste", rank: "Mítico", lane: "EXP", main_hero: "chou", game_id: "12345678", bio: "Texto com <script>alert(1)</script> dentro" },
    });
    check("editar perfil valida e salva (herói canônico)", r.status === 200 && r.data?.user?.main_hero === "Chou" && r.data?.user?.rank === "Mítico", `status=${r.status} ${r.text.slice(0, 200)}`);
    r = await api("POST", "/api/me/profile", { cookie: profCookie, body: { lane: "Top" } });
    check("lane inválida no perfil é rejeitada", r.status === 400);
    r = await api("GET", `/api/users/${profNick}`);
    check("perfil público expõe dados públicos", r.status === 200 && r.data?.profile?.nick === profNick && r.data?.profile?.display_name === "Jogador Teste");
    check("perfil público não vaza email", r.data?.profile?.email === undefined);
    r = await api("GET", "/api/users/ninguem73");
    check("perfil público inexistente retorna 404", r.status === 404);

    // ---------- Etapa 6: builds ----------
    console.log("Etapa 6 — builds");
    const authorNick = `a6${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: authorNick, email: `autor${SUFFIX}@exemplo.com`, password } });
    const authorCookie = r.cookie;
    const modNick = `m6${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: modNick, email: `mod${SUFFIX}@exemplo.com`, password } });
    const modCookie = r.cookie;
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE users SET role = 'mod' WHERE lower(nick) = '${modNick.toLowerCase()}'"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });

    const items3 = ["Botas Ligeiras", "Lâmina dos Sete Mares", "Batalha Infinita"];
    r = await api("POST", "/api/builds", { cookie: authorCookie, body: { hero: "Chou", lane: "EXP", items: items3, emblem: "Tanque · Vitalidade / Inspiração / Golpe Concussivo", spell: "Vingança", patch: "S42", notes: "Build de teste para abrir o detalhe." } });
    check("build de autor novo nasce pending", r.status === 201 && r.data?.build?.status === "pending", `status=${r.status} ${r.text.slice(0, 200)}`);
    const build1 = r.data?.build?.id;

    r = await api("POST", "/api/builds", { cookie: authorCookie, body: { hero: "Herói Inventado", items: items3 } });
    check("herói fora do catálogo é rejeitado", r.status === 400);
    r = await api("POST", "/api/builds", { cookie: authorCookie, body: { hero: "Chou", items: ["Botas Ligeiras"] } });
    check("build com menos de 3 itens é rejeitada", r.status === 400);
    r = await api("POST", "/api/builds", { cookie: authorCookie, body: { hero: "Chou", items: [...items3, "Item Inventado"] } });
    check("item fora do catálogo é rejeitado", r.status === 400);

    r = await api("GET", "/api/builds");
    check("build pending não aparece na listagem pública", r.status === 200 && !(r.data?.builds || []).some((b) => b.id === build1));
    r = await api("GET", `/api/builds/${build1}`);
    check("build pending some para visitante (404)", r.status === 404);
    r = await api("GET", `/api/builds/${build1}`, { cookie: authorCookie });
    check("autor vê a própria build pending", r.status === 200 && r.data?.build?.status === "pending");

    r = await api("GET", `/?build=${encodeURIComponent(build1)}`);
    check("link direto da build entrega o app da SPA sem exigir login", r.status === 200 && /id=["']login["']/.test(r.text) && /id=["']buildDetailDialog["']/.test(r.text), `status=${r.status}`);
    r = await api("GET", "/js/app.js");
    check("cards da home e URL compartilhável usam o handler comum de detalhe", r.status === 200 && r.text.includes("window.openBuildDetail = openBuildDetail;") && r.text.includes("openBuildDetailById(buildId)") && r.text.includes("openBuildDetailById(sharedBuildId)") && r.text.includes("connect({t:\"guest_login\"})"));

    r = await api("POST", "/api/mod/action", { cookie: authorCookie, body: { action: "approve", target_type: "build", target_id: build1 } });
    check("usuário comum não modera (403)", r.status === 403, `status=${r.status}`);
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve", target_type: "build", target_id: build1, note: "ok" } });
    check("mod aprova a build", r.status === 200 && r.data?.status === "approved", `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/builds?hero=Chou");
    check("build aprovada aparece na listagem", r.status === 200 && (r.data?.builds || []).some((b) => b.id === build1));
    r = await api("GET", `/api/builds/${build1}`);
    check("link direto público carrega detalhe completo sem sessão", r.status === 200 && r.data?.build?.id === build1 && r.data?.build?.items?.length === 3 && r.data?.build?.emblem && r.data?.build?.spell && r.data?.build?.lane === "EXP" && r.data?.build?.patch === "S42" && r.data?.build?.notes && r.data?.build?.author?.nick === authorNick, JSON.stringify(r.data?.build || {status:r.status, body:r.text.slice(0, 240)}));
    r = await api("GET", "/api/builds/build-id-inexistente");
    check("build inexistente responde 404 para detalhe direto", r.status === 404);

    // Curtidas: autor não curte a própria; outro usuário curte 1 vez (toggle).
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: authorCookie });
    check("autor não curte a própria build", r.status === 400);
    const likerNick = `l6${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: likerNick, password } });
    const likerCookie = r.cookie;
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: likerCookie });
    check("curtir conta 1", r.status === 200 && r.data?.liked === true && r.data?.likes_count >= 1, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: likerCookie });
    check("curtir de novo desfaz (toggle)", r.status === 200 && r.data?.liked === false);
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: likerCookie });
    check("curtir de novo volta a contar", r.status === 200 && r.data?.liked === true);
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: likerCookie, body: { vote: -1 } });
    check("trocar voto positivo por negativo", r.status === 200 && r.data?.vote === -1 && r.data?.likes_count === 0 && r.data?.dislikes_count === 1, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", `/api/builds/${build1}`, { cookie: likerCookie });
    check("voto negativo persiste no detalhe", r.status === 200 && r.data?.build?.my_vote === -1 && r.data?.build?.dislikes_count === 1 && r.data?.build?.vote_supports_negative === true, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: likerCookie, body: { vote: -1 } });
    check("repetir voto negativo retira o voto", r.status === 200 && r.data?.vote === 0 && r.data?.likes_count === 0 && r.data?.dislikes_count === 0);
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: likerCookie, body: { vote: 1 } });
    check("trocar voto negativo por positivo", r.status === 200 && r.data?.vote === 1 && r.data?.likes_count === 1 && r.data?.dislikes_count === 0);
    r = await api("GET", `/api/builds?hero=Chou&sort=recent`, { cookie: likerCookie });
    check("voto positivo recarrega ativo na lista", r.status === 200 && r.data?.builds?.some(b => b.id === build1 && b.my_vote === 1 && b.likes_count === 1));
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: likerCookie, body: { vote: 1 } });
    check("repetir voto positivo retira o voto", r.status === 200 && r.data?.vote === 0 && r.data?.likes_count === 0 && r.data?.dislikes_count === 0);

    // Editar build aprovada mudando itens volta para pending; só notas, não.
    r = await api("PATCH", `/api/builds/${build1}`, { cookie: authorCookie, body: { notes: "Ajuste fino" } });
    check("editar só observações mantém approved", r.status === 200 && r.data?.build?.status === "approved", `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("PATCH", `/api/builds/${build1}`, { cookie: authorCookie, body: { items: [...items3, "Imortalidade"] } });
    check("mudar itens de build aprovada volta para pending", r.status === 200 && r.data?.build?.status === "pending", `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("PATCH", `/api/builds/${build1}`, { cookie: likerCookie, body: { notes: "invadir" } });
    check("outro usuário não edita build alheia", r.status === 403);

    // Auto-aprovação após 3 aprovadas: aprova build1 + cria/aprova mais 2.
    await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve", target_type: "build", target_id: build1 } });
    for (let i = 0; i < 2; i += 1) {
      const created = await api("POST", "/api/builds", { cookie: authorCookie, body: { hero: "Chou", lane: "EXP", items: items3 } });
      const bid = created.data?.build?.id;
      await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve", target_type: "build", target_id: bid } });
    }
    r = await api("POST", "/api/builds", { cookie: authorCookie, body: { hero: "Chou", lane: "EXP", items: items3 } });
    check("autor com 3 aprovadas publica direto (approved)", r.status === 201 && r.data?.build?.status === "approved", `status=${r.status} ${r.text.slice(0, 160)}`);
    const buildAuto = r.data?.build?.id;

    // ---------- Etapa 7: moderação ----------
    console.log("Etapa 7 — moderação");
    r = await api("POST", "/api/reports", { cookie: likerCookie, body: { target_type: "build", target_id: buildAuto, reason: "Build com item errado para o herói" } });
    check("denúncia de build é criada", r.status === 201, `status=${r.status} ${r.text.slice(0, 160)}`);
    const reportId = r.data?.report?.id;
    r = await api("POST", "/api/reports", { cookie: likerCookie, body: { target_type: "build", target_id: buildAuto, reason: "Build com item errado para o herói" } });
    check("denúncia duplicada aberta retorna 409", r.status === 409);
    r = await api("POST", "/api/reports", { cookie: authorCookie, body: { target_type: "build", target_id: buildAuto, reason: "minha própria build" } });
    check("autor não denuncia a própria build", r.status === 400);

    r = await api("GET", "/api/mod/queue", { cookie: likerCookie });
    check("usuário comum não vê a fila (403)", r.status === 403);
    r = await api("GET", "/api/mod/queue", { cookie: modCookie });
    check("mod vê denúncias abertas na fila", r.status === 200 && (r.data?.open_reports || []).some((rep) => rep.id === reportId), `status=${r.status}`);

    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "dismiss_report", target_type: "report", target_id: reportId } });
    check("mod arquiva denúncia improcedente", r.status === 200 && r.data?.status === "dismissed");
    r = await api("GET", "/api/mod/queue", { cookie: modCookie });
    check("denúncia arquivada sai da fila", r.status === 200 && !(r.data?.open_reports || []).some((rep) => rep.id === reportId));

    // Mute impede publicar; unban libera.
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "mute", target_type: "user", target_id: likerNick, hours: 2 } });
    check("mod silencia usuário", r.status === 200 && r.data?.status === "muted" && r.data?.muted_until > 0, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", "/api/builds", { cookie: likerCookie, body: { hero: "Chou", items: items3 } });
    check("usuário silenciado não publica build (403)", r.status === 403, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "unban", target_type: "user", target_id: likerNick } });
    check("mod tira o silêncio/banimento (unban)", r.status === 200 && r.data?.status === "active");

    // Banimento derruba sessão e login; admin promove papel via action.
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "ban", target_type: "user", target_id: likerNick } });
    check("mod bane usuário", r.status === 200 && r.data?.status === "banned");
    r = await api("GET", "/api/me", { cookie: likerCookie });
    check("sessão de banido é derrubada", r.status === 401);
    r = await api("POST", "/api/auth/login", { body: { identifier: likerNick, password } });
    check("banido não loga (erro genérico)", r.status === 401 && r.data?.error === "Usuário ou senha incorretos.");

    const adminNick = `adm${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: adminNick, password } });
    const adminCookie = r.cookie;
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE users SET role = 'admin' WHERE lower(nick) = '${adminNick.toLowerCase()}'"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "set_role", target_type: "user", target_id: likerNick, role: "mod" } });
    check("mod não promove papel (403)", r.status === 403);
    await api("POST", "/api/mod/action", { cookie: adminCookie, body: { action: "unban", target_type: "user", target_id: likerNick } });
    r = await api("POST", "/api/mod/action", { cookie: adminCookie, body: { action: "set_role", target_type: "user", target_id: likerNick, role: "mod" } });
    check("admin promove papel para mod", r.status === 200 && r.data?.role === "mod", `status=${r.status} ${r.text.slice(0, 160)}`);

    // Excluir build pelo autor.
    r = await api("DELETE", `/api/builds/${buildAuto}`, { cookie: authorCookie });
    check("autor exclui a própria build", r.status === 200);
    r = await api("GET", `/api/builds/${buildAuto}`, { cookie: authorCookie });
    check("build excluída retorna 404", r.status === 404);

    // ---------- Etapa 4: OAuth sem credenciais ----------
    console.log("Etapa 4 — OAuth (sem credenciais configuradas)");
    for (const provider of ["google", "discord"]) {
      const res = await fetch(`${BASE}/api/auth/${provider}`, { redirect: "manual" });
      const location = res.headers.get("location") || "";
      // Sem credenciais: erro claro. Com credenciais (Discord local):
      // redireciona para o provedor com PKCE. Os dois são aceitos.
      const naoConfigurado = location.includes("/entrar.html") && location.includes("oauth-nao-configurado");
      const paraProvedor = provider === "discord"
        ? location.startsWith("https://discord.com/oauth2/authorize")
        : location.startsWith("https://accounts.google.com/");
      check(`GET /api/auth/${provider} sem credenciais redireciona com erro claro`,
        res.status === 302 && (naoConfigurado || paraProvedor),
        `status=${res.status} location=${location.slice(0, 60)}...`);
      const cb = await fetch(`${BASE}/api/auth/${provider}/callback?code=x&state=y`, { redirect: "manual" });
      const cbLocation = cb.headers.get("location") || "";
      check(`callback ${provider} sem sessão válida é rejeitado`,
        cb.status === 302 && /erro=/.test(cbLocation), `status=${cb.status} location=${cbLocation}`);
      if (provider === "google" && paraProvedor) {
        const params = new URLSearchParams(location.split("?")[1] || "");
        check("Google usa callback local autorizado e somente openid email profile",
          params.get("redirect_uri") === "http://localhost:8788/api/auth/google/callback" &&
          params.get("scope") === "openid email profile" && params.get("code_challenge_method") === "S256",
          `redirect_uri=${params.get("redirect_uri")} scope=${params.get("scope")}`);
      }
    }
    {
      const { fetchProfile } = await import("../functions/_lib/oauth.js");
      const originalFetch = globalThis.fetch;
      try {
        globalThis.fetch = async () => new Response(JSON.stringify({
          sub: "google-test-user", email: "verified@example.test", email_verified: true,
          name: "Google Test", picture: "https://example.test/avatar.png",
        }), { status: 200, headers: { "Content-Type": "application/json" } });
        const verified = await fetchProfile("google", "test-token");
        check("Google aceita email explicitamente verificado para vínculo",
          verified.email === "verified@example.test" && verified.providerUid === "google-test-user");
        globalThis.fetch = async () => new Response(JSON.stringify({
          sub: "google-test-user-2", email: "unverified@example.test", email_verified: false,
        }), { status: 200, headers: { "Content-Type": "application/json" } });
        const unverified = await fetchProfile("google", "test-token");
        check("Google não usa email sem verificação para vínculo", unverified.email === null);
      } finally {
        globalThis.fetch = originalFetch;
      }
    }
    {
      const loginHtml = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
      const callbackSource = readFileSync(new URL("../functions/api/auth/google/callback.js", import.meta.url), "utf8");
      const oauthSource = readFileSync(new URL("../functions/_lib/oauth.js", import.meta.url), "utf8");
      check("tela principal oferece Google e Discord visíveis lado a lado",
        /class="social-login-row"[\s\S]*?href="\/api\/auth\/google"[\s\S]*?href="\/api\/auth\/discord"/.test(loginHtml) &&
        !/id="googleLogin"[^>]*hidden/.test(loginHtml));
      check("callback Google usa a rota autorizada", callbackSource.includes('handleOAuthCallback(context, "google")'));
      check("conta social nova é criada sem nick e entra no fluxo de primeiro acesso",
        oauthSource.includes("needs_nick") && oauthSource.includes("/?primeiro=1") &&
        oauthSource.includes('"INSERT INTO auth_identities (provider, provider_uid, user_id, email, created_at) VALUES (?, ?, ?, ?, ?)"'));
    }

    // ---------- F2 Etapa 1: base + moedas ----------
    console.log("F2 Etapa 1 — moedas");
    const coinsNick = `c2${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: coinsNick, password } });
    const coinsCookie = r.cookie;
    check("usuário de moedas criado", r.status === 201, `status=${r.status}`);
    r = await api("GET", "/api/coins");
    check("GET /api/coins sem sessão retorna 401", r.status === 401);
    r = await api("GET", "/api/coins", { cookie: coinsCookie });
    check("saldo inicial é 0 e extrato vazio", r.status === 200 && r.data?.balance === 0 && r.data?.entries?.length === 0, `status=${r.status} ${r.text.slice(0, 160)}`);

    function localUpdate(sql) {
      execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "${sql}"`, { stdio: "ignore" });
    }
    r = await api("POST", "/api/mod/action", {cookie:adminCookie,body:{action:"adjust_coins",target_type:"user",target_id:coinsNick,amount:10,note:"Conta recente"}});
    check("crédito bloqueado antes de sete dias",r.status===400);
    localUpdate(`UPDATE users SET created_at=unixepoch()-691200 WHERE nick='${coinsNick}'`);
    const idemKey = `teste-admin:${SUFFIX}`;
    r = await api("POST", "/api/mod/action", { cookie: adminCookie, body: { action: "adjust_coins", target_type: "user", target_id: coinsNick, amount: 100, note: "crédito de teste", idempotency_key: idemKey } });
    check("admin credita 100 com ledger", r.status === 200 && r.data?.applied === true && r.data?.balance === 100, `status=${r.status} ${r.text.slice(0, 200)}`);
    r = await api("POST", "/api/mod/action", { cookie: adminCookie, body: { action: "adjust_coins", target_type: "user", target_id: coinsNick, amount: 100, note: "crédito de teste", idempotency_key: idemKey } });
    check("mesma chave de idempotência credita 1x só", r.status === 200 && r.data?.applied === false && r.data?.balance === 100, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", "/api/mod/action", { cookie: adminCookie, body: { action: "adjust_coins", target_type: "user", target_id: coinsNick, amount: -10000, note: "débito maior que o saldo" } });
    check("débito sem saldo falha com 400", r.status === 400, `status=${r.status}`);
    r = await api("GET", "/api/coins", { cookie: coinsCookie });
    check("saldo inalterado após débito falho", r.data?.balance === 100);
    r = await api("POST", "/api/mod/action", { cookie: coinsCookie, body: { action: "adjust_coins", target_type: "user", target_id: nick, amount: 10, note: "usuário comum tentando" } });
    check("usuário comum bloqueado na API de dar moedas (403)", r.status === 403, `status=${r.status}`);
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "adjust_coins", target_type: "user", target_id: coinsNick, amount: 10, note: "concessão do mod com motivo" } });
    check("mod pode conceder moedas (dev/mod/adm)", r.status === 200 && r.data?.applied === true && r.data?.balance === 110, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/coins", { cookie: coinsCookie });
    const concessaoMod = (r.data?.entries || []).find((e) => e.amount === 10);
    check("extrato registra quem deu e o motivo", concessaoMod?.actor_nick === modNick && /mod/.test(concessaoMod?.note || ""), JSON.stringify(concessaoMod || {}));
    r = await api("POST", "/api/mod/action", { cookie: adminCookie, body: { action: "adjust_coins", target_type: "user", target_id: coinsNick, amount: -30, note: "débito de teste" } });
    check("admin debita 30", r.status === 200 && r.data?.balance === 80);
    r = await api("GET", "/api/coins", { cookie: coinsCookie });
    const somaExtrato = (r.data?.entries || []).reduce((acc, e) => acc + e.amount, 0);
    check("extrato bate com o saldo (100+10-30=80)", r.data?.balance === 80 && somaExtrato === 80, `saldo=${r.data?.balance} soma=${somaExtrato}`);
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "clawback_coins", target_type: "user", target_id: coinsNick, amount: 9999, note: "estorno de teste" } });
    check("clawback limita ao saldo (nunca negativo)", r.status === 200 && r.data?.amount === 80 && r.data?.balance === 0, `status=${r.status} ${r.text.slice(0, 160)}`);

    // ---------- F2 Etapa 2: perfil completo + loja ----------
    console.log("F2 Etapa 2 — loja e cosméticos");
    r = await api("POST", "/api/mod/shop-items", { cookie: coinsCookie, body: { slug: "moldura-teste", name: "Moldura de Teste", slot: "frame", price_coins: 50, css_class: "cos-frame-dourado" } });
    check("usuário comum não cadastra item (403)", r.status === 403);
    r = await api("POST", "/api/mod/shop-items", { cookie: modCookie, body: { slug: `moldura-mod-${SUFFIX}`, name: "Moldura de Teste", slot: "frame", price_coins: 50, css_class: "cos-frame-dourado" } });
    check("mod NÃO cadastra item, só visualiza (403)", r.status === 403, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/mod/shop-items", { cookie: modCookie });
    check("mod visualiza a lista de itens da loja", r.status === 200 && Array.isArray(r.data?.items), `status=${r.status}`);
    r = await api("GET", "/api/mod/shop-items", { cookie: coinsCookie });
    check("usuário comum não lista itens na moderação (403)", r.status === 403);
    r = await api("POST", "/api/mod/shop-items", { cookie: adminCookie, body: { slug: `moldura-${SUFFIX}`, name: "Moldura de Teste", slot: "frame", price_coins: 50, css_class: "cos-frame-dourado" } });
    check("admin cadastra item da loja", r.status === 201 && r.data?.item?.item_type === "cosmetic", `status=${r.status} ${r.text.slice(0, 160)}`);
    const frameItemId = r.data?.item?.id;
    r = await api("POST", "/api/mod/shop-items", { cookie: adminCookie, body: { slug: `emblema-caro-${SUFFIX}`, name: "Emblema Caro", slot: "badge", price_coins: 10000 } });
    const caroItemId = r.data?.item?.id;
    r = await api("POST", "/api/mod/shop-items", { cookie: adminCookie, body: { slug: `titulo-gratis-${SUFFIX}`, name: "Título Grátis", slot: "title", price_coins: 0 } });
    const freeItemId = r.data?.item?.id;

    r = await api("POST", "/api/shop/buy", { cookie: coinsCookie, body: { item_id: frameItemId } });
    check("comprar sem saldo falha sem debitar", r.status === 400, `status=${r.status}`);

    r = await api("POST", "/api/mod/action", { cookie: adminCookie, body: { action: "adjust_coins", target_type: "user", target_id: coinsNick, amount: 120, note: "fundos para teste de loja" } });
    check("admin credita fundos para a loja", r.status === 200 && r.data?.balance === 120);
    r = await api("POST", "/api/shop/buy", { cookie: coinsCookie, body: { item_id: caroItemId } });
    check("item mais caro que o saldo falha (400)", r.status === 400, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/coins", { cookie: coinsCookie });
    check("saldo inalterado após compra falha", r.data?.balance === 120);

    r = await api("POST", "/api/shop/buy", { cookie: coinsCookie, body: { item_id: frameItemId } });
    check("comprar item debita e entrega", r.status === 201 && r.data?.balance === 70 && r.data?.item?.owned === true, `status=${r.status} ${r.text.slice(0, 200)}`);
    r = await api("POST", "/api/shop/buy", { cookie: coinsCookie, body: { item_id: frameItemId } });
    check("comprar o mesmo item de novo falha (409)", r.status === 409);
    r = await api("GET", "/api/coins", { cookie: coinsCookie });
    check("segunda compra não debita de novo", r.data?.balance === 70);

    r = await api("POST", "/api/me/items", { cookie: coinsCookie, body: { slot: "badge", item_id: caroItemId } });
    check("equipar item não possuído falha", r.status === 400);
    r = await api("POST", "/api/me/items", { cookie: coinsCookie, body: { slot: "frame", item_id: frameItemId } });
    check("equipar moldura possuída funciona", r.status === 200 && r.data?.equipped?.frame === frameItemId, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", "/api/shop/buy", { cookie: coinsCookie, body: { item_id: freeItemId } });
    check("comprar item grátis funciona e não debita", r.status === 201 && r.data?.balance === 70);
    r = await api("POST", "/api/me/items", { cookie: coinsCookie, body: { slot: "title", item_id: freeItemId } });
    check("equipar título funciona", r.status === 200 && r.data?.equipped?.title === freeItemId);
    r = await api("POST", "/api/me/items", { cookie: coinsCookie, body: { slot: "frame", item_id: null } });
    check("desequipar moldura funciona", r.status === 200 && r.data?.equipped?.frame === null);
    r = await api("POST", "/api/me/items", { cookie: coinsCookie, body: { slot: "frame", item_id: frameItemId } });
    check("re-equipar moldura funciona", r.status === 200 && r.data?.equipped?.frame === frameItemId);

    r = await api("GET", "/api/shop", { cookie: coinsCookie });
    const itemNaLoja = (r.data?.items || []).find((i) => i.id === frameItemId);
    check("loja lista item com posse marcada", r.status === 200 && itemNaLoja?.owned === true && r.data?.balance === 70);
    r = await api("GET", "/api/me");
    check("/api/me sem sessão segue 401", r.status === 401);
    r = await api("GET", "/api/me", { cookie: coinsCookie });
    check("/api/me expõe equipados", r.data?.user?.equipped_frame === frameItemId && r.data?.user?.equipped_title === freeItemId);
    r = await api("GET", `/api/users/${coinsNick}`);
    check("perfil público mostra cosméticos e stats, sem saldo/email",
      r.status === 200 &&
      r.data?.profile?.cosmetics?.frame?.name === "Moldura de Teste" &&
      r.data?.profile?.coins === undefined &&
      r.data?.profile?.email === undefined &&
      typeof r.data?.profile?.stats?.builds_approved === "number",
      `status=${r.status} ${r.text.slice(0, 200)}`);

    // ---------- F2 Etapa 3: meta por rota ----------
    console.log("F2 Etapa 3 — meta");
    r = await api("POST", "/api/meta", { cookie: coinsCookie, body: { hero: "Herói Inventado", lane: "EXP" } });
    check("sugestão com herói fora do catálogo falha", r.status === 400);
    r = await api("POST", "/api/meta", { cookie: coinsCookie, body: { hero: "chou", lane: "EXP", tier: "S", note: "forte no early", patch: "S42" } });
    check("sugestão de usuário comum nasce pending", r.status === 201 && r.data?.entry?.status === "pending" && r.data?.entry?.hero === "Chou", `status=${r.status} ${r.text.slice(0, 200)}`);
    const metaId = r.data?.entry?.id;
    r = await api("POST", "/api/meta", { cookie: coinsCookie, body: { hero: "Chou", lane: "EXP" } });
    check("sugestão duplicada do mesmo autor/herói/rota falha (409)", r.status === 409);
    r = await api("GET", "/api/meta?lane=EXP");
    check("pending não aparece na lista pública", r.status === 200 && !(r.data?.entries || []).some((e) => e.id === metaId));
    r = await api("GET", "/api/mod/queue", { cookie: modCookie });
    check("fila de moderação inclui meta pendente", (r.data?.pending_meta || []).some((e) => e.id === metaId));

    const saldoAntesMeta = (await api("GET", "/api/coins", { cookie: coinsCookie })).data?.balance;
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve_meta", target_type: "meta", target_id: metaId } });
    check("mod aprova sugestão de meta", r.status === 200 && r.data?.status === "approved", `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/coins", { cookie: coinsCookie });
    check("aprovar meta NÃO credita moedas", r.data?.balance === saldoAntesMeta, `antes=${saldoAntesMeta} depois=${r.data?.balance}`);
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve_meta", target_type: "meta", target_id: metaId } });
    const saldoDepoisReapprove = (await api("GET", "/api/coins", { cookie: coinsCookie })).data?.balance;
    check("reaprovar meta continua sem creditar", saldoDepoisReapprove === saldoAntesMeta);

    r = await api("GET", "/api/meta?lane=EXP");
    check("aprovada aparece na lista da rota", (r.data?.entries || []).some((e) => e.id === metaId));
    r = await api("POST", `/api/meta/${metaId}/vote`, { cookie: coinsCookie, body: { vote: "useful" } });
    check("autor não vota na própria sugestão", r.status === 400);
    r = await api("POST", `/api/meta/${metaId}/vote`, { cookie: profCookie, body: { vote: "useful" } });
    check("voto útil conta 1", r.status === 200 && r.data?.entry?.useful_count === 1 && r.data?.entry?.my_vote === "useful", `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", `/api/meta/${metaId}/vote`, { cookie: profCookie, body: { vote: "disagree" } });
    check("trocar voto move o contador", r.data?.entry?.useful_count === 0 && r.data?.entry?.disagree_count === 1);
    r = await api("POST", `/api/meta/${metaId}/vote`, { cookie: profCookie, body: { vote: null } });
    check("remover voto zera os dois", r.data?.entry?.useful_count === 0 && r.data?.entry?.disagree_count === 0 && r.data?.entry?.my_vote === null);
    r = await api("POST", `/api/meta/${metaId}/vote`, { cookie: profCookie, body: { vote: "useful" } });
    check("votar de novo após remover conta", r.data?.entry?.useful_count === 1);

    // Muted não sugere meta.
    await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "mute", target_type: "user", target_id: profNick, hours: 1 } });
    r = await api("POST", "/api/meta", { cookie: profCookie, body: { hero: "Atlas", lane: "Roam" } });
    check("usuário silenciado não sugere meta (403)", r.status === 403);
    await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "unban", target_type: "user", target_id: profNick } });

    // Mod cria direto como aprovada.
    r = await api("POST", "/api/meta", { cookie: modCookie, body: { hero: "Melissa", lane: "Gold", tier: "A" } });
    check("mod cria sugestão já aprovada", r.status === 201 && r.data?.entry?.status === "approved");
    const metaModId = r.data?.entry?.id;
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "edit_meta", target_type: "meta", target_id: metaModId, tier: "S", patch: "S43" } });
    check("mod edita tier/patch da sugestão", r.status === 200);
    r = await api("GET", "/api/meta?lane=Gold");
    const metaModEntry = (r.data?.entries || []).find((e) => e.id === metaModId);
    check("edição aparece na lista", metaModEntry?.tier === "S" && metaModEntry?.patch === "S43");

    // ---------- F2 Etapa 4: quiz diário ----------
    console.log("F2 Etapa 4 — quiz");
    // Isola o pool: desativa perguntas de seed anteriores neste banco.
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE quiz_questions SET active = 0"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    const quizUserNick = `q4${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: quizUserNick, password } });
    const quizCookie = r.cookie;
    check("usuário do quiz criado", r.status === 201, `status=${r.status}`);

    r = await api("GET", "/api/quiz/today", { cookie: quizCookie });
    check("sem perguntas ativas, quiz responde 503 configurável", r.status === 503, `status=${r.status} ${r.text.slice(0, 120)}`);

    const criadas = [];
    for (let i = 0; i < 6; i += 1) {
      const cq = await api("POST", "/api/mod/quiz-questions", {
        cookie: modCookie,
        body: {
          question: `Pergunta de teste ${i} ${SUFFIX}?`,
          options: ["alternativa A", "alternativa B", "alternativa C", "alternativa D"],
          correct_index: 1,
          explanation: "Explicação de teste " + i,
          category: "geral",
        },
      });
      if (cq.status === 201) criadas.push(cq.data?.question?.id);
    }
    check("mod cadastra 6 perguntas", criadas.length === 6, `criadas=${criadas.length}`);
    r = await api("POST", "/api/mod/quiz-questions", { cookie: quizCookie, body: { question: "x".repeat(10), options: ["a", "b"], correct_index: 0 } });
    check("usuário comum não cadastra pergunta (403)", r.status === 403);

    r = await api("GET", "/api/quiz/today", { cookie: quizCookie });
    check("quiz do dia vem com 5 perguntas", r.status === 200 && r.data?.answered === false && r.data?.questions?.length === 5, `status=${r.status} ${r.text.slice(0, 200)}`);
    const dia1 = r.data;
    check("gabarito NÃO aparece na resposta da API", !(dia1.questions || []).some((q) => "correct_index" in q || "correctIndex" in q || q.explanation !== undefined));
    const respostasCertas = dia1.questions.map(() => 1);
    const saldoQuizAntes = (await api("GET", "/api/coins", { cookie: quizCookie })).data?.balance || 0;

    r = await api("POST", "/api/quiz/answer", { cookie: quizCookie, body: { answers: respostasCertas } });
    check("conta nova ainda não ganha pelo quiz", r.status === 200 && r.data?.score === 5 && r.data?.coins_awarded === 0, `status=${r.status} ${r.text.slice(0, 200)}`);
    check("explicações só aparecem depois de responder", (r.data?.results || []).every((x) => typeof x.explanation === "string" && x.correct_index === 1));
    const saldoQuizDepois = (await api("GET", "/api/coins", { cookie: quizCookie })).data?.balance || 0;
    check("saldo do quiz inalterado", saldoQuizDepois === saldoQuizAntes, `antes=${saldoQuizAntes} depois=${saldoQuizDepois}`);

    r = await api("POST", "/api/quiz/answer", { cookie: quizCookie, body: { answers: respostasCertas } });
    check("responder 2x no mesmo dia falha (409)", r.status === 409);
    r = await api("GET", "/api/coins", { cookie: quizCookie });
    check("reenvio não credita de novo", r.data?.balance === saldoQuizDepois);
    r = await api("GET", "/api/quiz/today", { cookie: quizCookie });
    check("GET após responder devolve meu resultado", r.data?.answered === true && r.data?.score === 5);

    r = await api("GET", "/api/quiz/ranking?period=day");
    check("ranking do dia inclui o usuário", r.status === 200 && (r.data?.ranking || []).some((x) => x.nick === quizUserNick && x.total === 5), `status=${r.status} ${r.text.slice(0, 160)}`);

    // Dia seguinte (simulado movendo a tentativa para ontem no SQL local).
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE users SET created_at=unixepoch()-691200 WHERE nick='${quizUserNick}'; UPDATE quiz_attempts SET quiz_date = '2000-01-01' WHERE user_id IN (SELECT id FROM users WHERE nick = '${quizUserNick}') AND quiz_date != '2000-01-01'"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    r = await api("GET", "/api/quiz/today", { cookie: quizCookie });
    check("dia seguinte libera novo quiz", r.status === 200 && r.data?.answered === false && r.data?.questions?.length === 5, `status=${r.status}`);
    const respostas2 = r.data.questions.map(() => 1);
    r = await api("POST", "/api/quiz/answer", { cookie: quizCookie, body: { answers: respostas2 } });
    check("quiz perfeito elegível paga duas", r.status === 200 && r.data?.coins_awarded === 2, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", `/api/users/${quizUserNick}`);
    check("contadores do quiz contam perguntas e acertos", (r.data?.profile?.stats?.quiz_questions_answered || 0) >= 5 && (r.data?.profile?.stats?.quiz_total_hits || 0) >= 5, `stats=${JSON.stringify(r.data?.profile?.stats)}`);
    const quizJsText = await fetch(BASE + "/js/quiz.js").then((x) => x.text());
    check("resultado do quiz explica a regra das moedas", quizJsText.includes("Para ganhar as 2 moedas, é preciso acertar todas") && quizJsText.includes("moedas creditadas"));
    check("resultado do quiz tem gabarito por pergunta", quizJsText.includes("quizResults") && quizJsText.includes("quiz-result-opt"));

    // ---------- F2 Etapa 5: torneios ----------
    console.log("F2 Etapa 5 — torneios");
    r = await api("POST", "/api/tournaments", { cookie: coinsCookie, body: { title: "Teste", prize_coins: 100 } });
    check("usuário comum não cria torneio (403)", r.status === 403);
    r = await api("POST", "/api/tournaments", { cookie: modCookie, body: { title: "Copa de Teste da Society", description: "Torneio de exemplo dos testes", max_entries: 16, prize_coins: 100 } });
    check("mod cria torneio em rascunho", r.status === 201 && r.data?.tournament?.status === "draft", `status=${r.status} ${r.text.slice(0, 160)}`);
    const torneioId = r.data?.tournament?.id;
    r = await api("GET", `/api/tournaments/${torneioId}`);
    check("rascunho não aparece para visitante (404)", r.status === 404);
    r = await api("PATCH", `/api/tournaments/${torneioId}`, { cookie: coinsCookie, body: { action: "open" } });
    check("usuário comum não abre inscrições (403)", r.status === 403);
    r = await api("PATCH", `/api/tournaments/${torneioId}`, { cookie: modCookie, body: { action: "open" } });
    check("mod abre inscrições", r.status === 200 && r.data?.tournament?.status === "open");

    // Sair e entrar de novo (não afeta as seeds: sai antes da chave).
    r = await api("POST", `/api/tournaments/${torneioId}/join`, { cookie:quizCookie, body:{action:"join"} });
    check("inscrição sem saldo recusada", r.status===409);
    localUpdate(`UPDATE users SET coins=coins+100,created_at=unixepoch()-691200 WHERE nick IN ('${coinsNick}','${profNick}','${authorNick}','${nick}','${modNick}','${quizUserNick}')`);
    r = await api("POST", `/api/tournaments/${torneioId}/join`, { cookie: quizCookie, body: { action: "join" } });
    check("inscrição simples funciona", r.status === 201);
    r = await api("POST", `/api/tournaments/${torneioId}/join`, { cookie: quizCookie, body: { action: "leave" } });
    check("inscrição custa 100", (await api("GET","/api/coins",{cookie:quizCookie})).data.balance===2);
    check("sair da inscrição funciona", r.status === 200 && r.data?.joined === false);

    // Muted não se inscreve.
    await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "mute", target_type: "user", target_id: quizUserNick, hours: 1 } });
    r = await api("POST", `/api/tournaments/${torneioId}/join`, { cookie: quizCookie, body: { action: "join" } });
    check("silenciado não se inscreve (403)", r.status === 403);
    await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "unban", target_type: "user", target_id: quizUserNick } });

    const jogadores = [
      { cookie: coinsCookie, nick: coinsNick },
      { cookie: profCookie, nick: profNick },
      { cookie: authorCookie, nick: authorNick },
      { cookie: cookie2, nick },
      { cookie: modCookie, nick: modNick },
    ];
    for (const j of jogadores) {
      const joinedRes = await api("POST", `/api/tournaments/${torneioId}/join`, { cookie: j.cookie, body: { action: "join" } });
      if (joinedRes.status !== 201) check(`inscrição de ${j.nick}`, false, `status=${joinedRes.status}`);
    }
    r = await api("POST", `/api/tournaments/${torneioId}/join`, { cookie: coinsCookie, body: { action: "join" } });
    check("inscrição duplicada falha (409)", r.status === 409);

    r = await api("PATCH", `/api/tournaments/${torneioId}`, { cookie: modCookie, body: { action: "generate" } });
    check("mod gera a chave (ongoing)", r.status === 200 && r.data?.tournament?.status === "ongoing", `status=${r.status} ${r.text.slice(0, 160)}`);

    async function detalheTorneio() {
      const d = await api("GET", `/api/tournaments/${torneioId}`);
      return d.data;
    }
    function partida(dados, round, position) {
      return (dados.matches || []).find((m) => m.round === round && m.position === position);
    }
    let det = await detalheTorneio();
    check("chave de 5 inscritos tem 7 partidas (3 rodadas)", det.matches.length === 7, `partidas=${det.matches?.length}`);
    const r1 = [1, 2, 3, 4].map((p) => partida(det, 1, p));
    check("3 byes automáticos na rodada 1", r1.filter((m) => m.status === "bye").length === 3);
    check("única partida real da R1 é seed4 x seed5", r1[3].player1?.nick === nick && r1[3].player2?.nick === modNick, `${r1[3].player1?.nick} x ${r1[3].player2?.nick}`);
    check("byes já avançam para a rodada 2", partida(det, 2, 1).player1?.nick === coinsNick && partida(det, 2, 1).player2?.nick === profNick && partida(det, 2, 2).player1?.nick === authorNick);

    async function jogar(round, position, score, reporterCookie, confirmerCookie) {
      const dados = await detalheTorneio();
      const m = partida(dados, round, position);
      const rep = await api("POST", `/api/tournaments/${torneioId}/match`, { cookie: reporterCookie, body: { match_id: m.id, action: "report", score } });
      const conf = await api("POST", `/api/tournaments/${torneioId}/match`, { cookie: confirmerCookie, body: { match_id: m.id, action: "confirm" } });
      return { rep, conf, matchId: m.id };
    }

    // R1M4 (nick x mod): mod lança 1x2, nick confirma.
    let passo = await jogar(1, 4, "1x2", modCookie, coinsCookie);
    check("reporter confirma a si mesmo é bloqueado/placar fica reported", passo.conf.status === 403, `conf=${passo.conf.status}`);
    det = await detalheTorneio();
    check("resultado sem confirmação NÃO avança", partida(det, 2, 2).player2 === null && partida(det, 1, 4).status === "reported");
    // Quem lançou foi o mod; a confirmação válida é a do adversário (nick):
    r = await api("POST", `/api/tournaments/${torneioId}/match`, { cookie: cookie2, body: { match_id: partida(det, 1, 4).id, action: "confirm" } });
    check("adversário confirma o placar", r.status === 200, `status=${r.status} ${r.text.slice(0, 160)}`);
    det = await detalheTorneio();
    check("vencedor avança após confirmação", partida(det, 2, 2).player2?.nick === modNick && partida(det, 1, 4).status === "confirmed");

    // R2M1 coins x prof: prof vence 2x0 (lança e coins confirma).
    passo = await jogar(2, 1, "0x2", profCookie, coinsCookie);
    check("R2M1 decidida (prof vence)", passo.conf.status === 200);
    // R2M2 author x mod: author lança 2x1, mod confirma.
    passo = await jogar(2, 2, "2x1", authorCookie, modCookie);
    check("R2M2 decidida (author vence)", passo.conf.status === 200);

    const saldoProfAntes = (await api("GET", "/api/coins", { cookie: profCookie })).data?.balance || 0;
    det = await detalheTorneio();
    const finalId = partida(det, 3, 1).id;
    r = await api("POST", `/api/tournaments/${torneioId}/match`, { cookie: profCookie, body: { match_id: finalId, action: "report", score: "2x1" } });
    check("final: placar lançado", r.status === 200);
    r = await api("POST", `/api/tournaments/${torneioId}/match`, { cookie: authorCookie, body: { match_id: finalId, action: "confirm" } });
    check("final confirmada encerra o torneio", r.status === 200 && r.data?.tournament_status === "finished", `status=${r.status} ${r.data?.tournament_status}`);
    const campeaoDet = await detalheTorneio();
    check("campeão é o profNick", campeaoDet.tournament.champion?.nick === profNick, `${JSON.stringify(campeaoDet.tournament.champion)}`);
    const saldoProfDepois = (await api("GET", "/api/coins", { cookie: profCookie })).data?.balance || 0;
    check("prêmio de 100 creditado ao campeão", saldoProfDepois === saldoProfAntes + 100, `antes=${saldoProfAntes} depois=${saldoProfDepois}`);
    r = await api("POST", `/api/tournaments/${torneioId}/match`, { cookie: authorCookie, body: { match_id: finalId, action: "confirm" } });
    check("confirmar final de novo falha", r.status === 400);
    const saldoProfFinal = (await api("GET", "/api/coins", { cookie: profCookie })).data?.balance || 0;
    check("prêmio credita 1x só", saldoProfFinal === saldoProfAntes + 100);

    // ---------- F2 Etapa 6: integração (build e moedas, ranking) ----------
    console.log("F2 Etapa 6 — integração");
    const saldoBuildAntes = (await api("GET", "/api/coins", { cookie: coinsCookie })).data?.balance || 0;
    r = await api("POST", "/api/builds", { cookie: coinsCookie, body: { hero: "Chou", lane: "EXP", items: ["Botas Ligeiras", "Lâmina dos Sete Mares", "Batalha Infinita"] } });
    const buildRecompensaId = r.data?.build?.id;
    check("build da integração nasce pending", r.data?.build?.status === "pending");
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve", target_type: "build", target_id: buildRecompensaId } });
    check("aprovar build funciona", r.status === 200);
    let saldoBuildDepois = (await api("GET", "/api/coins", { cookie: coinsCookie })).data?.balance || 0;
    check("aprovar build credita 15", saldoBuildDepois === saldoBuildAntes + 15, `antes=${saldoBuildAntes} depois=${saldoBuildDepois}`);
    await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve", target_type: "build", target_id: buildRecompensaId } });
    saldoBuildDepois = (await api("GET", "/api/coins", { cookie: coinsCookie })).data?.balance || 0;
    check("reaprovar não duplica crédito", saldoBuildDepois === saldoBuildAntes + 15);

    // Marco de 10 curtidas: prepara 9 no SQL local e deixa a 10ª pela API.
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE builds SET likes_count = 9 WHERE id = '${build1}'; INSERT OR IGNORE INTO build_likes (build_id, user_id, created_at) SELECT '${build1}', id, 1700000000 FROM users WHERE id != (SELECT author_id FROM builds WHERE id = '${build1}') LIMIT 9"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    const marcoNick = `m10${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: marcoNick, password } });
    const marcoCookie = r.cookie;
    localUpdate(`UPDATE users SET created_at=unixepoch()-691200 WHERE nick='${marcoNick}'`);
    const saldoAutorAntes = (await api("GET", "/api/coins", { cookie: authorCookie })).data?.balance || 0;
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: marcoCookie });
    check("10ª curtida conta", r.status === 200 && r.data?.likes_count === 10, `status=${r.status} ${r.text.slice(0, 160)}`);
    let saldoAutorDepois = (await api("GET", "/api/coins", { cookie: authorCookie })).data?.balance || 0;
    check("marco de curtidas NÃO paga moedas", saldoAutorDepois === saldoAutorAntes, `antes=${saldoAutorAntes} depois=${saldoAutorDepois}`);
    await api("POST", `/api/builds/${build1}/like`, { cookie: marcoCookie });
    r = await api("POST", `/api/builds/${build1}/like`, { cookie: marcoCookie });
    check("recruzar o marco mantém a contagem", r.status === 200 && r.data?.likes_count === 10, `status=${r.status} voto=${r.data?.vote} likes=${r.data?.likes_count} ${r.text?.slice(0, 160) || ""}`);
    saldoAutorDepois = (await api("GET", "/api/coins", { cookie: authorCookie })).data?.balance || 0;
    check("saldo do autor inalterado na recruzada", saldoAutorDepois === saldoAutorAntes);

    r = await api("GET", "/api/ranking?type=builds");
    check("ranking de builds lista a build1", r.status === 200 && (r.data?.ranking || []).some((x) => x.build_id === build1));
    r = await api("GET", "/api/ranking?type=quiz&period=day");
    check("ranking de quiz do dia tem o quizUser", (r.data?.ranking || []).some((x) => x.nick === quizUserNick));
    r = await api("GET", "/api/ranking?type=tournaments");
    check("ranking de torneios tem o campeão com 1 título", (r.data?.ranking || []).some((x) => x.nick === profNick && x.titles === 1), JSON.stringify(r.data?.ranking || []).slice(0, 200));
    r = await api("GET", "/api/ranking?type=coins");
    check("ranking por saldo não existe (400)", r.status === 400);

    // Quatro créditos anteriores além do quiz perfeito já registrado nesta semana.
    localUpdate(`UPDATE quiz_attempts SET quiz_date='2000-01-02' WHERE user_id=(SELECT id FROM users WHERE nick='${quizUserNick}') AND quiz_date!='2000-01-01'; INSERT INTO coin_ledger(id,user_id,amount,reason,created_at) SELECT 'antes-'||n,id,2,'quiz',unixepoch() FROM users CROSS JOIN (SELECT 1 n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4) WHERE nick='${quizUserNick}'; UPDATE users SET coins=coins+8 WHERE nick='${quizUserNick}'`);
    await api("GET","/api/quiz/today",{cookie:quizCookie});
    r = await api("POST","/api/quiz/answer",{cookie:quizCookie,body:{answers:respostas2}});
    check("sexto quiz perfeito da semana não paga",r.data?.score===5 && r.data?.coins_awarded===0);
    check("saldo não ultrapassa 10 na fonte quiz",(await api("GET","/api/coins",{cookie:quizCookie})).data.entries.filter(e=>e.reason==="quiz").reduce((sum,e)=>sum+e.amount,0)===10);

    const officialHeroJs = await fetch(BASE + "/js/hero-official.js").then((x) => x.text());
    check("skin placeholder explícito recebe classe contida", officialHeroJs.includes("startsAsPlaceholder") && officialHeroJs.includes("is-placeholder"));

    for (const [path, trecho] of [
      // Fase 3: páginas antigas viraram stubs p/ a SPA (/?aba=...) e o
      // conteúdo real vive em /views/*.html carregado pelo app.js.
      ["/loja.html", "/?aba=shop"],
      ["/torneios.html", "/?aba=tournaments"],
      ["/ranking.html", "/?aba=ranking"],
      ["/meta.html", "/?aba=meta"],
      ["/quiz.html", "/?aba=quiz"],
      ["/heroi.html", "/?aba=heroes"],
      ["/index.html", 'data-t="shop"'],
      ["/index.html", 'data-shortcut="quiz"'],
      ["/index.html", 'data-shortcut="tournaments"'],
      ["/perfil.html", "/?aba=profile"],
      ["/views/profile.html", "profileEditor"],
      ["/views/profile.html", "Estatísticas"],
    ]) {
      const res = await fetch(BASE + path);
      const html = await res.text();
      check(`página ${path} contém "${trecho.slice(0, 26)}"`, res.status === 200 && html.includes(trecho), `status=${res.status}`);
    }
    const profileMarkup = await (await fetch(BASE + "/views/profile.html")).text();
    const nameBlockStart = profileMarkup.indexOf('class="profile-name-block"');
    const rolesInsideName = profileMarkup.indexOf('id="profileCommunityRoles"') > nameBlockStart &&
      profileMarkup.indexOf('id="profileCommunityRoles"') < profileMarkup.indexOf('id="profileTitle"');
    check("selo de cargo fica no mesmo bloco de nome e usuário", rolesInsideName);
    check("perfil mantém um único campo de elo", !profileMarkup.includes('id="profileRankBadge"'));
    const profileCss = await (await fetch(BASE + "/css/profile-lite.css")).text();
    check("câmeras do card só aparecem no estado de edição", profileCss.includes('[data-profile-editing="true"]') && profileCss.includes("#profileAvatar::after"));

    // ---------- F2 Etapa 7: seed da fase 2 ----------
    console.log("F2 Etapa 7 — seed");
    execSync("node scripts/seed-fase2.mjs", {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true", SOCIETY_PERSIST_TO: TEST_PERSIST },
      cwd: new URL("..", import.meta.url),
    });
    r = await api("GET", "/api/shop", { cookie: marcoCookie });
    check("seed: loja SEM catálogo fictício de exemplo", !(r.data?.items || []).some((i) => ["frame-dourada", "frame-rubi", "frame-sombria", "banner-campeao", "titulo-lenda"].includes(i.slug)), JSON.stringify((r.data?.items || []).map((i) => i.slug)).slice(0, 200));
    const itensReais = (r.data?.items || []).filter((i) => i.item_type === "game");
    check("seed: itens reais do jogo com preços significativos", ["membro-estrela", "passe-semanal", "passe-mensal", "skin-epica", "diamantes-86"].every((s) => itensReais.some((i) => i.slug === s && i.price_coins >= 300)), JSON.stringify(itensReais.map((i) => [i.slug, i.price_coins])).slice(0, 240));
    check("seed: imagens de itens da loja apontam para /img/assets/shop", ["membro-estrela", "passe-semanal", "passe-mensal", "skin-epica", "diamantes-86"].every((slug) => {
      const item = itensReais.find((i) => i.slug === slug);
      return item?.image_url?.startsWith("/img/assets/shop/");
    }), JSON.stringify(itensReais.map((i) => [i.slug, i.image_url])));
    const { serializeShopItem } = await import("../functions/_lib/profile.js");
    const legacyShopImage = serializeShopItem({ id: "legacy", slug: "diamantes-86", item_type: "game", image_url: "/img/assets/shop/diamonds.webp", stock: null, active: 1 });
    check("serializador preserva URL da loja servida por /img/assets", legacyShopImage.image_url === "/img/assets/shop/diamonds.webp", legacyShopImage.image_url);
    check("seed: passe semanal tem estoque limitado e membro ilimitado", itensReais.find((i) => i.slug === "passe-semanal")?.stock === 20 && itensReais.find((i) => i.slug === "membro-estrela")?.stock === null);
    r = await api("GET", "/api/meta?lane=EXP");
    check("seed: meta inicial de conteudo/meta.json (Barats EXP) com votos zerados", (r.data?.entries || []).some((e) => e.hero === "Barats" && e.author === null && e.useful_count === 0 && e.disagree_count === 0), JSON.stringify(r.data?.entries || []).slice(0, 200));
    r = await api("GET", "/api/tournaments");
    check("seed: nenhum torneio fictício é criado", !(r.data?.tournaments || []).some((t) => t.id === "seed-tournament-1"));
    r = await api("GET", "/api/quiz/today", { cookie: marcoCookie });
    check("seed: quiz do dia funciona com marco01 (sem gabarito)",
      r.status === 200 && r.data?.questions?.length === 5 && !(r.data.questions || []).some((q) => "correct_index" in q),
      `status=${r.status} ${r.text.slice(0, 160)}`);

    // ---------- Etapa 8: páginas novas ----------
    console.log("Etapa 8 — páginas");
    const paginas = [
      ["/entrar.html", "Entrar com Discord"],
      ["/entrar.html", "Esqueci minha senha"],
      ["/entrar.html", "não há como recuperar a senha"],
      ["/esqueci-senha.html", "Esqueci minha senha"],
      ["/redefinir-senha.html?token=teste", "Redefinir senha"],
      ["/perfil.html", "/?aba=profile"],
      ["/comunidade.html", "/?aba=builds"],
      ["/termos.html", "sem afiliação com a Moonton"],
      ["/privacidade.html", "PBKDF2-SHA256"],
      ["/index.html", 'data-shortcut="tournaments"'],
      ["/js/pages-config.js", "comunidade.html"],
      ["/index.html", "Entrar com Discord"],
      ["/entrar.html", "Recarregar diamantes"],
      ["/", "Society"],
    ];
    for (const [path, trecho] of paginas) {
      // Segue redirects: o Pages responde 308 tirando o ".html" da URL
      // (mesmo comportamento das páginas atuais do site).
      const res = await fetch(BASE + path);
      const html = await res.text();
      check(`GET ${path} responde e contém "${trecho.slice(0, 28)}"`, res.status === 200 && html.includes(trecho), `status=${res.status}`);
    }
    r = await api("GET", "/api/me/builds");
    check("GET /api/me/builds sem sessão retorna 401", r.status === 401);
    r = await api("POST", "/api/auth/link-oauth", { body: { identifier: "x", password: "y" } });
    check("link-oauth sem vínculo pendente é rejeitado", r.status === 400);

    // ---------- Etapa 9: seed local ----------
    console.log("Etapa 9 — seed local");
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --file scripts/seed-local.sql`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    r = await api("POST", "/api/auth/login", { body: { identifier: "adminseed", password: "society123" } });
    check("admin do seed loga com a senha local", r.status === 200 && r.data?.user?.role === "admin", `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/builds?hero=Melissa");
    check("seed local não cria builds fictícias", r.status === 200 && !(r.data?.builds || []).some((b) => b.author?.nick === "jogadorseed"));


    // ---------- Regress?es (perfil/login/discord) ----------
    console.log("Regress?es ? perfil/login/discord");
    const { cookieDomain, clearSessionCookieHeaders, sessionCookieHeader } = await import("../functions/_lib/session.js");
    function fakeReq(url){ return new Request(url, { headers: { "Content-Type":"application/json" } }); }
    check("cookieDomain produ??o", cookieDomain(fakeReq("https://society-128.pages.dev/api/me")) === "society-128.pages.dev");
    check("cookieDomain preview pages.dev", cookieDomain(fakeReq("https://relancamento-cloudflare.society-128.pages.dev/api/me")) === "society-128.pages.dev");
    check("cookieDomain localhost vazio", cookieDomain(fakeReq("http://localhost:8788/api/me")) === "");
    check("cookieDomain 127.0.0.1 vazio", cookieDomain(fakeReq("http://127.0.0.1:8788/api/me")) === "");
    check("cookieDomain host desconhecido vazio", cookieDomain(fakeReq("https://evil.example.com/api/me")) === "");
    check("cookieDomain nunca pages.dev", cookieDomain(fakeReq("https://x.pages.dev/api/me")) === "");
    const prodSession = sessionCookieHeader(fakeReq("https://society-128.pages.dev/api/me"), "tok", 60);
    check("sess?o produ??o tem atributos", prodSession.includes("Path=/") && prodSession.includes("HttpOnly") && prodSession.includes("SameSite=Lax") && prodSession.includes("Secure") && prodSession.includes("Domain=society-128.pages.dev") && prodSession.includes("Max-Age=60"));
    const localSession = sessionCookieHeader(fakeReq("http://127.0.0.1:8788/api/me"), "tok", 60);
    check("sess?o local sem Domain/Secure indevido", !localSession.includes("Domain="));
    const prodClear = clearSessionCookieHeaders(fakeReq("https://society-128.pages.dev/api/auth/logout"));
    check("logout produ??o limpa Domain correto", prodClear.some(h => h.includes("Domain=society-128.pages.dev") && h.includes("Max-Age=0") && h.includes("Path=/") && h.includes("HttpOnly") && h.includes("SameSite=Lax") && h.includes("Secure")));
    check("logout produ??o n?o usa pages.dev", prodClear.every(h => !h.includes("Domain=pages.dev")));
    const prevClear = clearSessionCookieHeaders(fakeReq("https://relancamento-cloudflare.society-128.pages.dev/api/auth/logout"));
    check("logout preview limpa cookie compartilhado", prevClear.some(h => h.includes("Domain=society-128.pages.dev") && h.includes("Max-Age=0")));
    check("logout preview tamb?m limpa host-only legado", prevClear.some(h => h.includes("Max-Age=0") && !h.includes("Domain=")));

    const { resolveAppOrigin, redirectUriFor } = await import("../functions/_lib/oauth.js");
    const prodReq = fakeReq("https://society-128.pages.dev/api/auth/discord");
    const rodada2Req = fakeReq("https://preview-rodada2.society-128.pages.dev/api/auth/google");
    const prevReq = fakeReq("https://relancamento-cloudflare.society-128.pages.dev/api/auth/discord");
    check("origin produ??o allowlist", resolveAppOrigin(prodReq, { APP_ORIGIN: "https://society-128.pages.dev" }) === "https://society-128.pages.dev");
    check("origin preview allowlist", resolveAppOrigin(prevReq, { APP_ORIGIN: "https://society-128.pages.dev" }) === "https://relancamento-cloudflare.society-128.pages.dev");
    check("origin host desconhecido cai para produ??o", resolveAppOrigin(fakeReq("https://evil.example.com/api/auth/discord"), { APP_ORIGIN: "https://evil.example.com" }) === "https://society-128.pages.dev");
    check("redirect_uri prod exato", redirectUriFor(prodReq, {}, "discord", "https://society-128.pages.dev") === "https://society-128.pages.dev/api/auth/discord/callback");
    check("redirect_uri preview exato", redirectUriFor(prevReq, {}, "discord", "https://relancamento-cloudflare.society-128.pages.dev") === "https://relancamento-cloudflare.society-128.pages.dev/api/auth/discord/callback");
    check("redirect_uri preview rodada2 exato", redirectUriFor(rodada2Req, {}, "google") === "https://preview-rodada2.society-128.pages.dev/api/auth/google/callback");

    // ---------- Etapa 10: perfil persistido no D1 (migration 0003) ----------
    console.log("Etapa 10 — perfil persistido");
    const pfNick = `pf3${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: pfNick, email: `perfil3-${SUFFIX}@exemplo.com`, password } });
    const pfCookie = r.cookie;
    check("usuário da etapa do perfil criado", r.status === 201, `status=${r.status}`);
    const buyReward = (cookie,key,extra={})=>api("POST","/api/rewards",{cookie,body:{key,requestId:crypto.randomUUID(),...extra}});
    check("título bloqueado antes da compra",(await api("POST","/api/me/profile",{cookie:pfCookie,body:{profile_title:"Mestre"}})).status===403);
    check("ticket exige saldo",(await buyReward(pfCookie,"ticket")).status===409);
    localUpdate(`UPDATE users SET coins=1650 WHERE nick='${pfNick}'`);
    for (const key of ["title","frame","banner","ticket"]) {
      check("compra "+key,(await buyReward(pfCookie,key)).status===201);
    }
    check("saldo após quatro compras",(await api("GET","/api/coins",{cookie:pfCookie})).data.balance===0);
    check("destaque só na própria build",(await buyReward(marcoCookie,"boost",{build:buildRecompensaId})).status===409);
    localUpdate(`UPDATE users SET coins=coins+300 WHERE nick='${coinsNick}'`);
    check("destaque de build aprovada",(await buyReward(coinsCookie,"boost",{build:buildRecompensaId})).status===201);
    check("destaque não acumula",(await buyReward(coinsCookie,"boost",{build:buildRecompensaId})).status===409);
    check("destaque na lista",(await api("GET","/api/builds")).data.builds[0].featured_until>Date.now()/1000);
    const avatarJpeg = "data:image/jpeg;base64,QUJDREVGRw==";
    r = await api("POST", "/api/me/profile", {
      cookie: pfCookie,
      body: {
        profile_frame: "gold", profile_theme: "classic", profile_accent: "#D4B45A",
        profile_title: "Caçador de Tartarugas", avatar_shape: "squircle",
        name_color: "role", visibility: "public", show_stats: false, show_activity: true,
        stars: 42, stream_url: "https://twitch.tv/teste",
        favorite_heroes: ["chou", "Atlas"], avatar_url: avatarJpeg,
        banner_url: "https://cdn.exemplo.com/banner.jpg",
        notifications: { messages: false, invites: true, events: true, activity: false },
      },
    });
    check("perfil estendido salva aparência/privacidade", r.status === 200 &&
      r.data?.user?.profile_frame === "gold" && r.data?.user?.profile_theme === "classic" &&
      r.data?.user?.profile_accent === "#d4b45a" && r.data?.user?.avatar_shape === "squircle" &&
      r.data?.user?.name_color === "role" && r.data?.user?.show_stats === false &&
      r.data?.user?.stars === 42 && r.data?.user?.stream_url === "https://twitch.tv/teste" &&
      JSON.stringify(r.data?.user?.favorite_heroes) === JSON.stringify(["Chou", "Atlas"]) &&
      r.data?.user?.avatar_url === avatarJpeg &&
      r.data?.user?.banner_url === "https://cdn.exemplo.com/banner.jpg" &&
      r.data?.user?.notifications?.messages === false && r.data?.user?.notifications?.invites === true,
      `status=${r.status} ${r.text.slice(0, 240)}`);
    r = await api("GET", "/api/me", { cookie: pfCookie });
    check("aparência persiste na sessão (outro aparelho)", r.data?.user?.profile_title === "Caçador de Tartarugas" && r.data?.user?.profile_frame === "gold");
    for (const [nome, bodyRuim] of [
      ["moldura com espaços é rejeitada", { profile_frame: "Moldura Ruim!" }],
      ["cor sem # é rejeitada", { profile_accent: "vermelho" }],
      ["forma de avatar inválida é rejeitada", { avatar_shape: "hexagon" }],
      ["stream de domínio estranho é rejeitado", { stream_url: "https://evil.example.com/canal" }],
      ["herói favorito fora do catálogo é rejeitado", { favorite_heroes: ["Herói Inventado"] }],
      ["estrelas negativas são rejeitadas", { stars: -1 }],
      ["avatar http é rejeitado", { avatar_url: "http://exemplo.com/a.jpg" }],
      ["banner PNG data-url é rejeitado", { banner_url: "data:image/png;base64,QUJD" }],
      ["visibilidade inválida é rejeitada", { visibility: "secreto" }],
    ]) {
      const bad = await api("POST", "/api/me/profile", { cookie: pfCookie, body: bodyRuim });
      check(nome, bad.status === 400, `status=${bad.status}`);
    }
    r = await api("GET", `/api/users/${pfNick}`);
    check("perfil público mostra aparência/favoritos sem email",
      r.status === 200 && r.data?.profile?.profile_frame === "gold" &&
      (r.data?.profile?.favorite_heroes || []).includes("Chou") &&
      r.data?.profile?.email === undefined && r.data?.profile?.stats === null,
      `status=${r.status} ${r.text.slice(0, 200)}`);
    r = await api("GET", `/api/users/${pfNick}`, { cookie: pfCookie });
    check("dono vê as próprias estatísticas mesmo com show_stats off", r.data?.profile?.stats !== null);
    r = await api("POST", "/api/me/profile", { cookie: pfCookie, body: { visibility: "private", bio: "segredo" } });
    check("visibilidade private salva", r.status === 200 && r.data?.user?.visibility === "private" && r.data?.user?.is_private === true);
    r = await api("GET", `/api/users/${pfNick}`);
    check("perfil privado esconde detalhes do público", r.data?.profile?.details_hidden === true && r.data?.profile?.bio === null,
      JSON.stringify(r.data?.profile || {}).slice(0, 200));
    await api("POST", "/api/me/profile", { cookie: pfCookie, body: { visibility: "public" } });

    // ---------- Etapa 11: cargo dev (padrão da conta Campos) ----------
    console.log("Etapa 11 — cargo dev");
    const devNick = `dv3${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: devNick, password } });
    check("usuário dev criado como user", r.status === 201 && r.data?.user?.role === "user");
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE users SET role = 'dev' WHERE lower(nick) = '${devNick.toLowerCase()}'"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    r = await api("POST", "/api/auth/login", { body: { identifier: devNick, password } });
    const devCookie = r.cookie;
    check("login dev reflete role=dev do banco", r.status === 200 && r.data?.user?.role === "dev");
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE users SET avatar_url = NULL, avatar_r2_key = 'avatars/test-dev.jpg', avatar_focal_x = 0.73, avatar_focal_y = 0.31, avatar_zoom = 1.6 WHERE lower(nick) = '${devNick.toLowerCase()}'"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    r = await api("GET", `/api/users/${devNick}`);
    check("perfil público expõe role dev (badge)", r.data?.profile?.role === "dev");
    r = await api("POST", "/api/builds", { cookie: devCookie, body: { hero: "Chou", lane: "EXP", items: items3 } });
    check("build de dev nasce aprovada", r.status === 201 && r.data?.build?.status === "approved", `status=${r.status} ${r.text.slice(0, 160)}`);
    const devBuildId = r.data?.build?.id;
    r = await api("GET", "/api/builds?hero=Chou");
    const devBuild = (r.data?.builds || []).find((b) => b.id === devBuildId);
    check("build pública carrega cargo do autor", devBuild?.author?.role === "dev" && devBuild?.author?.nick === devNick,
      JSON.stringify(devBuild?.author || {}).slice(0, 200));
    r = await api("GET", "/api/mod/queue", { cookie: devCookie });
    check("dev acessa a fila de moderação", r.status === 200, `status=${r.status}`);
    r = await api("GET", "/api/mod/users?limit=100", { cookie: devCookie });
    check("dev lista contas com cargos reais", r.status === 200 && (r.data?.users || []).some((u) => u.nick === devNick && u.role === "dev") &&
      !(r.data?.users || []).some((u) => "email" in u || "password_hash" in u), `status=${r.status}`);
    const devModerationProfile = (r.data?.users || []).find((u) => u.nick === devNick);
    check("Central recebe avatar R2 e enquadramento salvo do perfil",
      devModerationProfile?.avatar_url === "/api/media/avatars%2Ftest-dev.jpg" &&
      devModerationProfile?.avatar_focal_x === 0.73 && devModerationProfile?.avatar_focal_y === 0.31 &&
      devModerationProfile?.avatar_zoom === 1.6,
      JSON.stringify({ avatar_url: devModerationProfile?.avatar_url, avatar_focal_x: devModerationProfile?.avatar_focal_x, avatar_focal_y: devModerationProfile?.avatar_focal_y, avatar_zoom: devModerationProfile?.avatar_zoom }));
    r = await api("GET", `/api/mod/users?role=dev&q=${encodeURIComponent(devNick)}`, { cookie: devCookie });
    check("mod/users filtra por cargo e busca (nick/nome)", r.status === 200 && (r.data?.users || []).length >= 1 && (r.data?.users || []).every((u) => u.role === "dev"), `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/mod/users?sort=coins_desc&limit=100", { cookie: modCookie });
    const saldosOrdenados = (r.data?.users || []).map((u) => u.coins);
    check("mod lista usuários com moedas, avatar e status", r.status === 200 &&
      (r.data?.users || []).some((u) => typeof u.coins === "number" && "avatar_url" in u && typeof u.status === "string" && "muted_until" in u),
      `status=${r.status} ${r.text.slice(0, 160)}`);
    check("mod/users ordena por moedas (desc)", saldosOrdenados.every((v, i) => i === 0 || saldosOrdenados[i - 1] >= v), JSON.stringify(saldosOrdenados.slice(0, 8)));
    r = await api("GET", "/api/mod/users");
    check("lista de contas sem sessão retorna 401", r.status === 401);
    r = await api("GET", "/api/mod/users", { cookie: coinsCookie });
    check("usuário comum não lista contas (403)", r.status === 403);
    r = await api("POST", "/api/mod/action", { cookie: devCookie, body: { action: "set_role", target_type: "user", target_id: coinsNick, role: "mod" } });
    check("dev promove papel via API", r.status === 200 && r.data?.role === "mod", `status=${r.status} ${r.text.slice(0, 160)}`);
    await api("POST", "/api/mod/action", { cookie: devCookie, body: { action: "set_role", target_type: "user", target_id: coinsNick, role: "user" } });

    // ---------- Etapa 12: Discord (redirect/vínculo) + troca de senha ----------
    console.log("Etapa 12 — Discord e troca de senha");
    const devVarsText = existsSync(new URL("../.dev.vars", import.meta.url))
      ? readFileSync(new URL("../.dev.vars", import.meta.url), "utf8") : "";
    const sessionSecret = (devVarsText.match(/^SESSION_SECRET=(.*)$/m) || [])[1]?.trim();
    const discordConfigurado = /^DISCORD_CLIENT_ID=.+$/m.test(devVarsText) && /^DISCORD_CLIENT_SECRET=.+$/m.test(devVarsText);
    const googleConfigurado = /^GOOGLE_CLIENT_ID=.+$/m.test(devVarsText) && /^GOOGLE_CLIENT_SECRET=.+$/m.test(devVarsText);
    if (discordConfigurado) {
      const inicio = await fetch(`${BASE}/api/auth/discord`, { redirect: "manual" });
      const loc = inicio.headers.get("location") || "";
      const redirectUri = new URLSearchParams(loc.split("?")[1] || "").get("redirect_uri");
      check("redirect_uri do Discord é o callback local",
        inicio.status === 302 && redirectUri === "http://localhost:8788/api/auth/discord/callback",
        `status=${inicio.status} redirect_uri=${redirectUri}`);
      check("redirect pede escopos identify/email com PKCE",
        loc.includes("code_challenge=") && decodeURIComponent(loc).includes("identify"));
    } else {
      check("Discord sem credenciais cai no erro claro (Etapa 4 cobre)", true);
    }
    if (googleConfigurado) {
      const inicio = await fetch(`${BASE}/api/auth/google`, { redirect: "manual" });
      const loc = inicio.headers.get("location") || "";
      const params = new URLSearchParams(loc.split("?")[1] || "");
      check("redirect_uri do Google é callback local exato",
        inicio.status === 302 && params.get("redirect_uri") === "http://localhost:8788/api/auth/google/callback",
        `status=${inicio.status} redirect_uri=${params.get("redirect_uri")}`);
      check("Google solicita somente openid email profile com PKCE",
        params.get("scope") === "openid email profile" && params.get("code_challenge_method") === "S256");
    }
    // Vínculo social: o cookie sociedade_link é assinado com SESSION_SECRET,
    // exatamente como o callback do Discord o emite após verificar o perfil.
    check("SESSION_SECRET de teste disponível p/ assinar o vínculo", Boolean(sessionSecret));
    const linkEmail = `link${SUFFIX}@exemplo.com`;
    const linkNick = `lk3${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: linkNick, email: linkEmail, password } });
    check("conta pré-vínculo criada", r.status === 201, `status=${r.status}`);
    function b64urlNode(input) {
      return Buffer.from(input).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    }
    const linkPayload = {
      purpose: "link-oauth", provider: "discord", provider_uid: `discord-${SUFFIX}`,
      email: linkEmail, display_name: "Jogador Discord", avatar_url: null,
      exp: Math.floor(Date.now() / 1000) + 600,
    };
    const linkBody = b64urlNode(JSON.stringify(linkPayload));
    const linkSig = b64urlNode(createHmac("sha256", sessionSecret).update(linkBody).digest());
    async function linkComSenha(senha) {
      const res = await fetch(BASE + "/api/auth/link-oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: `society_link=${linkBody}.${linkSig}` },
        body: JSON.stringify({ identifier: linkEmail, password: senha }),
        redirect: "manual",
      });
      const data = await res.json().catch(() => ({}));
      return { status: res.status, data, cookie: cookieFrom(res) };
    }
    const linkErrado = await linkComSenha("senha-errada-123");
    check("vínculo com senha errada é rejeitado sem vazar", linkErrado.status === 401 && linkErrado.data?.error === "Usuário ou senha incorretos.");
    const linkOk = await linkComSenha(password);
    check("vínculo Discord→senha com senha certa entra", linkOk.status === 200 && linkOk.data?.user?.nick === linkNick && Boolean(linkOk.cookie),
      `status=${linkOk.status} ${JSON.stringify(linkOk.data).slice(0, 160)}`);
    r = await api("GET", "/api/me", { cookie: linkOk.cookie });
    check("sessão do vínculo persiste", r.status === 200 && r.data?.user?.nick === linkNick);
    const linkDeNovo = await linkComSenha(password);
    check("revínculo da mesma identidade é idempotente", linkDeNovo.status === 200 && linkDeNovo.data?.user?.nick === linkNick);

    const googleLinkPayload = {
      ...linkPayload, provider: "google", provider_uid: `google-${SUFFIX}`,
      display_name: "Jogador Google",
    };
    const googleLinkBody = b64urlNode(JSON.stringify(googleLinkPayload));
    const googleLinkSig = b64urlNode(createHmac("sha256", sessionSecret).update(googleLinkBody).digest());
    const googleLinkRes = await fetch(BASE + "/api/auth/link-oauth", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `society_link=${googleLinkBody}.${googleLinkSig}` },
      body: JSON.stringify({ identifier: linkEmail, password }),
      redirect: "manual",
    });
    const googleLinked = await googleLinkRes.json().catch(() => ({}));
    const googleLinkedCookie = cookieFrom(googleLinkRes);
    check("Google vincula o email existente sem criar conta duplicada",
      googleLinkRes.status === 200 && googleLinked?.user?.nick === linkNick && Boolean(googleLinkedCookie));
    const googleLinkedMe = await api("GET", "/api/me", { cookie: googleLinkedCookie });
    check("sessão da conta vinculada ao Google persiste em /api/me",
      googleLinkedMe.status === 200 && googleLinkedMe.data?.user?.id === googleLinked?.user?.id);

    const cpNick = `cp3${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: cpNick, password } });
    const cpCookie = r.cookie;
    check("usuário da troca de senha criado", r.status === 201);
    r = await api("POST", "/api/auth/change-password", { cookie: cpCookie, body: { current_password: "errada-123", new_password: "nova-senha-999" } });
    check("troca com senha atual errada falha (401)", r.status === 401, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", "/api/auth/change-password", { cookie: cpCookie, body: { current_password: password, new_password: "nova-senha-999" } });
    check("troca com senha atual certa funciona", r.status === 200 && r.data?.ok === true, `status=${r.status} ${r.text.slice(0, 160)}`);
    const cpCookieNovo = r.cookie || cpCookie;
    r = await api("GET", "/api/me", { cookie: cpCookie });
    check("sessão antiga é derrubada na troca", r.status === 401);
    r = await api("GET", "/api/me", { cookie: cpCookieNovo });
    check("nova sessão da troca funciona", r.status === 200 && r.data?.user?.nick === cpNick);
    r = await api("POST", "/api/auth/login", { body: { identifier: cpNick, password } });
    check("senha antiga não entra após a troca", r.status === 401);
    r = await api("POST", "/api/auth/login", { body: { identifier: cpNick, password: "nova-senha-999" } });
    check("login com a senha trocada funciona", r.status === 200);
    // Conta só social (sem password_hash): a troca orienta, não finge sucesso.
    const soNick = `so3${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: soNick, password } });
    const soCookie = r.cookie;
    execSync(`npx wrangler d1 execute mlbb-society --local ${PERSIST} --command "UPDATE users SET password_hash = NULL WHERE lower(nick) = '${soNick.toLowerCase()}'"`, {
      stdio: "ignore",
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      cwd: new URL("..", import.meta.url),
    });
    r = await api("POST", "/api/auth/change-password", { cookie: soCookie, body: { current_password: "qualquer1", new_password: "nova-senha-999" } });
    check("conta só social recebe orientação clara (400)", r.status === 400 && /Discord/.test(r.data?.error || ""), `status=${r.status} ${r.text.slice(0, 160)}`);

    // ---------- Etapa 13: loja real — itens (dev/adm) e pedidos ----------
    console.log("Etapa 13 — loja real: CRUD de itens e pedidos");
    r = await api("POST", "/api/mod/shop-items", { cookie: adminCookie, body: { name: "Passe Diário Teste", slot: "pass", price_coins: 777, description: "item de teste da etapa 13", icon: "🎫", stock: 2 } });
    check("admin cria item do jogo sem slug (gera do nome)", r.status === 201 && r.data?.item?.slug === "passe-diario-teste" && r.data?.item?.item_type === "game" && r.data?.item?.stock === 2, `status=${r.status} ${r.text.slice(0, 200)}`);
    const passeTesteId = r.data?.item?.id;
    r = await api("PATCH", "/api/mod/shop-items", { cookie: modCookie, body: { item_id: passeTesteId, price_coins: 1 } });
    check("mod não edita item da loja (403)", r.status === 403, `status=${r.status}`);
    r = await api("PATCH", "/api/mod/shop-items", { cookie: adminCookie, body: { item_id: passeTesteId, price_coins: 888 } });
    check("admin edita o preço do item", r.status === 200 && r.data?.item?.price_coins === 888, `status=${r.status} ${r.text.slice(0, 160)}`);

    r = await api("POST", "/api/mod/action", { cookie: adminCookie, body: { action: "adjust_coins", target_type: "user", target_id: marcoNick, amount: 1000, note: "fundos para teste de pedidos" } });
    check("admin concede moedas ao comprador da etapa 13", r.status === 200 && r.data?.applied === true, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST","/api/mod/action",{cookie:modCookie,body:{action:"adjust_coins",target_type:"user",target_id:marcoNick,amount:1,note:"Verificar teto semanal"}});
    check("teto de concessões vale entre moderadores",r.status===400);
    localUpdate(`UPDATE users SET coins=coins+9000 WHERE nick='${marcoNick}'`);
    const saldoAntesPedido = (await api("GET", "/api/coins", { cookie: marcoCookie })).data?.balance || 0;

    r = await api("POST", "/api/shop/buy", { cookie: marcoCookie, body: { item_id: passeTesteId } });
    const pedido1 = r.data?.order?.id || r.data?.order_id;
    check("compra de item do jogo debita e gera pedido pendente", r.status === 201 && r.data?.order?.status === "pending" && r.data?.balance === saldoAntesPedido - 888, `status=${r.status} ${r.text.slice(0, 200)}`);
    r = await api("GET", "/api/coins", { cookie: marcoCookie });
    check("compra registrada no extrato (shop_buy -888)", (r.data?.entries || []).some((e) => e.amount === -888 && e.reason === "shop_buy"), JSON.stringify((r.data?.entries || []).slice(0, 3)));
    r = await api("GET", "/api/shop", { cookie: marcoCookie });
    check("estoque baixou para 1 após a compra", (r.data?.items || []).find((i) => i.id === passeTesteId)?.stock === 1);
    r = await api("GET", "/api/me/shop-orders", { cookie: marcoCookie });
    check("comprador vê o pedido pendente (Meus pedidos)", r.status === 200 && (r.data?.orders || []).some((o) => o.id === pedido1 && o.status === "pending"));
    r = await api("GET", "/api/mod/shop-orders", { cookie: modCookie });
    check("pedido visível na fila da moderação", r.status === 200 && (r.data?.orders || []).some((o) => o.id === pedido1 && o.buyer_nick === marcoNick && o.status === "pending"), `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/mod/shop-orders", { cookie: coinsCookie });
    check("usuário comum não vê a fila de pedidos (403)", r.status === 403);

    r = await api("POST", "/api/shop/buy", { cookie: marcoCookie, body: { item_id: passeTesteId } });
    const pedido2 = r.data?.order?.id || r.data?.order_id;
    check("item do jogo pode ser comprado de novo (novo pedido)", r.status === 201 && pedido2 && pedido2 !== pedido1 && r.data?.balance === saldoAntesPedido - 1776, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("POST", "/api/shop/buy", { cookie: marcoCookie, body: { item_id: passeTesteId } });
    check("estoque zerado bloqueia a compra (esgotado)", r.status === 400, `status=${r.status} ${r.text.slice(0, 160)}`);

    r = await api("POST", "/api/mod/shop-orders", { cookie: modCookie, body: { action: "deliver", order_id: pedido1, note: "Entregue no jogo via ID" } });
    check("mod marca pedido entregue com nota", r.status === 200 && r.data?.order?.status === "delivered" && r.data?.order?.delivered_by_nick === modNick, `status=${r.status} ${r.text.slice(0, 200)}`);
    r = await api("POST", "/api/mod/shop-orders", { cookie: modCookie, body: { action: "deliver", order_id: pedido1 } });
    check("entregar pedido já entregue falha (409)", r.status === 409, `status=${r.status}`);
    r = await api("GET", "/api/me/shop-orders", { cookie: marcoCookie });
    check("comprador vê pedido entregue e o outro pendente", (r.data?.orders || []).some((o) => o.id === pedido1 && o.status === "delivered") && (r.data?.orders || []).some((o) => o.id === pedido2 && o.status === "pending"));

    r = await api("PATCH", "/api/mod/shop-items", { cookie: adminCookie, body: { item_id: passeTesteId, active: 0 } });
    check("admin desativa o item", r.status === 200 && r.data?.item?.active === false, `status=${r.status}`);
    r = await api("GET", "/api/shop", { cookie: marcoCookie });
    check("item desativado some da vitrine", !(r.data?.items || []).some((i) => i.id === passeTesteId));
    r = await api("GET", "/api/mod/shop-items", { cookie: modCookie });
    check("mod visualiza o item inativo na moderação", (r.data?.items || []).some((i) => i.id === passeTesteId && i.active === false));
    r = await api("DELETE", `/api/mod/shop-items?id=${encodeURIComponent(passeTesteId)}`, { cookie: adminCookie });
    check("admin exclui o item", r.status === 200 && r.data?.deleted === passeTesteId, `status=${r.status} ${r.text.slice(0, 160)}`);
    r = await api("GET", "/api/mod/shop-items", { cookie: adminCookie });
    check("item excluído sai da lista da moderação", !(r.data?.items || []).some((i) => i.id === passeTesteId));
    r = await api("GET", "/api/mod/shop-orders", { cookie: modCookie });
    check("pedido permanece após excluir o item (snapshot)", (r.data?.orders || []).some((o) => o.id === pedido2 && o.item_name === "Passe Diário Teste" && o.price_coins === 888));
    r = await api("POST", "/api/mod/shop-orders", { cookie: coinsCookie, body: { action: "deliver", order_id: pedido2 } });
    check("usuário comum não entrega pedido (403)", r.status === 403, `status=${r.status}`);

    // --- STREAMERS PARCEIROS (Fase 1) ---
    console.log("\n[test] --- streamers parceiros ---");
    const sNick = `st${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: sNick, email: `streamer${SUFFIX}@exemplo.com`, password } });
    const sCookie = r.cookie;
    r = await api("GET", "/api/streamers");
    check("lista p?blica de streamers abre sem login", r.status === 200 && Array.isArray(r.data?.streamers), `status=${r.status}`);

    r = await api("POST", "/api/streamers/apply", { body: { platform: "twitch", channel_name: "Canal Teste", channel_url: "https://twitch.tv/canalteste", lane: "Mid", main_hero: "Chou", schedule: "Seg 20h" } });
    check("solicita??o streamer sem login ? bloqueada", r.status === 401, `status=${r.status}`);

    r = await api("POST", "/api/streamers/apply", { cookie: sCookie, body: { platform: "twitch", channel_name: "Canal Teste", channel_url: "https://site-ruim.com/canal", lane: "Mid" } });
    check("link de dom?nio inv?lido ? rejeitado", r.status === 400, `status=${r.status} ${r.text.slice(0,120)}`);

    r = await api("POST", "/api/streamers/apply", { cookie: sCookie, body: { platform: "twitch", channel_name: "Canal Teste", channel_url: "https://twitch.tv/canalteste", lane: "Mid", main_hero: "Chou", schedule: "Seg 20h" } });
    check("solicita??o streamer v?lida cria pendente", r.status === 201 && r.data?.application?.status === "pending", `status=${r.status} ${r.text.slice(0,200)}`);
    const appId = r.data?.application?.id;
    check("solicita??o retorna id", !!appId, `id=${appId}`);

    r = await api("POST", "/api/streamers/apply", { cookie: sCookie, body: { platform: "youtube", channel_name: "Outro", channel_url: "https://youtube.com/@outro" } });
    check("segunda solicita??o pendente ? bloqueada (1 por conta)", r.status === 409, `status=${r.status} ${r.text.slice(0,120)}`);

    r = await api("GET", "/api/streamers/apply", { cookie: sCookie });
    check("usu?rio v? pr?prias solicita??es", r.status === 200 && (r.data?.applications || []).some((a) => a.id === appId && a.status === "pending"), `status=${r.status}`);

    r = await api("GET", "/api/streamers");
    check("streamer pendente N?O aparece na lista p?blica", !(r.data?.streamers || []).some((a) => a.id === appId), `count=${(r.data?.streamers||[]).length}`);

    r = await api("POST", "/api/mod/action", { cookie: sCookie, body: { action: "approve_streamer", target_type: "streamer", target_id: appId } });
    check("usu?rio comum n?o aprova streamer", r.status === 403, `status=${r.status}`);

    r = await api("GET", "/api/mod/queue", { cookie: modCookie });
    check("fila mod inclui streamer pendente", r.status === 200 && (r.data?.pending_streamers || []).some((a) => a.id === appId), `status=${r.status}`);

    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve_streamer", target_type: "streamer", target_id: appId, featured_priority: 5 } });
    check("mod aprova streamer", r.status === 200 && r.data?.status === "approved", `status=${r.status} ${r.text.slice(0,200)}`);

    r = await api("GET", "/api/streamers");
    const pub = (r.data?.streamers || []).find((a) => a.id === appId);
    check("aprovado aparece na lista p?blica", !!pub, `ids=${(r.data?.streamers||[]).map(x=>x.id).join(',')}`);
    check("aprovado traz dados corretos", pub && pub.platform === "twitch" && pub.channel_url === "https://twitch.tv/canalteste" && pub.nick === sNick, `pub=${JSON.stringify(pub||null)}`);
    check("lista p?blica ordena por destaque (campo presente)", pub && pub.featured_priority === 5, `prio=${pub?.featured_priority}`);

    r = await api("GET", `/api/users/${sNick}`);
    check("perfil p?blico exp?e is_streamer ap?s aprova??o", r.status === 200 && r.data?.profile?.is_streamer === true, `status=${r.status} streamer=${r.data?.profile?.is_streamer}`);

    r = await api("GET", "/api/me", { cookie: sCookie });
    check("/api/me exp?e is_streamer ap?s aprova??o", r.status === 200 && r.data?.user?.is_streamer === true, `status=${r.status} streamer=${r.data?.user?.is_streamer}`);

    r = await api("GET", `/api/users/${sNick}`);
    check("aprovação copia canal para o perfil", r.data?.profile?.stream_url === "https://twitch.tv/canalteste", `stream_url=${r.data?.profile?.stream_url}`);
    r = await api("POST", "/api/me/stream-live", { cookie: sCookie, body: { live: true } });
    check("streamer marca ao vivo manual", r.status === 200 && r.data?.live === true, `status=${r.status} ${r.text.slice(0,160)}`);
    r = await api("GET", "/api/streamers");
    const pubLive = (r.data?.streamers || []).find((a) => a.id === appId);
    check("lista pública reflete ao vivo manual", pubLive?.live === true && pubLive?.live_source === "manual" && pubLive?.live_url === "https://twitch.tv/canalteste", `live=${pubLive?.live}/${pubLive?.live_source} url=${pubLive?.live_url}`);
    r = await api("POST", "/api/me/stream-live", { cookie: sCookie, body: { live: false } });
    check("encerra live manual", r.status === 200 && r.data?.live === false);
    r = await api("POST", "/api/me/stream-live", { cookie: coinsCookie, body: { live: true } });
    check("não-streamer não marca ao vivo", r.status === 403, `status=${r.status}`);

    const s2Nick = `st2${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: s2Nick, email: `streamer2${SUFFIX}@exemplo.com`, password } });
    const s2Cookie = r.cookie;
    r = await api("POST", "/api/streamers/apply", { cookie: s2Cookie, body: { platform: "youtube", channel_name: "Canal YT", channel_url: "https://www.youtube.com/@canalyt", lane: "Mid" } });
    check("segunda conta solicita streamer", r.status === 201, `status=${r.status} ${r.text.slice(0,120)}`);
    const appId2 = r.data?.application?.id;
    check("solicita??o 2 retorna id", !!appId2, `id=${appId2} status=${r.status}`);
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "reject_streamer", target_type: "streamer", target_id: appId2, note: "Canal inativo" } });
    check("mod recusa streamer", r.status === 200 && r.data?.status === "rejected", `status=${r.status} ${r.text.slice(0,200)}`);
    r = await api("GET", "/api/streamers");
    check("recusado n?o aparece na lista p?blica", !(r.data?.streamers || []).some((a) => a.id === appId2));
    r = await api("GET", `/api/users/${s2Nick}`);
    check("recusado n?o ganha selo de parceiro", r.status === 200 && r.data?.profile?.is_streamer !== true, `is_streamer=${r.data?.profile?.is_streamer}`);

    const s3Nick = `st3${SUFFIX}`.slice(0, 14);
    r = await api("POST", "/api/auth/register", { body: { nick: s3Nick, email: `streamer3${SUFFIX}@exemplo.com`, password } });
    const s3Cookie = r.cookie;
    r = await api("POST", "/api/streamers/apply", { cookie: s3Cookie, body: { platform: "youtube", channel_name: "Canal Teste Horario", channel_url: "https://www.youtube.com/@canalteste3", schedule: "teste" } });
    const appId3 = r.data?.application?.id;
    r = await api("POST", "/api/mod/action", { cookie: modCookie, body: { action: "approve_streamer", target_type: "streamer", target_id: appId3 } });
    check("aprova streamer com horário teste", r.status === 200, `status=${r.status}`);
    r = await api("GET", "/api/streamers");
    check("horário teste não aparece como informação", (r.data?.streamers || []).find((a) => a.id === appId3)?.schedule === null);

    console.log("Personalizadas oficiais");
    const players = new Map();
    const postGame = (cookie,body)=>api("POST","/api/customs",{cookie,body});
    const lanes = ["Mid","EXP","Jungle","Roam","Gold"];
    const rosterCookies = [coinsCookie,profCookie,authorCookie,quizCookie,marcoCookie];
    check("inscrição fechada é recusada",(await postGame(rosterCookies[0],{action:"join",rank:"Lenda",main:"Mid",alt:"EXP"})).status===409);
    check("abrir restrito a staff",(await postGame(coinsCookie,{action:"open"})).status===403);
    check("moderação abre a lista",(await postGame(modCookie,{action:"open"})).status===200);
    check("lista aberta aparece no GET",(await api("GET","/api/customs")).data.open===true);
    for (let i=0; i<10; i++) {
      const cookie = rosterCookies[i] || (await api("POST","/api/auth/register",{body:{nick:`game${i}${SUFFIX}`,password}})).cookie;
      const player = (await api("GET","/api/me",{cookie})).data?.user;
      check("participante "+i,!!player);
      if (!player) continue;
      players.set(player.id,cookie);
      const body = {action:"join",rank:"Lenda",main:lanes[i%5],alt:lanes[(i+1)%5]};
      check("inscrição "+i,(await postGame(cookie,body)).status===200);
    }
    const extraCookie=(await api("POST","/api/auth/register",{body:{nick:`extra${SUFFIX}`,password}})).cookie;
    check("lista cheia recusa o 11º",(await postGame(extraCookie,{action:"join",rank:"Lenda",main:"Mid",alt:"EXP"})).status===409);
    const filaCheia=(await api("GET","/api/customs")).data;
    check("inscrito entra direto na lista",filaCheia.queue.length===10 && filaCheia.queue.every(p=>"avatar_url" in p));
    const comFoto=filaCheia.queue[0];
    localUpdate(`UPDATE users SET avatar_r2_key='avatars/${comFoto.id}/avatar.jpg' WHERE id='${comFoto.id}'`);
    const filaFoto=(await api("GET","/api/customs")).data.queue.find(p=>p.id===comFoto.id);
    check("foto enviada aparece na fila",filaFoto.avatar_url==="/api/media/"+encodeURIComponent(`avatars/${comFoto.id}/avatar.jpg`),`avatar=${filaFoto.avatar_url}`);
    const removidoId=[...players.keys()][0];
    check("usuário comum não remove outro",(await postGame(coinsCookie,{action:"leave",user_id:[...players.keys()][1]})).status===403);
    check("staff remove inscrito",(await postGame(modCookie,{action:"leave",user_id:removidoId})).status===200);
    check("removeu da lista",(await api("GET","/api/customs")).data.queue.length===9);
    check("volta com um toque usando o perfil salvo",(await postGame(players.get(removidoId),{action:"join"})).status===200);
    check("draft com convidado excedendo 10 falha",(await postGame(modCookie,{action:"draft",guests:[{name:"Convidado X",rank:"Lenda"}]})).status===400);
    localUpdate("UPDATE users SET created_at=unixepoch()-691200 WHERE id IN (SELECT user_id FROM custom_queue)");
    check("draft restrito",(await postGame(coinsCookie,{action:"draft"})).status===403);
    check("draft oficial",(await postGame(modCookie,{action:"draft"})).status===200);
    check("sem check-in separado",(await postGame(modCookie,{action:"check"})).status===400);
    check("lista fecha ao montar os times",(await api("GET","/api/customs")).data.open===false);
    const game = (await api("GET","/api/customs")).data.match;
    check("times com avatar resolvido",game && game.roster.every(p=>"avatar_url" in p) && game.roster.find(p=>p.id===comFoto.id)?.avatar_url?.startsWith("/api/media/"));
    const shopJs=await fetch(BASE+"/js/shop.js").then(x=>x.text());
    check("loja sem seção de compras com moedas",!shopJs.includes("Moldura, banner, título e mais") && !shopJs.includes("renderRewards"));
    const tierData=await fetch(BASE+"/data/tierlist.json").then(x=>x.json());
    check("tier list gerada dos dados oficiais",tierData.heroes?.length>=130 && ["S","A","B","C","D"].every(t=>tierData.tiers?.[t]?.count>0),`heroes=${tierData.heroes?.length}`);
    check("tier list soma todos os heróis",Object.values(tierData.tiers||{}).reduce((s,t)=>s+t.count,0)===tierData.heroes.length);
    check("tier list documenta a fórmula",String(tierData.formula||"").includes("score =") && !!tierData.generated?.source);
    const streamersHtml=await fetch(BASE+"/views/streamers.html").then(x=>x.text());
    check("streamers: formulário recolhido por padrão",streamersHtml.includes('id="streamerApplyDetails"') && !/<details[^>]*\sopen[\s>]/.test(streamersHtml));
    check("streamers: botão Quero ser parceiro",streamersHtml.includes("Quero ser parceiro"));
    const appJsText=await fetch(BASE+"/js/app.js").then(x=>x.text());
    check("streamers: card ao vivo com assistir live",appJsText.includes("Assistir live") && appJsText.includes("streamersLiveBanner"));
    const tierlistHtml=await fetch(BASE+"/views/tierlist.html").then(x=>x.text());
    check("filtros da tier list sem caixa de painel",!tierlistHtml.includes("tierlist-filters panel"));
    check("título duplicado da tier list removido",appJsText.includes('tierlist:""'));
    const copaHtml=await fetch(BASE+"/views/copa.html").then(x=>x.text());
    check("página da Copa com parceiro e inscrição oficial",copaHtml.includes("Parceiro Society") && copaHtml.includes("https://copadoinfinito.com.br/mlbb"));
    check("atalho da home da Copa com inscrições abertas",(await fetch(BASE+"/js/home-hub.js").then(x=>x.text())).includes("Copa do Infinito"));
    check("cards de decisão da home com ícone e destaque da Copa",(await fetch(BASE+"/js/home-hub.js").then(x=>x.text())).includes("hub-decision-card") && (await fetch(BASE+"/css/home-hub.css").then(x=>x.text())).includes("is-copa"));
    check("regulamentos PT/ES/EN hospedados e ligados",(await fetch(BASE+"/assets/copa/regulamento-pt.pdf").then(x=>x.status))===200 && (await fetch(BASE+"/assets/copa/regulamento-es.pdf").then(x=>x.status))===200 && (await fetch(BASE+"/assets/copa/regulamento-en.pdf").then(x=>x.status))===200 && copaHtml.includes("regulamento-pt.pdf") && copaHtml.includes("regulamento-es.pdf") && copaHtml.includes("regulamento-en.pdf"));
    r = await api("GET", "/api/copa");
    check("config pública de vagas da Copa", r.status === 200 && r.data?.total === 32 && Number.isInteger(r.data?.inscritas), `cfg=${JSON.stringify(r.data)}`);
    r = await api("POST", "/api/admin/copa-settings", { cookie: modCookie, body: { inscritas: 28, total: 32 } });
    check("MOD não edita vagas da Copa (só DEV/ADM)", r.status === 403, `status=${r.status}`);
    r = await api("POST", "/api/admin/copa-settings", { cookie: adminCookie, body: { inscritas: 32, total: 32 } });
    check("ADM atualiza vagas e esgota", r.status === 200 && r.data?.sold_out === true, `status=${r.status} ${r.text.slice(0, 120)}`);
    r = await api("POST", "/api/admin/copa-settings", { cookie: adminCookie, body: { inscritas: 40, total: 32 } });
    check("inscritas maior que total é recusado", r.status === 400, `status=${r.status}`);
    r = await api("POST", "/api/admin/copa-settings", { cookie: adminCookie, body: { inscritas: 27, total: 32 } });
    check("restaura vagas da Copa", r.status === 200 && r.data?.remaining === 5);
    const reiLink="https://www.reidoscoins.com.br/?tracking=6963c2293ed38";
    check("banner Rei dos Coins na home com tracking",(await fetch(BASE+"/js/home-hub.js").then(x=>x.text())).includes(reiLink));
    check("Rei dos Coins na Copa, Torneios e rodapé",copaHtml.includes(reiLink)&&(await fetch(BASE+"/views/tournaments.html").then(x=>x.text())).includes(reiLink)&&(await fetch(BASE+"/").then(x=>x.text())).includes("Parceiro:")&&(await fetch(BASE+"/").then(x=>x.text())).includes(reiLink));
    check("duas equipes, cinco rotas, capitães, sem MMR bruto",game && ["A","B"].every(team=>{
      const side=game.roster.filter(p=>p.team===team);
      return new Set(side.map(p=>p.lane)).size===5 && side.filter(p=>p.captain).length===1 &&
        side.every(p=>!('strength' in p) && !('rating' in p));
    }));
    if(game) {
      const captain = game.roster.find(p=>p.captain);
      const left = game.roster.find(p=>p.team==="B");
      const mvp = game.roster[0].id;
      const id = game.id;
      check("capitão envia resultado",(await postGame(players.get(captain.id),{action:"report",id,mvp,winner:"A",left:[left.id]})).status===200);
      check("pendente fora do ranking",!(await api("GET","/api/customs")).data.ranking.length);
      check("jogador não valida",(await postGame(coinsCookie,{action:"validate",id})).status===403);
      const review = async ()=>(await api("GET","/api/customs",{cookie:adminCookie})).data.match.result.revision;
      const earlier = await review();
      check("moderação devolve resultado",(await postGame(adminCookie,{action:"reject",id,revision:earlier})).status===200);
      check("capitão envia nova versão",(await postGame(players.get(captain.id),{action:"report",id,mvp,winner:"A",left:[left.id]})).status===200);
      check("impede validar versão antiga",(await postGame(adminCookie,{action:"validate",id,revision:earlier})).status===409);
      check("moderação valida",(await postGame(adminCookie,{action:"validate",id,revision:await review()})).status===200);
      check("impede segundo pagamento",(await postGame(adminCookie,{action:"validate",id})).status===409);
      const final = (await api("GET","/api/customs?sort=mvps")).data;
      check("histórico e ranking após validação",final.history.length===1 && final.ranking.length===10 && final.ranking[0].mvps===1);
      for (const p of game.roster) {
        const ledger = (await api("GET","/api/coins",{cookie:players.get(p.id)})).data.entries;
        const total = ledger.filter(e=>e.source_id===id).reduce((s,e)=>s+e.amount,0);
        check("mérito individual "+p.nick,total===(p.id===left.id?0:p.id===mvp?35:p.team==="A"?25:0));
      }
    }
    // Segundo round: 7 inscritos + 3 convidados completam os times.
    check("reabre a lista",(await postGame(modCookie,{action:"open"})).status===200);
    for (const cookie of [...players.values()].slice(0,7))
      check("inscrição com um toque",(await postGame(cookie,{action:"join"})).status===200);
    check("draft com 9 falha",(await postGame(modCookie,{action:"draft",guests:[{name:"Convidado Um",rank:"Lenda"},{name:"Convidado Dois",rank:"Mestre"}]})).status===400);
    check("draft oficial com convidados",(await postGame(modCookie,{action:"draft",guests:[{name:"Convidado Um",rank:"Lenda"},{name:"Convidado Dois",rank:"Mestre"},{name:"Convidado Três",rank:"Épico"}]})).status===200);
    const game2=(await api("GET","/api/customs")).data.match;
    const convidados2=game2.roster.filter(p=>p.guest);
    check("convidados marcados no time",convidados2.length===3 && convidados2.every(p=>p.nick.startsWith("Convidado")));
    check("capitães são contas reais",game2.roster.filter(p=>p.captain).length===2 && game2.roster.filter(p=>p.captain).every(p=>!p.guest));
    const captain2=game2.roster.find(p=>p.captain);
    check("capitão registra com MVP convidado",(await postGame(players.get(captain2.id),{action:"report",id:game2.id,mvp:convidados2[0].id,winner:"A",left:[]})).status===200);
    const review2=(await api("GET","/api/customs",{cookie:adminCookie})).data.match.result.revision;
    check("moderação valida com convidados",(await postGame(adminCookie,{action:"validate",id:game2.id,revision:review2})).status===200);
    for (const p of game2.roster.filter(p=>!p.guest)) {
      const ledger=(await api("GET","/api/coins",{cookie:players.get(p.id)})).data.entries;
      const total=ledger.filter(e=>e.source_id===game2.id).reduce((s,e)=>s+e.amount,0);
      check("convidado não altera moedas de "+p.nick,total===(p.team==="A"?25:0));
    }
    const ranking2=(await api("GET","/api/customs")).data;
    check("convidados fora do ranking",!ranking2.ranking.some(p=>String(p.nick).startsWith("Convidado")));
    check("histórico com duas partidas",ranking2.history.length===2);
    // Títulos de conquista: progresso real, equipar e legado preservado.
    const rankVencedor=ranking2.ranking.find(p=>p.wins>=1);
    check("ranking expõe user_id para títulos",!!rankVencedor?.user_id);
    const titCookie=players.get(rankVencedor.user_id);
    r=await api("GET","/api/me",{cookie:titCookie});
    const titByKey=Object.fromEntries((r.data?.titles||[]).map(t=>[t.key,t]));
    check("primeira vitória desbloqueia sozinha",titByKey.primeira_vitoria?.unlocked===true);
    check("veterano mostra progresso real",titByKey.veterano?.current===rankVencedor.games && titByKey.veterano?.total===10,`games=${titByKey.veterano?.current}/${rankVencedor.games}`);
    check("mestre das builds conta aprovadas",Number.isInteger(titByKey.mestre_builds?.current));
    check("cérebro do quiz conta dias perfeitos",Number.isInteger(titByKey.cerebro_quiz?.current));
    check("fundador começa bloqueado",titByKey.fundador?.unlocked===false);
    r=await api("POST","/api/me/title",{cookie:titCookie,body:{title_key:"elite"}});
    check("equipar título bloqueado é recusado",r.status===403,`status=${r.status}`);
    r=await api("POST","/api/me/title",{cookie:titCookie,body:{title_key:"primeira_vitoria"}});
    check("equipa título desbloqueado",r.status===200 && r.data?.equipped_achievement==="primeira_vitoria",`status=${r.status}`);
    r=await api("GET",`/api/users/${rankVencedor.nick}`);
    check("perfil público mostra título equipado",r.data?.profile?.title==="Primeira vitória",`title=${r.data?.profile?.title}`);
    r=await api("POST","/api/me/title",{cookie:titCookie,body:{title_key:"none"}});
    check("equipar nenhum funciona",r.status===200 && r.data?.equipped_achievement==="none");
    r=await api("GET",`/api/users/${rankVencedor.nick}`);
    check("nenhum esconde o título",!r.data?.profile?.title);
    localUpdate(`UPDATE users SET profile_title='Lenda local' WHERE id='${rankVencedor.user_id}'`);
    r=await api("POST","/api/me/title",{cookie:titCookie,body:{title_key:"custom"}});
    check("volta ao título personalizado antigo",r.status===200 && r.data?.equipped_achievement===null);
    r=await api("GET",`/api/users/${rankVencedor.nick}`);
    check("legado personalizado preservado",r.data?.profile?.title==="Lenda local",`title=${r.data?.profile?.title}`);
    r=await api("POST","/api/mod/action",{cookie:modCookie,body:{action:"grant_title",target_type:"user",target_id:rankVencedor.nick,title_key:"fundador"}});
    check("MOD não concede Fundador",r.status===403,`status=${r.status}`);
    r=await api("POST","/api/mod/action",{cookie:adminCookie,body:{action:"grant_title",target_type:"user",target_id:rankVencedor.nick,title_key:"fundador"}});
    check("ADM concede Fundador",r.status===200,`status=${r.status} ${r.text.slice(0,160)}`);
    r=await api("GET","/api/me",{cookie:titCookie});
    check("Fundador concedido aparece desbloqueado",(r.data?.titles||[]).find(t=>t.key==="fundador")?.unlocked===true);
    console.log(`\n[test] ${passed} passaram, ${failed} falharam.`);
    if (failed) {
      console.log("Falhas:\n- " + failures.join("\n- "));
      console.log("\n--- últimos logs do wrangler ---\n" + output.slice(-4000));
    }
    process.exitCode = failed ? 1 : 0;
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      if (process.platform === "win32") {
        const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
          windowsHide: true, stdio: "ignore",
        });
        await new Promise((resolveKill) => {
          const timer = setTimeout(() => { killer.kill(); resolveKill(); }, 5000);
          killer.once("close", () => { clearTimeout(timer); resolveKill(); });
          killer.once("error", () => { clearTimeout(timer); resolveKill(); });
        });
      } else child.kill("SIGTERM");
      const stopped = await Promise.race([
        childClosed.then(() => true),
        new Promise((resolveWait) => setTimeout(() => resolveWait(false), 5000)),
      ]);
      if (!stopped) child.kill("SIGKILL");
    }
    cleanupTestDb();
  }
}

main().catch((e) => {
  console.error("[test] erro fatal:", e.message);
  cleanupTestDb();
  process.exit(1);
});
