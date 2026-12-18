# Correção da tela de Configurações — Society MLBB

## O que estava quebrado
A view `docs/views/settings.html` usa classes `settings-*`, mas nenhum CSS
carregado as definia (nem no site-antigo). Resultado: sem cards, rótulos e
valores empilhados, ícones soltos e botões "Mostrar" grandes sob os campos.

## O que este patch faz
- Adiciona `docs/css/settings.css` com o estilo da tela, usando os tokens e
  padrões do próprio site (preto/dourado, cards, campos).
- Liga o arquivo no `docs/index.html` (logo após `profile-lite.css`).
Nada de JS, backend ou estrutura da view foi alterado.

## Como aplicar
1. Extraia este ZIP na raiz de `D:\Projetos\Society`, substituindo os arquivos.
2. Rode: `npx wrangler pages dev docs`
3. Abra http://localhost:8788, entre na conta e vá em Configurações.
   Se a tela vier antiga, aperte Ctrl+F5.

Obs.: a sidebar é de hover (aparece ao encostar o mouse na borda esquerda),
como no site antigo — isso não é defeito.
