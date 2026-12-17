(function () {
  'use strict';
  var S = window.SocietySocial;
  var form = document.getElementById('resetForm');
  var msgEl = document.getElementById('resetMsg');
  var links = document.getElementById('resetLinks');
  var token = new URLSearchParams(location.search).get('token') || '';

  if (!token) {
    document.getElementById('semToken').hidden = false;
    form.querySelectorAll('input, button').forEach(function (el) { el.disabled = true; });
    return;
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var fd = new FormData(form);
    var nova = String(fd.get('new_password') || '');
    var confirma = String(fd.get('confirm') || '');
    if (nova !== confirma) {
      S.msg(msgEl, 'As senhas não conferem. Confira e tente de novo.', 'erro');
      return;
    }
    S.msg(msgEl, 'Salvando...', '');
    try {
      var data = await S.api('/api/auth/reset-password', {
        method: 'POST',
        body: { token: token, new_password: nova },
      });
      S.msg(msgEl, (data.message || 'Senha alterada com sucesso.') + ' Você será levado(a) para a tela de entrar...', 'ok');
      links.hidden = false;
      form.querySelectorAll('input, button').forEach(function (el) { el.disabled = true; });
      setTimeout(function () { location.href = 'entrar.html'; }, 1400);
    } catch (err) {
      links.hidden = false;
      S.msg(msgEl, err.message, 'erro');
    }
  });
})();
