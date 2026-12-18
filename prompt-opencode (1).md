Analise o projeto Society MLBB inteiro na branch relancamento-cloudflare e corrija os detalhes finais para deixar pronto para a comunidade. Contexto: frontend é o site-antigo literal em docs/ ligado às APIs Cloudflare em functions/ pelo docs/js/api-adapter.js; sem lobby, sem chat/DM, sem LFG; Google dormente; builds e torneios fictícios já foram removidos dos seeds e o D1 local foi limpo com scripts/limpar-ficticios.sql; a tela de Configurações ganhou docs/css/settings.css.

Faça nesta ordem, em etapas testáveis, sem push e sem deploy sem minha aprovação:

1. Auditoria rápida: liste o que está quebrado, incompleto ou inconsistente (telas, links, classes CSS órfãs, chamadas de API sem rota, textos de exemplo). Corrija os itens simples direto e me mostre a lista do que ficou.

2. Meu cargo de dev: minha conta (Campos) deve ter cargo de desenvolvedor/admin no site — badge visível no perfil e nas builds, acesso à central de moderação e permissões de admin nas APIs. Garanta que isso vem do banco (role), não de nick hardcoded, e me diga o comando SQL para promover minha conta no D1 local e, depois, em produção.

3. Login via Discord: teste o fluxo completo local (redirect, callback, criação de conta pedindo nick, vínculo com conta existente, logout, sessão persistente). Corrija o que falhar e confirme as Redirect URIs necessárias no Discord Developer Portal para localhost e para society-128.pages.dev. Login por email/usuário e senha e recuperação de senha também devem continuar funcionando.

4. Perfil: melhore e corrija os detalhes — avatar, banner, nick, rota principal, heróis favoritos, estatísticas, moedas/extrato, cosméticos equipados, minhas builds, badges/cargos. Campos que hoje salvam só no dispositivo (moldura, tema, cor do nome, banner/avatar enviados, privacidade, notificações) devem ganhar coluna no D1 com migration nova, ou ser removidos da tela se não forem viáveis agora. Nada de campo que parece salvar e não salva.

5. Revisão geral das telas principais (home, meta, builds, comunidade, quiz, loja, torneios, ranking, configurações) no desktop e no mobile: estados vazios convidativos, sem informação fictícia, sem botão que não faz nada, sem erro no console.

6. Rode node scripts/test-local.mjs e deixe a suíte verde, adicionando testes para o que você corrigir (cargo admin, login Discord, perfil). Me mostre o resultado, um resumo do que mudou por tela e a lista final do que ainda falta para divulgar para a comunidade.