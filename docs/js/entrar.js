(function () {
  'use strict';
  var S = window.SocietySocial;
  var msgEl = document.getElementById('entrarMsg');
  var loginForm = document.getElementById('loginForm');
  var registerForm = document.getElementById('registerForm');
  var tabEntrar = document.getElementById('tabEntrar');
  var tabCriar = document.getElementById('tabCriar');
  var linkBox = document.getElementById('linkBox');
  var params = new URLSearchParams(location.search);

    var ERROS = {
    'oauth-nao-configurado': 'O login com Google/Discord ainda não foi configurado neste servidor. Use email/nick e senha, ou avise a moderação no Discord.',
    'oauth-invalido': 'A tentativa de login social expirou ou foi cancelada. Tente de novo.',
    'oauth-falhou': 'Não foi possível concluir o login social. Tente de novo ou entre com email/nick e senha.',
    'oauth-cancelado': 'Login com Discord cancelado. Você pode tentar de novo quando quiser.',
    'oauth-invalid-client': 'O Discord recusou a autenticação deste site (credenciais do app). Avise a moderação; nenhum dado foi alterado.',
    'oauth-invalid-grant': 'O código do Discord expirou ou já foi usado. Tente entrar de novo.',
    'oauth-redirect-mismatch': 'A configuração de retorno do Discord não confere neste ambiente. Avise a moderação.',
    'conta-suspensa': 'Esta conta está suspensa. Se achar que é um erro, fale com a moderação no Discord.',
    'conta-existente': 'Este email já está vinculado a outro login social. Entre com aquele provedor ou com email e senha.',
  };
  if (params.has('erro')) {
    S.msg(msgEl, ERROS[params.get('erro')] || 'Algo não saiu como esperado. Tente de novo.', 'erro');
  }
  if (params.get('vincular') === '1') {
    linkBox.hidden = false;
    S.msg(msgEl, 'Confirme a senha da sua conta existente para vincular o login social.', '');
  }

  function mostrarAba(criar) {
    loginForm.hidden = criar;
    registerForm.hidden = !criar;
    tabEntrar.classList.toggle('is-active', !criar);
    tabCriar.classList.toggle('is-active', criar);
    tabEntrar.setAttribute('aria-selected', String(!criar));
    tabCriar.setAttribute('aria-selected', String(criar));
  }
  tabEntrar.addEventListener('click', function () { mostrarAba(false); });
  tabCriar.addEventListener('click', function () { mostrarAba(true); });

  function depoisDeEntrar(user) {
    S.atualizarNav(user);
    if (S.irSePrecisarNick(user)) return;
    location.href = 'comunidade.html';
  }

  function enviar(form, path, montar) {
    return async function (e) {
      e.preventDefault();
      S.msg(msgEl, 'Processando...', '');
      try {
        var data = await S.api(path, { method: 'POST', body: montar(new FormData(form)) });
        depoisDeEntrar(data.user);
      } catch (err) {
        S.msg(msgEl, err.message, 'erro');
      }
    };
  }

  loginForm.addEventListener('submit', enviar(loginForm, '/api/auth/login', function (fd) {
    return { identifier: String(fd.get('identifier') || '').trim(), password: String(fd.get('password') || '') };
  }));

  registerForm.addEventListener('submit', enviar(registerForm, '/api/auth/register', function (fd) {
    var body = { password: String(fd.get('password') || '') };
    var nick = String(fd.get('nick') || '').trim();
    var email = String(fd.get('email') || '').trim();
    if (nick) body.nick = nick;
    if (email) body.email = email;
    return body;
  }));

  document.getElementById('linkForm').addEventListener('submit', enviar(document.getElementById('linkForm'), '/api/auth/link-oauth', function (fd) {
    return {
      identifier: String(fd.get('identifier') || '').trim(),
      password: String(fd.get('password') || ''),
    };
  }));
})();
