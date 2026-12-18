# Society MLBB — Comandos de Produção (pré-aprovação)

Nada abaixo será executado até você aprovar cada passo. Ordem obrigatória.

## Pré-requisitos já no painel Cloudflare

- D1: `mlbb-society` (id: `8ebc27a9-ec9d-4c80-9877-b47259531683`)
- R2: bucket `mlbb-society` (privado, sem r2.dev público, sem domínio customizado)
- wrangler.toml já atualizado com `database_name = "mlbb-society"`,
  `database_id = "8ebc27a9-ec9d-4c80-9877-b47259531683"` e binding R2 `IMAGES`
  → `bucket_name = "mlbb-society"`

---

## Passo 1 — Backup/export do D1 remoto (antes de qualquer limpeza)

```bash
# Exporta o banco remoto mlbb-society para um arquivo SQL
npx wrangler d1 export mlbb-society --remote --output backup-$(date +%Y%m%d-%H%M%S).sql

# Confirma que o arquivo foi gerado e não está vazio
ls -lh backup-*.sql
```

**O que falta colar do painel:** nada aqui — o nome do banco já está em wrangler.toml.

---

## Passo 2 — Aplicar migrations no D1 remoto mlbb-society

```bash
npx wrangler d1 migrations apply mlbb-society --remote
```

Isso aplica `0001` até `0005_r2-fotos.sql` (inclui colunas `avatar_r2_key`, `banner_r2_key`,
`avatar_focal_x/y`, `avatar_zoom`, `banner_focal_x/y`, `banner_zoom`).

**O que falta colar do painel:** nada — database_name e database_id já estão no wrangler.toml.

---

## Passo 3 — Seed inicial sem dados fictícios

A loja usa itens reais (sem catalogo fictício de exemplo). Não cria torneio, não cria voto,
não cria usuário de teste.

```bash
# Gera o SQL da loja + meta inicial
node scripts/seed-fase2.mjs
```

Este script roda `wrangler d1 execute mlbb-society --local --file .wrangler/seed-fase2.sql`.
Para rodar no **remoto**, use:

```bash
npx wrangler d1 execute mlbb-society --remote --file .wrangler/seed-fase2.sql
```

Itens da loja (reais, preços em moedas, editáveis na moderação):
- Membro Estrela — 500 moedas
- Passe Semanal — 300 moedas (estoque 20)
- Passe Mensal — 900 moedas
- Skin Épica — 2500 moedas (estoque 10)
- 86 Diamantes — 450 moedas

Meta inicial: indicações de `conteudo/meta.json` com `status=approved` e votos zerados
(sem votos fictícios).

**O que falta colar do painel:** nada.

---

## Passo 4 — Variáveis e secrets do Pages (produção)

Configurar no dashboard Cloudflare Pages → Settings → Environment variables (produção):

| Variável | Valor | Tipo |
|---|---|---|
| `APP_ORIGIN` | `https://seu-dominio.pages.dev` (ou domínio customizado) | texto |
| `DISCORD_CLIENT_ID` | do Discord Developer Portal | texto |
| `DISCORD_CLIENT_SECRET` | do Discord Developer Portal | secret |
| `SESSION_SECRET` | string aleatória longa (ex.: 64 chars hex) | secret |
| `RESEND_API_KEY` | opcional, se usar email via Resend | secret |
| `EMAIL_FROM` | opcional, remetente dos emails | texto |

**O que falta colar do painel:**
- `APP_ORIGIN`: a URL onde as Pages ficarão hospedadas (ex.: `https://society-xxx.pages.dev`)
- `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET`: do Discord Developer Portal
- `SESSION_SECRET`: gerar um novo segredo forte para produção (não reuse o local)
- Redirect URI do Discord deve ser: `https://<APP_ORIGIN>/api/auth/discord/callback`

---

## Passo 5 — Promover sua conta a dev no banco remoto

Depois que você criar sua conta em produção (via cadastro normal no site):

```bash
# Substitua <SEU_NICK> pelo nick que você cadastrou
npx wrangler d1 execute mlbb-society --remote \
  --command "UPDATE users SET role = 'dev' WHERE lower(nick) = lower('<SEU_NICK>')"
```

**O que falta colar do painel:** nada — só o nick da sua conta.

---

## Resumo do que falta você colar do painel Cloudflare

1. **database_id** do D1 → já colado: `8ebc27a9-ec9d-4c80-9877-b47259531683` (está em wrangler.toml)
2. **APP_ORIGIN** → URL de produção das Pages (ex.: `https://society-xxx.pages.dev`)
3. **DISCORD_CLIENT_ID** / **DISCORD_CLIENT_SECRET** → Discord Developer Portal
4. **SESSION_SECRET** → gerar segredo forte para produção
5. **RESEND_API_KEY** / **EMAIL_FROM** → opcional, só se usar email
6. **Seu nick de produção** → para o passo de promoção a dev

Nenhum comando remoto foi executado. Tudo aguarda sua aprovação passo a passo.
