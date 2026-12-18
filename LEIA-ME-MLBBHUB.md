# Society MLBB — melhoria inspirada no MLBB Hub

Inspiração de UX apenas (sem copiar marca, textos ou assets do MLBB Hub).
Arquivos novos e aditivos — nada do frontend aprovado é substituído.

## O que entra na home
1. Busca de herói em destaque no hero (reaproveita a busca global/Ctrl K).
2. Selo honesto "Meta da comunidade" com patch/data lidos de `docs/data/meta.json`
   — sem win/pick/ban inventados.
3. Barra de decisão rápida: Vou jogar agora → meta; Escolher herói/counter →
   heróis; Montar build → builds; Treinar → quiz.
4. Timer de objetivos: informe mm:ss e veja próximos Turtle (2:00/4:00/6:00),
   Lord (8:00), Lord aprimorado (12:00) e Lord evoluído (18:00), com dica curta.
5. FAQ curta da Society antes da nota de projeto independente.
6. Mobile: grade vira 2 colunas e depois 1; busca empilha no celular.

Sem lobby/chat/DM/LFG. Google continua dormente. Sem push/deploy.

## Como aplicar
1. Faça backup/commit do estado atual da branch `relancamento-cloudflare`.
2. Extraia este ZIP na raiz de `D:\Projetos\Society` (devem surgir
   `docs\css\home-hub.css` e `docs\js\home-hub.js`).
3. Em `docs\index.html`, adicione 2 linhas:
   - antes de `</head>`:
     `<link rel="stylesheet" href="/css/home-hub.css">`
   - antes de `</body>`:
     `<script src="/js/home-hub.js" defer></script>`
4. Teste:
   - `npx wrangler pages dev docs` e abra http://localhost:8788 (Ctrl+F5)
   - confira home desktop e celular: busca, barra, timer (ex.: 07:30 → Lord em 0:30), FAQ
   - `node scripts/test-local.mjs`

## Limitações honestas
- Counter picks reais, draft simulator e win/pick/ban ao vivo ficaram fora:
  a Society não coleta essas estatísticas hoje.
- O timer usa marcos fixos de relógio (não sabe quando o objetivo morreu);
  respawn real depende da kill.
