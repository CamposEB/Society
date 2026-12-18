# Society MLBB — Fase 3 v2: site antigo literal sobre a API nova

## O que é
O frontend agora é o `site-antigo/` literal (index SPA, views, CSS e JS
originais), ligado nas rotas REST `/api/...` das fases 1–2 por um adaptador
(`docs/js/api-adapter.js`) que traduz as mensagens antigas `{t:"..."}`.
Sem lobby, sem chat/DM, sem LFG/procurar duo. Google dormente (botões
ocultos); login por Discord ou nick/email + senha, e modo visitante.

## Como extrair
1. Faça backup/commit do estado atual da branch `relancamento-cloudflare`.
2. Extraia este ZIP na raiz de `D:\Projetos\Society`, substituindo os arquivos.
   - Ele traz só o que muda em relação ao `docs/` atual (assets, dados e
     imagens idênticos ao site antigo já estavam lá e não foram duplicados).
   - `entrar.html`, `esqueci-senha.html` e `redefinir-senha.html` atuais são
     mantidos (vínculo OAuth e recuperação de senha usam essas páginas).
   - As páginas das fases 1–2 (comunidade, perfil, loja, ranking, torneios,
     builds, meta, quiz, herois, heroi, guide, tools) viram redirecionamentos
     para a SPA (`/?aba=...`).
   - Se você extraiu o ZIP da fase 3 v1, pode apagar `docs/css/fase3.css` e
     `docs/js/fase3-shell.js` (não são mais usados). Se ele substituiu
     `docs/css/social.css`, restaure com `git checkout -- docs/css/social.css`.
3. Teste:
   ```
   npx wrangler d1 migrations apply society --local
   node scripts/seed-fase2.mjs
   npx wrangler pages dev docs
   node scripts/test-local.mjs
   ```
   Abra http://localhost:8788 — a tela de login deve ser a antiga
   ("Jogue melhor. Suba junto."), com botão de Discord.
4. Sem commit/push/deploy até você aprovar o visual.

## Ligado na API nova
Login/cadastro/visitante, perfil (ver/editar), meta por rota (listar,
sugerir, votar), builds (listar, publicar, curtir), quiz do dia (5
perguntas em sequência na tela antiga) + treino + ranking, torneios
(listar, inscrever, criar/editar/cancelar pela moderação), loja de
cosméticos (comprar/equipar, aba Loja nova), denúncias, central de
moderação (denúncias, silenciar, papéis user/mod/admin) e fila de
aprovação de builds/meta pendentes.

## Removido (sem lobby/chat)
Lobby/Habbo, chat, mensagens privadas (DM), procurar duo (LFG), amigos,
seguir/posts sociais e contribuições de herói — não têm rota na API nova.
Os arquivos `views/lobby.html`, `views/dm.html`, `views/lfg.html`,
`js/lobby/*`, `js/dm-extras.js`, `js/friends.js`, `js/social.js` e os CSS
`lobby/dm/lfg` não entraram; botões e entradas de navegação foram tirados.

## Limitações honestas
- Campos do perfil sem coluna no banco (moldura, tema, cor do nome, título,
  banner/avatar enviados, privacidade, notificações, estrelas) são salvos
  só neste dispositivo (localStorage), não sincronizam entre aparelhos.
- Trocar a senha nas Configurações envia o link de redefinição por email
  (não há rota de troca direta na API). Conta sem email não redefine por aqui.
- Build só recebe curtida (▲); o voto negativo (▼) não existe na API nova.
- Inscrição em torneio é individual pelo nick (a API não guarda nome de
  equipe nem lista de jogadores); excluir torneio vira cancelar.
- Papéis beta/streamer/vip não existem na API nova (só user/mod/admin/dev).
- A lista de contas da moderação é montada do ranking do quiz (não há rota
  de listar/buscar usuários); a busca tenta o nick exato.
- A suíte `node scripts/test-local.mjs` (218 testes) não rodou no ambiente
  de geração (sem wrangler); rode aí depois de extrair. O que foi validado
  na geração: `node --check` em todos os JS, referências de arquivos,
  IDs duplicados e um teste do adaptador com API simulada
  (init/meta/builds/quiz/torneios/visitante).
