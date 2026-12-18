/* Helpers compartilhados das páginas novas da comunidade.
   Seguro de carregar também nas páginas antigas (index/builds):
   só troca o href dos links [data-rei-dos-coins] e, se houver
   #authNavLink, ajusta "Entrar" para o nick de quem está logado. */
(function () {
  'use strict';

  // TODO(Campos): trocar pelo link/cupom oficial da parceria Rei dos Coins
  var REI_DOS_COINS_URL = "https://exemplo.invalid/rei-dos-coins?utm_source=society&utm_medium=site";

  function aplicarReiDosCoins() {
    document.querySelectorAll('[data-rei-dos-coins]').forEach(function (a) {
      if (REI_DOS_COINS_URL.indexOf('exemplo.invalid') !== -1) {
        // Parceria ainda sem link oficial: esconde em vez de apontar p/ domínio fictício.
        a.hidden = true;
        a.removeAttribute('href');
        return;
      }
      a.href = REI_DOS_COINS_URL;
      a.target = '_blank';
      a.rel = 'sponsored noopener';
    });
  }

  function esc(valor) {
    var div = document.createElement('div');
    div.textContent = String(valor == null ? '' : valor);
    return div.innerHTML;
  }

  function msg(el, texto, tipo) {
    if (!el) return;
    el.textContent = texto || '';
    el.className = 'social-msg' + (tipo === 'ok' ? ' is-ok' : tipo === 'erro' ? ' is-error' : '');
    el.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  }

  // fetch JSON; em erro de rede/API ausente, lança Error com mensagem amigável.
  async function api(path, opcoes) {
    var opts = opcoes || {};
    var res;
    try {
      res = await fetch(path, {
        method: opts.method || 'GET',
        credentials: 'same-origin',
        headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : {},
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
    } catch (e) {
      throw new Error('Não foi possível falar com o servidor. Confira sua conexão e tente de novo.');
    }
    var data = null;
    try { data = await res.json(); } catch (e) { /* resposta não-JSON */ }
    if (!data) {
      throw new Error('A comunidade ainda não está ligada neste endereço. Volte mais tarde ou fale com a moderação no Discord.');
    }
    if (!res.ok) {
      var err = new Error(data.error || 'Algo deu errado. Tente novamente.');
      err.status = res.status;
      err.code = data.code || '';
      throw err;
    }
    return data;
  }

  async function me() {
    try {
      var data = await api('/api/me');
      return data.user || null;
    } catch (e) {
      return null;
    }
  }

  function irSePrecisarNick(user) {
    if (user && user.needs_nick) {
      location.href = 'perfil.html?primeiro=1';
      return true;
    }
    return false;
  }

  function slugHero(nome) {
    return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function dataCurta(tsSegundos) {
    var d = new Date(Number(tsSegundos) * 1000);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function atualizarNav(user) {
    var link = document.getElementById('authNavLink');
    if (!link) return;
    if (user) {
      link.textContent = user.needs_nick ? 'Criar nick' : user.nick;
      link.href = 'perfil.html';
      link.setAttribute('data-auth', '');
    } else {
      link.textContent = 'Entrar';
      link.href = 'entrar.html';
      link.removeAttribute('data-auth');
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    aplicarReiDosCoins();
    if (document.getElementById('authNavLink')) {
      me().then(atualizarNav);
    }
  });

  window.SocietySocial = {
    REI_DOS_COINS_URL: REI_DOS_COINS_URL,
    aplicarReiDosCoins: aplicarReiDosCoins,
    esc: esc,
    msg: msg,
    api: api,
    me: me,
    irSePrecisarNick: irSePrecisarNick,
    slugHero: slugHero,
    dataCurta: dataCurta,
    atualizarNav: atualizarNav,
  };
})();
