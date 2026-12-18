# Society sem dados fictícios — builds e torneios

## Extrair
Extraia este ZIP na raiz de `D:\Projetos\Society`, substituindo os arquivos.

## Limpar o banco LOCAL (builds/torneios falsos já gravados)
As builds falsas do print vieram das rodadas de teste/seed no D1 local.
Rode na pasta do projeto:

```
npx wrangler d1 execute society --local --file scripts/limpar-ficticios.sql
```

Isso apaga builds, torneios, votos, curtidas e moedas SOMENTE de
usuários de teste/seed (email `@exemplo.*`, nicks gerados pelo
`test-local.mjs`, `adminseed`/`jogadorseed`), os torneios
"Copa de Teste..." e os itens de loja de exemplo/teste; recalcula os
contadores de votos/curtidas do que restou (a tier list nasce zerada) e
remove duplicatas sem autor da meta. Sua conta real e o conteúdo real
ficam intactos. Os testes (`node scripts/test-local.mjs`) agora rodam
num banco isolado temporário e não poluem mais este banco.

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
Não rode o segundo comando sem aprovar antes: em produção ele apaga os
dados dos usuários de teste/seed e os itens de exemplo cadastrados.

## O que mudou
- `scripts/seed-local.sql`: sem as 2 builds de exemplo.
- `scripts/seed-fase2.mjs`: sem o "Torneio de Exemplo", sem itens de loja
  de exemplo (a loja nasce vazia) e com votos da meta sempre zerados.
- `conteudo/builds.json` e `docs/data/builds.json`: lista vazia.
- Estados vazios convidativos na home, builds e torneios.
- `scripts/limpar-ficticios.sql` (acima): escopado a teste/seed, com
  recálculo de votos/curtidas reais e dedupe da meta sem autor.
- Moedas: só prêmio de torneio e concessão dev/mod/adm com motivo
  (quiz/build/meta/curtidas/login não pagam mais) — textos atualizados.
- `scripts/test-local.mjs`: banco isolado por execução (`--persist-to`
  temporário), sem poluir o banco local de desenvolvimento.
