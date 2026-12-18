# Society MLBB — Relançamento na Cloudflare

Você vai implementar o relançamento do site da comunidade **Society MLBB** neste repositório (`CamposEB/Society`). Leia este prompt inteiro antes de escrever código e siga a ordem das etapas. Ao final de cada etapa, pare, rode os testes indicados e me mostre o resultado antes de continuar.

## Contexto

- Hoje o site é estático (HTML/CSS/JS puro + PWA), publicado no Cloudflare Pages em https://society-128.pages.dev/. As páginas atuais ficam em `docs/` (`index.html`, `herois.html`, `heroi.html`, `builds.html`, `meta.html`, `guide.html`, `quiz.html`, `tools.html`, `css/`, `js/`, `data/`, `assets/`, `img/`, `manifest.json`, `sw.js`, `ads.txt`, `_redirects`). Há scripts geradores em `build-estatico/` e dados editáveis em `conteudo/` (`meta.json`, `builds.json`).
- Antigamente o site era completo: login, perfil, builds enviadas pelos usuários com votos, moderação. O backup disso está na branch `legado-lobby` e na pasta `site-antigo/`. Use como **referência de modelo de dados, regras de negócio e visual** — não restaure o backend antigo (FastAPI/Firestore/Supabase). Os dados antigos foram apagados: **começamos do zero**, sem migração.
- Visual: preto + dourado, combinando com o site atual. Textos da interface em pt-BR.

## Regras invioláveis

1. **Trabalhe em branch nova chamada `relancamento-cloudflare`.** Não altere a branch principal nem quebre o site que está no ar. As páginas atuais continuam funcionando; as novas entram ao lado.
2. **Não apague nem altere** `site-antigo/` nem a branch `legado-lobby`.
3. **Nunca commite segredos**: nada de client secret, token, senha ou chave no código ou no repo. Segredos só via variáveis de ambiente (`.dev.vars` local, que deve estar no `.gitignore`, e variáveis do Cloudflare Pages em produção). Confira o `.gitignore` e adicione `.dev.vars` e `.wrangler/` se faltarem.
4. Nada de senha em texto puro no banco. Hash com **PBKDF2-SHA256** via Web Crypto (runtime Workers não tem argon2/bcrypt nativos): salt aleatório de 16 bytes por usuário, no mínimo 100.000 iterações, comparação em tempo constante. Guarde no formato `pbkdf2$iteracoes$salt_base64$hash_base64`.
5. Sessão via cookie `HttpOnly`, `Secure`, `SameSite=Lax`, token aleatório de 32+ bytes; no banco guarde só o **hash SHA-256** do token, com expiração, para poder revogar.
6. Valide tudo no servidor (nick, itens, tamanhos, tipos). Escape HTML em tudo que o usuário escreve ao exibir. Rate limit nas rotas de escrita e de login (por IP e por usuário).
7. Recuperação de senha só por email, com token aleatório forte, expiração curta, uso único e somente o hash do token no banco. Nunca envie senha (nova ou antiga) por email.
8. Aviso visível no rodapé das páginas novas: "Projeto de fã, sem afiliação com a Moonton." Crie páginas de termos e privacidade simples.

## Stack alvo

- **Cloudflare Pages** (site atual, sem mudar a publicação)
- **Pages Functions** em `functions/api/...` (API JSON)
- **Cloudflare D1** como banco (binding `DB`)
- **Cloudflare R2** para avatares enviados (binding `AVATARS`) — só se o upload de avatar entrar nesta fase; senão, avatar é URL do Google/Discord ou inicial do nick
- Sem framework pesado: JavaScript puro nas Functions e nas páginas novas, seguindo o padrão do site atual

### Estrutura de pastas a criar

```
functions/
  api/
    auth/
      google.js            (GET: redireciona pro OAuth)
      google/callback.js
      discord.js
      discord/callback.js
      register.js          (POST: email ou usuário + senha)
      login.js             (POST: email/usuário + senha)
      forgot-password.js   (POST: solicita recuperação por email)
      reset-password.js    (POST: valida token e define nova senha)
      logout.js
    me.js                  (GET: usuário da sessão)
    me/profile.js          (POST: criar nick no 1º acesso / editar perfil)
    builds.js              (GET listar/buscar, POST criar)
    builds/[id].js         (GET, PATCH, DELETE)
    builds/[id]/like.js    (POST toggle)
    users/[nick].js        (GET perfil público)
    reports.js             (POST denúncia)
    mod/queue.js           (GET fila de moderação)
    mod/action.js          (POST aprovar/rejeitar/ocultar/mute/banir)
  _lib/
    db.js  session.js  password.js  validate.js  ratelimit.js  respond.js  email.js
migrations/
  0001_init.sql
docs/                      (páginas novas ao lado das atuais)
  entrar.html  esqueci-senha.html  redefinir-senha.html
  perfil.html  comunidade.html  termos.html  privacidade.html
wrangler.toml
.dev.vars.example          (só nomes das variáveis, sem valores)
```

Ajuste os nomes se o padrão do repo pedir, mas mantenha essa organização.

## Banco de dados (D1) — schema completo

Crie `migrations/0001_init.sql` com exatamente este schema (pode acrescentar índices úteis):

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,                 -- uuid
  nick TEXT UNIQUE NOT NULL,           -- 3-14 chars, [A-Za-z0-9_]
  display_name TEXT NOT NULL,
  email TEXT UNIQUE,                   -- pode ser NULL (login só por usuário/senha ou OAuth sem email)
  password_hash TEXT,                  -- NULL para contas só OAuth; formato pbkdf2$...
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'user',   -- user|mod|admin|dev
  rank TEXT, lane TEXT, main_hero TEXT, game_id TEXT, bio TEXT,
  coins INTEGER NOT NULL DEFAULT 0,    -- reservado p/ fase 2
  status TEXT NOT NULL DEFAULT 'active', -- active|muted|banned
  muted_until INTEGER,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_users_nick_lower ON users(lower(nick));
CREATE UNIQUE INDEX idx_users_email_lower ON users(lower(email)) WHERE email IS NOT NULL;

CREATE TABLE auth_identities (
  provider TEXT NOT NULL,              -- google|discord
  provider_uid TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  email TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_uid)
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,                 -- hash SHA-256 do token do cookie
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE password_reset_tokens (
  id TEXT PRIMARY KEY,                 -- hash SHA-256 do token enviado por email
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,         -- expiração curta: 1 hora após a solicitação
  used_at INTEGER,                     -- preenchido no uso; token é de uso único
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_password_reset_user ON password_reset_tokens(user_id, created_at DESC);
CREATE INDEX idx_password_reset_expiry ON password_reset_tokens(expires_at);

CREATE TABLE builds (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id),
  hero TEXT NOT NULL,
  lane TEXT,                           -- EXP|Jungle|Mid|Gold|Roam
  items_json TEXT NOT NULL,            -- lista ordenada de itens, mínimo 3
  emblem TEXT, spell TEXT, patch TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending|approved|rejected|hidden
  likes_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_builds_hero ON builds(hero, status, likes_count DESC);
CREATE INDEX idx_builds_recent ON builds(status, created_at DESC);

CREATE TABLE build_likes (
  build_id TEXT NOT NULL REFERENCES builds(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (build_id, user_id)
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL,           -- build|user
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open|resolved|dismissed
  created_at INTEGER NOT NULL,
  resolved_by TEXT, resolved_at INTEGER
);

CREATE TABLE moderation_actions (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,                -- approve|reject|hide|mute|ban|unban
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL
);
```

Timestamps em segundos (epoch). IDs com `crypto.randomUUID()`.

## Autenticação — 4 formas de entrar

Todas criam/encontram o mesmo `users` e terminam com sessão por cookie:

1. **Google OAuth 2.0** (Authorization Code + PKCE se possível): `GET /api/auth/google` redireciona; callback troca o code, busca perfil (sub, email, nome, foto), cria `auth_identities` se não existir.
2. **Discord OAuth 2.0**: mesmo fluxo (id, email, username, avatar).
3. **Email + senha**: cadastro em `POST /api/auth/register` com email válido e senha forte (mín. 8 caracteres).
4. **Usuário (nick) + senha**: cadastro só com nick e senha, email opcional.

Regras:
- No primeiro acesso (qualquer método), se o usuário ainda não tem nick definitivo, peça a criação do nick (3–14, `[A-Za-z0-9_]`, único sem diferenciar maiúsculas) antes de liberar builds/perfil.
- Se um OAuth trouxer email que já existe numa conta com senha, **não** una automaticamente sem confirmação: peça a senha da conta existente para vincular, ou bloqueie com mensagem clara. Documente o comportamento escolhido no README da branch.
- Login com senha: limite de tentativas (ex.: 5 falhas → bloqueio temporário de 15 min por IP+identificador), mensagem de erro genérica ("usuário ou senha incorretos"), nunca revele se o email/nick existe.
- `POST /api/auth/logout` apaga a sessão no banco e limpa o cookie.
- Usuário `banned` não loga nem escreve; `muted` (dentro do prazo) não publica build.
- Proteção CSRF nas rotas POST/PATCH/DELETE autenticadas (token ou checagem de `Origin`/`Referer` + SameSite=Lax — documente a escolha).
- No cadastro só com usuário/senha, o email continua opcional, mas a tela deve recomendar cadastrar um email e avisar com clareza: **sem email cadastrado, não há como recuperar a senha**. Quem entra com Google/Discord usa a recuperação da própria conta Google/Discord.

### Recuperação de senha por email

Implemente o fluxo completo para contas com senha e email cadastrado:

1. `POST /api/auth/forgot-password` recebe `{ email }`, normaliza para minúsculas e responde **sempre a mesma mensagem genérica** (ex.: "Se houver uma conta com esse email, enviaremos um link de recuperação."), exista ou não a conta, tenha ela senha ou seja só OAuth. Nunca revele se o email está cadastrado.
2. Se existir conta elegível (email cadastrado e `password_hash` preenchido), gere token aleatório de pelo menos 32 bytes com `crypto.getRandomValues`, codificado em base64url. Guarde no D1 somente o hash SHA-256 dele em `password_reset_tokens`, com `expires_at` de **1 hora**. Ao gerar um token novo, invalide os anteriores ainda não usados do mesmo usuário.
3. Envie por email o link `${APP_ORIGIN}/redefinir-senha.html?token=<token>`. `APP_ORIGIN` é a origem configurável do site (localhost no dev, domínio público em produção) — não fixe domínio no código. O email, em pt-BR, explica que o link vale por 1 hora, é de uso único e pode ser ignorado se a pessoa não pediu. **Nunca envie senha por email.**
4. Envio a partir das Pages Functions com `fetch`, usando o **Resend** (plano gratuito suficiente para o começo; confira os limites atuais ao implementar): `POST https://api.resend.com/emails`, header `Authorization: Bearer <RESEND_API_KEY>`, remetente vindo de `EMAIL_FROM`. Chave e remetente só por variável de ambiente, nunca no repo. Isole isso em `functions/_lib/email.js` para trocar de provedor depois sem mexer nas rotas.
5. Se `RESEND_API_KEY`/`EMAIL_FROM` faltarem no ambiente local, não quebre o fluxo: registre o link apenas no console local de desenvolvimento. Em produção, nunca devolva o token na resposta da API nem grave token/link em log; se o envio falhar, registre só o erro genérico do provedor.
6. `POST /api/auth/reset-password` recebe `{ token, new_password }`. Valide força da nova senha (mín. 8 caracteres), calcule o hash do token e busque um registro não usado e não expirado. Token inválido, expirado ou já usado retorna erro genérico ("link inválido ou expirado"), sem detalhes.
7. Ao redefinir com sucesso, numa mesma operação/lote: atualize `password_hash` (PBKDF2, salt novo), marque o token como usado (`used_at`), invalide os demais tokens do usuário e **apague todas as sessões dele** — ele entra de novo com a senha nova em todos os aparelhos. Não faça login automático após a troca.
8. Rate limit nas duas rotas: por IP e por email/token (ex.: poucas solicitações por hora, com espera entre pedidos para o mesmo email), sem mudar a resposta genérica. Use `context.waitUntil` para o envio quando disponível, para o tempo de resposta não revelar se a conta existe.

## API — rotas e comportamento

- `POST /api/auth/forgot-password` → solicita recuperação; resposta genérica idêntica exista ou não conta com o email (ver fluxo acima).
- `POST /api/auth/reset-password` → valida token de uso único (1h) e define nova senha, invalidando tokens restantes e todas as sessões do usuário.
- `GET /api/me` → usuário da sessão ou 401.
- `POST /api/me/profile` → cria nick (1º acesso) / edita perfil (display_name, rank, lane, main_hero, game_id, bio, avatar_url). Valide tamanhos.
- `GET /api/builds?hero=&lane=&sort=likes|recent&page=` → só `approved`, paginado (20/página), com autor (nick, avatar) e se o usuário logado já curtiu.
- `POST /api/builds` (logado) → valida herói e itens contra o catálogo existente no repo (`conteudo/`, `docs/data/`, `site-antigo/data/` — use a fonte atual do site), mínimo 3 itens em ordem. **Build de usuário novo nasce `pending`** (fila de moderação); usuário com builds já aprovadas pode nascer `approved` — defina a regra (ex.: 3 aprovadas) e documente.
- `GET /api/builds/:id` → detalhe (pending/rejected/hidden só para autor e moderação).
- `PATCH/DELETE /api/builds/:id` → autor ou mod/admin. Editar build aprovada volta para `pending` se mudar itens/herói.
- `POST /api/builds/:id/like` → toggle, 1 por pessoa, **autor não curte a própria build**; atualize `likes_count` na mesma transação/lote.
- `GET /api/users/:nick` → perfil público + builds aprovadas dele.
- `POST /api/reports` (logado) → denúncia de build ou usuário, com motivo.
- `GET /api/mod/queue` (mod/admin) → builds pending + denúncias abertas.
- `POST /api/mod/action` (mod/admin) → approve/reject/hide/mute/ban/unban, sempre registrando em `moderation_actions`. Admin pode promover papel (user/mod/admin) — rota separada se preferir, só admin/dev.

Respostas JSON com erro padronizado: `{ "error": "mensagem em pt-BR" }` e status HTTP correto.

## Páginas novas (visual preto/dourado do site atual)

- `entrar.html` — botões "Entrar com Google", "Entrar com Discord", formulário email/usuário + senha, aba de cadastro (com recomendação de cadastrar email e aviso de que conta sem email não tem recuperação de senha) e link "Esqueci minha senha".
- `esqueci-senha.html` — pede o email e mostra sempre a mensagem genérica de confirmação, sem dizer se a conta existe.
- `redefinir-senha.html` — lê o `token` da URL, pede nova senha + confirmação, trata link inválido/expirado com caminho para pedir outro, e ao concluir manda para `entrar.html`.
- `perfil.html` — meu perfil (editar), minhas builds, status de cada uma.
- `comunidade.html` — builds da comunidade: busca por herói/rota, ordenação por curtidas/recentes, enviar build (logado), curtir, denunciar.
- Perfil público acessível por `perfil.html?nick=...` ou página própria — escolha o mais simples e consistente.
- `termos.html` e `privacidade.html` — textos curtos e honestos (dados coletados, login social, moderação, aviso de projeto de fã).
- Link "Comunidade" / "Entrar" na navegação das páginas novas e, **sem quebrar nada**, um link discreto nas páginas atuais se for seguro (senão, deixe para depois e me avise).

## Rei dos Coins (parceria)

Botão/link discreto **"Recarregar diamantes"** na home/comunidade e na página de builds, com `rel="sponsored noopener"` e UTM (`utm_source=society&utm_medium=site`). O link/cupom final ainda não foi passado: deixe **placeholder claro e único** numa constante/config fácil de trocar, por exemplo:

```js
// TODO(Campos): trocar pelo link/cupom oficial da parceria Rei dos Coins
export const REI_DOS_COINS_URL = "https://exemplo.invalid/rei-dos-coins?utm_source=society&utm_medium=site";
```

Nada de promessa de diamante grátis; só a loja parceira.

## Variáveis de ambiente e wrangler

Crie `.dev.vars.example` (sem valores) e documente no README da branch:

```
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
DISCORD_CLIENT_ID=
DISCORD_CLIENT_SECRET=
SESSION_SECRET=
APP_ORIGIN=            # ex.: http://localhost:8788 no dev; URL pública em produção (base do link de recuperação)
RESEND_API_KEY=        # chave do provedor de email (recuperação de senha)
EMAIL_FROM=            # remetente verificado, ex.: Society MLBB <nao-responda@seudominio.com.br>
```

`wrangler.toml` de exemplo (ajuste nomes/IDs com placeholders comentados — **não invente IDs reais**):

```toml
name = "society"
pages_build_output_dir = "docs"
compatibility_date = "2026-12-17"

[[d1_databases]]
binding = "DB"
database_name = "society"
database_id = "TODO-preencher-apos-criar-o-d1"

# [[r2_buckets]]
# binding = "AVATARS"
# bucket_name = "society-avatars"
```

Inclua no README os comandos para eu criar o D1 e aplicar migrations em produção quando for a hora (`wrangler d1 create society`, `wrangler d1 migrations apply society --remote`) e onde cadastrar as variáveis no painel do Cloudflare Pages. **Não faça deploy nem push sem eu pedir.**

## Ordem de implementação (etapas testáveis)

Faça uma etapa por vez, teste e me mostre antes de seguir:

1. **Base**: branch `relancamento-cloudflare`, `.gitignore` conferido, `wrangler.toml`, `.dev.vars.example`, migration `0001_init.sql`, `_lib/` (db, respond, validate, password, session, ratelimit).
2. **Auth senha**: register/login/logout/me + criação de nick, com aviso no cadastro de que conta sem email não tem recuperação. Teste: cadastrar, sair, entrar de novo, senha errada, nick duplicado.
3. **Recuperação de senha**: tabela `password_reset_tokens`, rotas forgot/reset, envio via Resend isolado em `_lib/email.js` e páginas esqueci/redefinir. Teste: pedir recuperação com email cadastrado e com email inexistente (resposta idêntica nos dois casos), abrir o link e trocar a senha, tentar reusar o mesmo link (deve falhar), token expirado (deve falhar), senha nova fraca (deve falhar), sessões antigas derrubadas após a troca, conta só com usuário sem email não recebe nada e a resposta continua genérica, rate limit segurando pedidos repetidos.
4. **Auth OAuth**: Google e Discord (código completo; no dev local, se faltarem credenciais, deixe o fluxo pronto e me diga exatamente o que cadastrar nos consoles do Google/Discord, incluindo redirect URIs de dev e produção).
5. **Perfil**: editar meu perfil + perfil público.
6. **Builds**: criar (pending p/ usuário novo), listar/buscar aprovadas, detalhe, editar/excluir, curtir (sem curtir a própria).
7. **Moderação**: denúncia, fila, aprovar/rejeitar/ocultar/mute/banir, registro em `moderation_actions`. Inclua um script/SQL de exemplo para eu me promover a admin no D1 local.
8. **Páginas**: entrar, esqueci/redefinir senha, perfil, comunidade, termos, privacidade + botão Rei dos Coins (placeholder) + aviso de projeto de fã.
9. **Seed de exemplo** (só local): script SQL com 1 admin de teste e algumas builds aprovadas de exemplo para eu ver a comunidade funcionando. Nada de seed em produção sem eu pedir.

## Como testar localmente

Documente e use:

```bash
npm i -D wrangler        # se ainda não houver
cp .dev.vars.example .dev.vars   # preencher com valores de teste
npx wrangler d1 migrations apply society --local
npx wrangler pages dev docs --d1 DB
```

Confira: site atual abre igual (home, heróis, builds estáticas), cadastro/login funcionam, recuperação de senha completa o ciclo (pedir → link → trocar → entrar com a nova; link reusado/expirado falha; email inexistente recebe a mesma resposta genérica), build nova cai na fila, moderação aprova e ela aparece na comunidade, curtida conta uma vez só, denúncia chega na fila. Sem chave do Resend no dev, o link de recuperação aparece só no console local.

## Fora do escopo agora (fase 2)

Lobby/chat/DM em tempo real, LFG, torneios, quiz, moedas/loja, meta por rota. Não implemente; o schema já deixa espaço (`coins` reservado).

## Entrega

Ao final, me entregue: resumo do que foi feito por etapa, arquivos criados/alterados, como testar, o que falta eu configurar (credenciais OAuth, conta/chave/domínio do Resend, D1 de produção, link da Rei dos Coins) e qualquer decisão que você tomou por conta própria. Sem deploy e sem push até eu aprovar.



