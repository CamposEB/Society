# Society sem dados fictícios — builds e torneios

## Extrair
Extraia este ZIP na raiz de `D:\Projetos\Society`, substituindo os arquivos.

## Limpar o banco LOCAL (builds/torneios falsos já gravados)
As builds falsas do print vieram das rodadas de teste/seed no D1 local.
Rode na pasta do projeto:

```
npx wrangler d1 execute society --local --file scripts/limpar-ficticios.sql
```

Isso apaga todas as builds e torneios do banco local e os usuários de
teste/seed (email `@exemplo.com` / `@exemplo.local`). Sua conta real,
quiz, meta e loja ficam intactos.

## Testar
```
npx wrangler pages dev docs
```
Abra http://localhost:8788, dê Ctrl+F5 e confira:
- Home → "Ideias de quem joga": convite para publicar a primeira build.
- Builds: estado vazio convidativo, botão Publicar build funcionando.
- Torneios: "O primeiro torneio vem aí".

## Produção (depois, só com sua aprovação)
Antes de qualquer limpeza em produção, faça backup:
```
npx wrangler d1 export society --remote --output backup-antes-limpeza.sql
npx wrangler d1 execute society --remote --file scripts/limpar-ficticios.sql
```
Não rode o segundo comando sem aprovar antes: ele apaga todas as builds
e torneios do banco de produção.

## O que mudou
- `scripts/seed-local.sql`: sem as 2 builds de exemplo.
- `scripts/seed-fase2.mjs`: sem o "Torneio de Exemplo".
- `conteudo/builds.json` e `docs/data/builds.json`: lista vazia.
- Estados vazios convidativos na home, builds e torneios.
- Novo `scripts/limpar-ficticios.sql` (acima).
