# Society

Site da comunidade: simples, sem banco de dados, com informações úteis e calculadora de win rate.

O código da versão anterior (Lobby) está na branch `legado-lobby`.

---

## Relançamento na Cloudflare (branch `relancamento-cloudflare`)

Relançamento com login, perfil, builds enviadas pelos jogadores com curtidas e moderação, usando **Cloudflare Pages + Pages Functions + D1**, ao lado do site estático atual (que continua funcionando em `docs/`). Sem framework novo: JavaScript puro, visual preto/dourado do site atual, textos em pt-BR.

> **Atenção:** este trabalho está na branch `relancamento-cloudflare`, **sem deploy e sem push** até aprovação. O commit na branch principal (`main`) não foi tocado.

### Como testar localmente

```bash
npm i -D wrangler              # já está no package.json (npx wrangler também funciona)
cp .dev.vars.example .dev.vars # preencher com valores de teste (o arquivo é ignorado pelo git)
npx wrangler d1 migrations apply society --local
npx wrangler pages dev docs    # banco local vem do wrangler.toml (binding DB)
```

Observação do teste local: `wrangler pages dev docs --d1 DB` criou um banco local vazio separado do arquivo das migrations quando o `database_id` ainda é o placeholder `TODO-...`. Por isso o comando acima **sem** `--d1` é o que foi testado e funciona com o placeholder.

Teste automatizado (sobe o Pages dev, aplica migrations e roda os cenários de todas as etapas):

```bash
node scripts/test-local.mjs
```

Sem chave do Resend no dev, o link de recuperação de senha aparece **só no console local** do `wrangler pages dev`.

Seed local opcional (1 admin de teste + 1 jogador + 2 builds aprovadas; senha local `society123`):

```bash
npx wrangler d1 execute society --local --file scripts/seed-local.sql
```

### O que falta configurar (só você pode fazer)

1. **D1 de produção**: `npx wrangler d1 create society` e colar o `database_id` real no `wrangler.toml` (hoje está o placeholder `TODO-preencher-apos-criar-o-d1`). Depois:
   `npx wrangler d1 migrations apply society --remote`
2. **Variáveis no Cloudflare Pages** (Settings → Environment variables, Production e Preview): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `SESSION_SECRET`, `APP_ORIGIN` (URL pública, ex.: `https://society-128.pages.dev`), `RESEND_API_KEY`, `EMAIL_FROM`.
3. **Google OAuth** (console.cloud.google.com → APIs e Serviços → Credenciais → ID do cliente OAuth, tipo "Aplicativo da Web"). Redirect URIs:
   - dev: `http://localhost:8788/api/auth/google/callback`
   - produção: `https://SEU-DOMINIO/api/auth/google/callback`
4. **Discord OAuth** (discord.com/developers/applications → seu app → OAuth2). Redirects:
   - dev: `http://localhost:8788/api/auth/discord/callback`
   - produção: `https://SEU-DOMINIO/api/auth/discord/callback`
5. **Resend** (resend.com): criar conta, verificar um domínio, gerar a chave (`RESEND_API_KEY`) e definir `EMAIL_FROM` com remetente desse domínio verificado. Sem isso, em produção nenhum email sai (o fluxo não quebra: a resposta ao usuário continua genérica).
6. **Rei dos Coins**: trocar o placeholder único em `docs/js/social.js` (`REI_DOS_COINS_URL`, marcada com `TODO(Campos)`) pelo link/cupom oficial já com UTM.

### Decisões tomadas nesta implementação

- **Vínculo de conta OAuth × senha**: se Google/Discord trouxer um email que já existe numa conta com senha, **não** vinculamos automaticamente. O callback guarda um vínculo pendente assinado (10 min) e leva para `entrar.html?vincular=1`, onde a pessoa confirma **a senha da conta existente** (`POST /api/auth/link-oauth`) para vincular. Se a conta existente for só de outro provedor social, bloqueamos com mensagem clara pedindo para entrar com aquele provedor.
- **Nick no primeiro acesso**: conta criada por OAuth ou só com email nasce com nick provisório (`u_...`) e `needs_nick = 1` (coluna extra no schema). Builds/perfil ficam bloqueados até escolher o nick definitivo em `perfil.html?primeiro=1`.
- **Builds automáticas**: autor com **3+ builds aprovadas** (ou mod/admin/dev) publica direto como `approved`; os demais nascem `pending`. Editar herói/itens de build aprovada volta para `pending`; editar só observações/emblema/feitiço/patch mantém aprovada. Editar build `rejected` a devolve para `pending`.
- **CSRF**: cookie `SameSite=Lax` + checagem de `Origin` (ou `Referer`) nas rotas POST/PATCH/DELETE + exigência de `Content-Type: application/json`. Sem token CSRF separado nesta fase.
- **Rate limit persistido no D1**: além do schema pedido, foi criada a tabela `rate_limits` (a memória de uma isolate do Workers não é compartilhada entre requisições/processos). Login: 5 falhas → bloqueio de 15 min por IP+identificador e por IP. Recuperação: máx. 3 links/hora por email e 20/hora por IP, sempre com resposta genérica.
- **Catálogos**: heróis validados contra `docs/data/official/index.json` (133) e itens contra `BUILD_ITEM_CATALOG` de `docs/js/community-static.js` (99, com aliases canonicalizados). Regenerar com `node scripts/gerar-catalogo.mjs` após atualizar o catálogo.
- **Rota extra** `GET /api/me/builds` (minhas builds com status, para a página de perfil) e `POST /api/auth/link-oauth` (vínculo descrito acima). Ação extra de moderação `resolve_report`/`dismiss_report` e `set_role` (só admin/dev; `dev` só via SQL no D1).
- **Moderação**: mod/admin/dev aprovam/rejeitam/ocultam builds, silenciam (padrão 24h, ou `hours`/`minutes`), banem/desbanem, resolvem denúncias — sempre gravando em `moderation_actions`. Ninguém modera a si mesmo; mod não mexe com mod/admin/dev; admin não mexe com admin/dev.
- **Avatar**: URL externa `https://` (Google/Discord) ou inicial do nick. Upload para R2 ficou preparado no `wrangler.toml` comentado, fora desta fase.
- **Links nas páginas atuais**: entrada "Comunidade" na sidebar só em `index.html` e `builds.html` (+ botão "Recarregar diamantes" no rodapé da home e sob o aviso em `builds.html`), sem tocar no layout. Atenção: `build-estatico/` regenera essas páginas — uma regeneração pode sobrescrever esses links pontuais e o `pages-config.js`.
- **Cache do PWA**: `docs/sw.js` subiu para `society-mlbb-v3` para os links novos não ficarem presos no cache antigo.

### Estrutura criada

```
functions/
  _lib/ db.js session.js password.js validate.js respond.js ratelimit.js email.js oauth.js catalog.js builds.js
  api/
    auth/ google.js google/callback.js discord.js discord/callback.js
          register.js login.js logout.js forgot-password.js reset-password.js link-oauth.js
    me.js  me/profile.js  me/builds.js
    builds.js  builds/[id].js  builds/[id]/like.js
    users/[nick].js  reports.js
    mod/queue.js  mod/action.js
migrations/0001_init.sql
scripts/ gerar-catalogo.mjs  gerar-hash-senha-local.mjs  seed-local.sql  promover-admin-local.sql  test-local.mjs
docs/ entrar.html esqueci-senha.html redefinir-senha.html perfil.html comunidade.html termos.html privacidade.html
      css/social.css  js/social.js js/entrar.js js/esqueci-senha.js js/redefinir-senha.js js/perfil.js js/comunidade.js js/itens-catalog.js
wrangler.toml  .dev.vars.example
```

### Promover-se a admin

Dev local: edite `scripts/promover-admin-local.sql` com seu nick de teste e rode
`npx wrangler d1 execute society --local --file scripts/promover-admin-local.sql`.
Em produção, o mesmo comando com `--remote` (quando você decidir), ou peça a outro admin promover pelo painel de moderação (`set_role`).
