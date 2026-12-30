(function () {
  'use strict';
  var S = window.SocietySocial;
  var form = document.getElementById('forgotForm');
  if (!form) return;
  var msgEl = document.getElementById('forgotMsg');
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var email = String(new FormData(form).get('email') || '').trim();
    S.msg(msgEl, 'Enviando...', '');
    try {
      var data = await S.api('/api/auth/forgot-password', { method: 'POST', body: { email: email } });
      // A página sempre mostra a mesma mensagem genérica do servidor,
      // exista ou não uma conta com esse email.
      S.msg(msgEl, data.message || 'Se houver uma conta com esse email, enviaremos um link de recuperação.', 'ok');
      form.reset();
    } catch (err) {
      S.msg(msgEl, err.message, 'erro');
    }
  });
})();
