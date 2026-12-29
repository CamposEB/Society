/* Meta por rota ligada à API (Fase 2).
   Se a API falhar ou não houver indicações aprovadas, o conteúdo estático
   atual (community-static.js + data/meta.json) continua na tela. */
(function () {
  'use strict';
  var S = window.SocietySocial;
  var lista = document.getElementById('metaList');
  if (!lista) return;

  var seq = 0;
  var usuario = null;

  function el(tag, texto, cls) {
    var n = document.createElement(tag);
    if (texto != null) n.textContent = texto;
    if (cls) n.className = cls;
    return n;
  }

  function cartao(entry) {
    var card = el('article', null, 'meta-api-card');
    var cab = el('div', null, 'profile-head');
    var textos = el('div');
    textos.appendChild(el('h3', entry.hero));
    var metas = el('div', null, 'profile-meta');
    if (entry.tier) metas.appendChild(el('span', 'Tier ' + entry.tier, 'chip gold'));
    if (entry.patch) metas.appendChild(el('span', 'Patch ' + entry.patch, 'chip'));
    metas.appendChild(el('span', entry.lane, 'chip'));
    textos.appendChild(metas);
    cab.appendChild(textos);
    card.appendChild(cab);
    if (entry.note) card.appendChild(el('p', entry.note, 'social-muted'));
    var by = el('p', null, 'social-muted');
    if (entry.author) {
      var link = el('a', '@' + entry.author.nick);
      link.href = 'perfil.html?nick=' + encodeURIComponent(entry.author.nick);
      link.style.color = 'var(--accent)';
      by.appendChild(document.createTextNode('Sugerido por '));
      by.appendChild(link);
    } else {
      by.textContent = 'Indicação da equipe (seed)';
    }
    card.appendChild(by);

    var acoes = el('div', null, 'build-actions');
    var util = el('button', 'Útil (' + entry.useful_count + ')', 'btn btn-outline btn-small vote-btn');
    var disc = el('button', 'Não concordo (' + entry.disagree_count + ')', 'btn btn-outline btn-small vote-btn');
    util.type = 'button'; disc.type = 'button';
    util.setAttribute('aria-pressed', String(entry.my_vote === 'useful'));
    disc.setAttribute('aria-pressed', String(entry.my_vote === 'disagree'));
    function pintar() {
      util.textContent = 'Útil (' + entry.useful_count + ')';
      disc.textContent = 'Não concordo (' + entry.disagree_count + ')';
      util.setAttribute('aria-pressed', String(entry.my_vote === 'useful'));
      disc.setAttribute('aria-pressed', String(entry.my_vote === 'disagree'));
    }
    async function votar(voto) {
      if (!usuario) { location.href = 'entrar.html'; return; }
      try {
        var data = await S.api('/api/meta/' + encodeURIComponent(entry.id) + '/vote', {
          method: 'POST', body: { vote: voto },
        });
        entry.useful_count = data.entry.useful_count;
        entry.disagree_count = data.entry.disagree_count;
        entry.my_vote = data.entry.my_vote;
        pintar();
      } catch (err) {
        if (document.getElementById('metaApiMsg')) {
          S.msg(document.getElementById('metaApiMsg'), err.message, 'erro');
        }
      }
    }
    util.addEventListener('click', function () { votar('useful'); });
    disc.addEventListener('click', function () { votar('disagree'); });
    acoes.append(util, document.createTextNode(' '), disc);
    card.appendChild(acoes);
    return card;
  }

  async function carregar(lane) {
    var meuSeq = ++seq;
    try {
      var path = lane ? '/api/meta?lane=' + encodeURIComponent(lane) : '/api/meta';
      var data = await S.api(path);
      if (meuSeq !== seq) return;
      if (!data.entries.length) return; // mantém o estático como vitrine
      lista.replaceChildren();
      data.entries.forEach(function (entry) { lista.appendChild(cartao(entry)); });
      lista.dataset.apiMeta = '1';
    } catch (err) {
      /* API indisponível: o estático continua como estava */
    }
  }

  function laneAtual() {
    var btn = document.querySelector('[data-meta-lane][aria-pressed="true"]');
    var lane = btn ? btn.dataset.metaLane : '';
    return lane && lane !== 'all' ? lane : '';
  }

  function montarSugestao() {
    var box = el('section', null, 'meta-api-card');
    box.setAttribute('aria-label', 'Sugerir indicação para o meta');
    box.appendChild(el('h3', 'Sugerir indicação'));
    var form = el('form');
    var msg = el('p', null, 'social-msg');
    msg.id = 'metaApiMsg';
    msg.setAttribute('role', 'status');

    var heroi = el('input');
    heroi.name = 'hero'; heroi.required = true; heroi.maxLength = 60;
    heroi.setAttribute('list', 'metaHeroList');
    heroi.placeholder = 'Herói';
    var lane = el('select');
    lane.name = 'lane'; lane.required = true;
    [['', 'Rota'], ['EXP', 'EXP'], ['Jungle', 'Selva · Jungle'], ['Mid', 'Meio · Mid'], ['Gold', 'Ouro · Gold'], ['Roam', 'Roam · Suporte']].forEach(function (par) {
      var opt = el('option', par[1]);
      opt.value = par[0];
      lane.appendChild(opt);
    });
    var tier = el('select');
    tier.name = 'tier';
    [['', 'Tier (opcional)'], ['S', 'S'], ['A', 'A'], ['B', 'B'], ['C', 'C']].forEach(function (par) {
      var opt = el('option', par[1]);
      opt.value = par[0];
      tier.appendChild(opt);
    });
    var patch = el('input');
    patch.name = 'patch'; patch.maxLength = 12; patch.placeholder = 'Patch atual (ex.: S43 / 2.2.38a)';
    var nota = el('input');
    nota.name = 'note'; nota.maxLength = 240; nota.placeholder = 'Nota curta (opcional)';
    var enviar = el('button', 'Enviar sugestão', 'btn btn-gold btn-small');
    enviar.type = 'submit';

    [heroi, lane, tier, patch, nota].forEach(function (campo) {
      campo.style.marginBottom = '8px';
      campo.style.width = '100%';
      form.appendChild(campo);
    });
    form.appendChild(enviar);
    form.appendChild(msg);

    var datalist = el('datalist');
    datalist.id = 'metaHeroList';
    fetch('data/official/index.json').then(function (r) { return r.json(); }).then(function (data) {
      (data.heroes || []).forEach(function (h) {
        var opt = document.createElement('option');
        opt.value = h.name;
        datalist.appendChild(opt);
      });
    }).catch(function () { /* só ajuda de digitação */ });
    box.appendChild(datalist);

    if (!usuario) {
      var aviso = el('p', null, 'social-muted');
      aviso.appendChild(document.createTextNode('Entre para sugerir e votar. '));
      var entrar = el('a', 'Entrar');
      entrar.href = 'entrar.html';
      entrar.style.color = 'var(--accent)';
      aviso.appendChild(entrar);
      aviso.appendChild(document.createTextNode('. Projeto de fã, sem afiliação com a Moonton.'));
      box.appendChild(aviso);
      enviar.disabled = true;
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var body = {
        hero: heroi.value.trim(),
        lane: lane.value,
        tier: tier.value || null,
        patch: patch.value.trim() || null,
        note: nota.value.trim() || null,
      };
      try {
        var data = await S.api('/api/meta', { method: 'POST', body: body });
        S.msg(msg, data.entry.status === 'approved'
          ? 'Sugestão publicada no meta!'
          : 'Sugestão enviada! Ela aparece aqui depois que a moderação aprovar.', 'ok');
        heroi.value = ''; nota.value = ''; patch.value = '';
        carregar(laneAtual());
      } catch (err) {
        S.msg(msg, err.message, 'erro');
      }
    });

    box.appendChild(form);
    lista.parentNode.insertBefore(box, lista);
  }

  document.querySelectorAll('[data-meta-lane]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      setTimeout(function () { carregar(laneAtual()); }, 50);
    });
  });

  S.me().then(function (user) {
    usuario = user;
    S.atualizarNav(user);
    montarSugestao();
    carregar(laneAtual());
  });
})();
