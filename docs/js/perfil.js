(function () {
  'use strict';
  var S = window.SocietySocial;
  var params = new URLSearchParams(location.search);
  var nickPublico = params.get('nick');
  var STATUS_LABEL = {
    pending: ['Pendente', 'gold'],
    approved: ['Publicada', 'green'],
    rejected: ['Rejeitada', 'red'],
    hidden: ['Oculta', 'red'],
  };

  function el(tag, texto, cls) {
    var n = document.createElement(tag);
    if (texto != null) n.textContent = texto;
    if (cls) n.className = cls;
    return n;
  }

  function itemInfo(nome) {
    var lista = window.SOCIETY_ITEMS || [];
    var alvo = String(nome || '').toLowerCase();
    return lista.find(function (i) {
      return i.name.toLowerCase() === alvo ||
        (i.aliases || []).some(function (a) { return a.toLowerCase() === alvo; });
    }) || null;
  }

  function miniBuild(build, mostrarAcoes) {
    var box = el('article', null, 'mini-build');
    var titulo = el('h3', build.hero + (build.lane ? ' · ' + build.lane : ''));
    box.appendChild(titulo);
    var meta = el('p', null);
    var chipStatus = STATUS_LABEL[build.status] || [build.status, ''];
    meta.appendChild(el('span', chipStatus[0], 'chip ' + chipStatus[1]));
    meta.appendChild(document.createTextNode(' ▲ ' + build.likes_count + ' curtidas · ' + S.dataCurta(build.created_at) + (build.patch ? ' · Patch ' + build.patch : '')));
    box.appendChild(meta);

    var itens = el('div', null, 'items-line');
    (build.items || []).forEach(function (nome) {
      var info = itemInfo(nome);
      if (info && info.file) {
        var img = el('img', null, 'item-ico');
        img.src = 'img/icons/itens/' + info.file + '.png';
        img.alt = nome;
        img.title = nome;
        img.loading = 'lazy';
        itens.appendChild(img);
      } else {
        itens.appendChild(el('span', nome, 'item-ico item-ph'));
      }
    });
    box.appendChild(itens);
    if (build.notes) box.appendChild(el('p', build.notes));

    if (mostrarAcoes) {
      var acoes = el('div', null, 'row');
      var ver = el('a', 'Ver na comunidade', 'btn btn-outline btn-small');
      ver.href = 'comunidade.html?hero=' + encodeURIComponent(build.hero);
      var editar = el('a', 'Editar', 'btn btn-outline btn-small');
      editar.href = 'comunidade.html?editar=' + encodeURIComponent(build.id);
      var excluir = el('button', 'Excluir', 'btn btn-outline btn-small');
      excluir.type = 'button';
      excluir.addEventListener('click', async function () {
        if (!confirm('Excluir esta build? Não dá para desfazer.')) return;
        try {
          await S.api('/api/builds/' + encodeURIComponent(build.id), { method: 'DELETE' });
          box.remove();
        } catch (err) {
          document.getElementById('buildsMsg').textContent = err.message;
        }
      });
      acoes.append(ver, document.createTextNode(' '), editar, document.createTextNode(' '), excluir);
      box.appendChild(acoes);
    }
    return box;
  }

  async function carregarHerois() {
    try {
      var res = await fetch('data/official/index.json');
      var data = await res.json();
      var list = document.getElementById('heroList');
      (data.heroes || []).forEach(function (h) {
        var opt = document.createElement('option');
        opt.value = h.name;
        list.appendChild(opt);
      });
    } catch (e) { /* lista é só ajuda de digitação */ }
  }

  async function modoPublico() {
    var box = document.getElementById('publicoBox');
    var conteudo = document.getElementById('publicoConteudo');
    var msgEl = document.getElementById('publicoMsg');
    box.hidden = false;
    try {
      var data = await S.api('/api/users/' + encodeURIComponent(nickPublico));
      var p = data.profile;
      var cab = el('div', null, 'profile-head');
      var avatar = el('div', null, 'avatar');
      if (p.avatar_url) {
        var img = el('img');
        img.src = p.avatar_url;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        avatar.appendChild(img);
      } else {
        avatar.textContent = (p.nick || '?').slice(0, 2).toUpperCase();
      }
      var textos = el('div');
      var h = el('h1', p.display_name);
      textos.appendChild(h);
      textos.appendChild(el('span', '@' + p.nick, 'nick'));
      var metas = el('div', null, 'profile-meta');
      if (p.rank) metas.appendChild(el('span', p.rank, 'chip gold'));
      if (p.lane) metas.appendChild(el('span', p.lane, 'chip'));
      if (p.main_hero) metas.appendChild(el('span', 'Main: ' + p.main_hero, 'chip'));
      if (p.game_id) metas.appendChild(el('span', 'ID: ' + p.game_id, 'chip'));
      textos.appendChild(metas);
      cab.append(avatar, textos);
      conteudo.appendChild(cab);
      if (p.bio) {
        var bio = el('p', p.bio, 'social-muted');
        conteudo.appendChild(bio);
      }
      var titulo = el('h2', 'Builds aprovadas de @' + p.nick);
      titulo.style.marginTop = '18px';
      conteudo.appendChild(titulo);
      if (!data.builds.length) {
        conteudo.appendChild(el('p', 'Nenhuma build aprovada ainda.', 'social-muted'));
      }
      data.builds.forEach(function (b) { conteudo.appendChild(miniBuild(b, false)); });
    } catch (err) {
      S.msg(msgEl, err.message, 'erro');
    }
  }

  async function modoMeuPerfil() {
    var seuBox = document.getElementById('meuBox');
    var guestBox = document.getElementById('guestBox');
    var user = await S.me();
    if (!user) {
      guestBox.hidden = false;
      return;
    }
    S.atualizarNav(user);
    seuBox.hidden = false;

    var form = document.getElementById('perfilForm');
    var fd = {};
    form.querySelectorAll('[name]').forEach(function (campo) {
      campo.value = user[campo.name] || '';
      fd[campo.name] = campo;
    });

    var avatar = document.getElementById('meuAvatar');
    if (user.avatar_url) {
      var img = el('img');
      img.src = user.avatar_url;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      avatar.appendChild(img);
    } else {
      avatar.textContent = (user.nick || '?').slice(0, 2).toUpperCase();
    }
    document.getElementById('meuNome').textContent = user.display_name;
    var meta = document.getElementById('meuMeta');
    if (!user.needs_nick) meta.appendChild(el('span', '@' + user.nick, 'chip gold'));
    if (user.rank) meta.appendChild(el('span', user.rank, 'chip'));
    if (user.status === 'muted') meta.appendChild(el('span', 'Silenciado no momento', 'chip red'));
    if (user.status === 'banned') meta.appendChild(el('span', 'Suspenso', 'chip red'));
    document.getElementById('contaInfo').textContent =
      'Conta criada em ' + S.dataCurta(user.created_at) +
      (user.email ? ' · Email: ' + user.email : ' · Sem email cadastrado: não há recuperação de senha para esta conta.');

    var primeiroBox = document.getElementById('primeiroBox');
    if (user.needs_nick || params.get('primeiro') === '1') {
      primeiroBox.hidden = false;
      if (user.needs_nick) form.querySelector('button[type="submit"]').textContent = 'Salvar perfil';
    }

    document.getElementById('nickForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var nick = String(new FormData(e.target).get('nick') || '').trim();
      var msgEl = document.getElementById('nickMsg');
      try {
        var data = await S.api('/api/me/profile', { method: 'POST', body: { nick: nick } });
        S.atualizarNav(data.user);
        primeiroBox.hidden = true;
        S.msg(msgEl, 'Nick salvo! Agora você já pode publicar builds.', 'ok');
        location.reload();
      } catch (err) {
        S.msg(msgEl, err.message, 'erro');
      }
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var dados = new FormData(form);
      var body = {};
      ['display_name', 'rank', 'lane', 'main_hero', 'game_id', 'bio', 'avatar_url'].forEach(function (nome) {
        body[nome] = String(dados.get(nome) || '').trim();
      });
      var msgEl = document.getElementById('perfilMsg');
      try {
        var data = await S.api('/api/me/profile', { method: 'POST', body: body });
        S.msg(msgEl, 'Perfil salvo.', 'ok');
        S.atualizarNav(data.user);
      } catch (err) {
        S.msg(msgEl, err.message, 'erro');
      }
    });

    document.getElementById('logoutBtn').addEventListener('click', async function () {
      try { await S.api('/api/auth/logout', { method: 'POST', body: {} }); } catch (e) { /* segue */ }
      location.href = 'index.html';
    });

    try {
      var minhas = await S.api('/api/me/builds');
      var lista = document.getElementById('minhasBuilds');
      if (!minhas.builds.length) {
        lista.appendChild(el('p', 'Você ainda não enviou nenhuma build. Que tal publicar a primeira?', 'social-muted'));
      }
      minhas.builds.forEach(function (b) { lista.appendChild(miniBuild(b, true)); });
    } catch (err) {
      S.msg(document.getElementById('buildsMsg'), err.message, 'erro');
    }
  }

  carregarHerois();
  if (nickPublico) modoPublico();
  else modoMeuPerfil();
})();
