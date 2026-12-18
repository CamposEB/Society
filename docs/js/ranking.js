(function () {
  'use strict';
  var S = window.SocietySocial;
  var lista = document.getElementById('rankLista');
  var msgEl = document.getElementById('rankMsg');
  var tipoAtual = 'builds';

  function el(tag, texto, cls) {
    var n = document.createElement(tag);
    if (texto != null) n.textContent = texto;
    if (cls) n.className = cls;
    return n;
  }

  function linha(pos, principal, detalhe, valor) {
    var row = el('div', null, 'rank-row');
    row.appendChild(el('span', String(pos) + 'º', 'rank-pos'));
    var meio = el('div', null, 'grow');
    meio.appendChild(el('b', principal));
    if (detalhe) meio.appendChild(el('small', detalhe));
    row.appendChild(meio);
    row.appendChild(el('span', valor, 'rank-val'));
    return row;
  }

  async function carregar() {
    lista.replaceChildren(el('p', 'Carregando ranking...', 'social-muted'));
    document.getElementById('periodoBox').hidden = tipoAtual !== 'quiz';
    var path = '/api/ranking?type=' + tipoAtual;
    if (tipoAtual === 'quiz') {
      path += '&period=' + document.getElementById('quizPeriodo').value;
    }
    try {
      var data = await S.api(path);
      lista.replaceChildren();
      if (!data.ranking.length) {
        lista.appendChild(el('p', 'Ainda não há ninguém por aqui. Participe para aparecer no ranking!', 'social-muted'));
        return;
      }
      data.ranking.forEach(function (item, idx) {
        if (tipoAtual === 'builds') {
          var detalhe = item.hero + (item.lane ? ' · ' + item.lane : '') + ' · por @' + item.author.nick;
          lista.appendChild(linha(idx + 1, item.hero, detalhe, '▲ ' + item.likes_count));
        } else if (tipoAtual === 'quiz') {
          lista.appendChild(linha(idx + 1, item.display_name || item.nick, '@' + item.nick + ' · ' + item.days + (item.days === 1 ? ' dia' : ' dias'), item.total + ' acertos'));
        } else {
          lista.appendChild(linha(idx + 1, item.display_name || item.nick, '@' + item.nick, item.titles + (item.titles === 1 ? ' título' : ' títulos')));
        }
      });
    } catch (err) {
      lista.replaceChildren();
      S.msg(msgEl, err.message, 'erro');
    }
  }

  document.querySelectorAll('[data-rank-type]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      tipoAtual = btn.dataset.rankType;
      document.querySelectorAll('[data-rank-type]').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      carregar();
    });
  });
  document.getElementById('quizPeriodo').addEventListener('change', carregar);

  carregar();
})();
