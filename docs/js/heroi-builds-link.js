/* Na página do herói: link para as builds da comunidade daquele herói. */
(function () {
  'use strict';
  var box = document.getElementById('heroPage');
  if (!box) return;

  function slugAtual() {
    return String(location.hash || '').replace(/^#\/?/, '').split('/').pop().toLowerCase();
  }

  function nomeDoSlug(slug) {
    var lista = window.HERO_CATALOG || [];
    var achou = lista.find(function (h) {
      return String(h.slug || '').toLowerCase() === slug;
    });
    return achou ? achou.name : null;
  }

  function renderizar() {
    var antigo = document.getElementById('heroBuildsLink');
    if (antigo) antigo.remove();
    var slug = slugAtual();
    if (!slug) return;
    var nome = nomeDoSlug(slug);
    if (!nome) return;
    var wrap = document.createElement('p');
    wrap.id = 'heroBuildsLink';
    wrap.className = 'social-muted';
    var link = document.createElement('a');
    link.href = 'comunidade.html?hero=' + encodeURIComponent(nome);
    link.textContent = 'Ver builds da comunidade de ' + nome + ' →';
    link.style.color = 'var(--accent)';
    link.style.fontWeight = '700';
    wrap.appendChild(link);
    box.appendChild(wrap);
  }

  window.addEventListener('hashchange', renderizar);
  var tentativas = 0;
  var timer = setInterval(function () {
    tentativas += 1;
    renderizar();
    if (document.getElementById('heroBuildsLink') || tentativas > 60) clearInterval(timer);
  }, 150);
})();
