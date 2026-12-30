(function () {
  'use strict';
  var S = window.SocietySocial;
  var params = new URLSearchParams(location.search);
  var PAGE_SIZE = 20;
  var estado = {
    user: null,
    page: 1,
    hero: params.get('hero') || '',
    lane: params.get('lane') || '',
    sort: params.get('sort') || 'likes',
    itens: [],
    editandoId: params.get('editar') || '',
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

  function iconeItem(nome, cls) {
    var info = itemInfo(nome);
    if (info && info.file) {
      var img = el('img', null, cls || 'item-ico');
      img.src = 'img/icons/itens/' + info.file + '.png';
      img.alt = nome;
      img.title = nome;
      img.loading = 'lazy';
      return img;
    }
    var foto = el('span', nome, (cls || 'item-ico') + ' item-ph');
    foto.title = nome;
    return foto;
  }

  function iconeHeroi(nome) {
    var img = el('img', null, 'item-ico hero');
    img.src = 'img/icons/herois/' + S.slugHero(nome) + '.png';
    img.alt = nome;
    img.title = nome;
    img.loading = 'lazy';
    img.addEventListener('error', function () {
      var foto = el('span', String(nome || '?').slice(0, 2).toUpperCase(), 'item-ico hero item-ph');
      foto.title = nome;
      img.replaceWith(foto);
    }, { once: true });
    return img;
  }

  // ---------- lista ----------
  function cartaoBuild(build) {
    var card = el('article', null, 'build-card');
    var cab = el('header');
    cab.appendChild(iconeHeroi(build.hero));
    if (build.author) {
      var avatar = window.ProfileUI?.createAvatar
        ? window.ProfileUI.createAvatar({
            nick: build.author.nick, display_name: build.author.display_name,
            avatar: build.author.avatar_url, avatar_focal_x: build.author.avatar_focal_x,
            avatar_focal_y: build.author.avatar_focal_y, avatar_zoom: build.author.avatar_zoom,
          }, 'avatar sm')
        : el('span', (build.author.nick || '?').slice(0, 1).toUpperCase(), 'avatar sm');
      if (build.author.equipped?.frame) {
        if (build.author.equipped.frame.id) avatar.dataset.frame = build.author.equipped.frame.id;
        if (build.author.equipped.frame.css_class) avatar.classList.add(build.author.equipped.frame.css_class);
        avatar.title = build.author.equipped.frame.name || 'Moldura equipada';
      }
      cab.appendChild(avatar);
    }
    var textos = el('div');
    textos.appendChild(el('h3', build.hero));
    var by = el('p', null, 'by');
    by.appendChild(document.createTextNode('por '));
    if (build.author && build.author.nick) {
      var link = el('a', '@' + build.author.nick);
      link.href = 'perfil.html?nick=' + encodeURIComponent(build.author.nick);
      by.appendChild(link);
    } else {
      by.appendChild(document.createTextNode('jogador(a)'));
    }
    by.appendChild(document.createTextNode(' · ' + S.dataCurta(build.created_at)));
    const authorBadge = window.ProfileUI?.createVerifiedRole
      ? window.ProfileUI.createVerifiedRole({ role: build.author?.role, is_streamer: build.author?.is_streamer }) : null;
    if (authorBadge) by.appendChild(authorBadge);
    if (build.author?.achievement_title) by.appendChild(el('span', ' · ' + build.author.achievement_title, 'achievement-title-label'));
    textos.appendChild(by);
    var metas = el('div', null, 'profile-meta');
    if (build.lane) metas.appendChild(el('span', build.lane, 'chip'));
    if (build.patch) metas.appendChild(el('span', 'Patch ' + build.patch, 'chip gold'));
    if (build.author?.equipped?.title) metas.appendChild(el('span', build.author.equipped.title.name, 'chip gold'));
    if (build.author?.equipped?.badge) metas.appendChild(el('span', build.author.equipped.badge.name, 'chip'));
    textos.appendChild(metas);
    cab.appendChild(textos);
    card.appendChild(cab);

    var itens = el('div', null, 'build-items');
    (build.items || []).forEach(function (nome, idx) {
      var cel = el('div', null, 'build-item');
      cel.appendChild(iconeItem(nome));
      cel.appendChild(el('span', (idx + 1) + '. ' + nome));
      itens.appendChild(cel);
    });
    card.appendChild(itens);

    var extras = [];
    if (build.emblem) extras.push('Emblema: ' + build.emblem);
    if (build.spell) extras.push('Feitiço: ' + build.spell);
    if (extras.length) card.appendChild(el('p', extras.join(' · '), 'social-muted'));
    if (build.notes) card.appendChild(el('p', build.notes, 'build-notes'));

    var acoes = el('div', null, 'build-actions');
    var like = el('button', '▲ ' + build.likes_count + ' curtidas', 'btn btn-outline btn-small like-btn');
    like.type = 'button';
    like.setAttribute('aria-pressed', String(Boolean(build.liked_by_me)));
    like.setAttribute('aria-label', 'Curtir build de ' + build.hero);
    like.addEventListener('click', async function () {
      if (!estado.user) { location.href = 'entrar.html'; return; }
      like.disabled = true;
      try {
        var data = await S.api('/api/builds/' + encodeURIComponent(build.id) + '/like', { method: 'POST', body: {} });
        build.liked_by_me = data.liked;
        build.likes_count = data.likes_count;
        like.textContent = '▲ ' + data.likes_count + ' curtidas';
        like.setAttribute('aria-pressed', String(data.liked));
      } catch (err) {
        S.msg(document.getElementById('listaMsg'), err.message, 'erro');
      } finally {
        like.disabled = false;
      }
    });
    acoes.appendChild(like);

    if (estado.user && build.author && estado.user.id === build.author.id) {
      var editar = el('a', 'Editar', 'btn btn-outline btn-small');
      editar.href = 'comunidade.html?editar=' + encodeURIComponent(build.id);
      acoes.appendChild(editar);
    }

    var denunciar = el('button', 'Denunciar', 'btn btn-outline btn-small');
    denunciar.type = 'button';
    var reportBox = el('div', null, 'report-box');
    var motivo = el('input');
    motivo.maxLength = 500;
    motivo.placeholder = 'Motivo da denúncia (mín. 3 caracteres)';
    motivo.setAttribute('aria-label', 'Motivo da denúncia');
    var enviar = el('button', 'Enviar denúncia', 'btn btn-gold btn-small');
    enviar.type = 'button';
    enviar.addEventListener('click', async function () {
      if (!estado.user) { location.href = 'entrar.html'; return; }
      try {
        await S.api('/api/reports', {
          method: 'POST',
          body: { target_type: 'build', target_id: build.id, reason: motivo.value.trim() },
        });
        reportBox.classList.remove('on');
        S.msg(document.getElementById('listaMsg'), 'Denúncia enviada. A moderação vai conferir.', 'ok');
      } catch (err) {
        S.msg(document.getElementById('listaMsg'), err.message, 'erro');
      }
    });
    reportBox.append(motivo, enviar);
    denunciar.addEventListener('click', function () { reportBox.classList.toggle('on'); });
    acoes.appendChild(denunciar);
    card.append(acoes, reportBox);
    return card;
  }

  async function carregarLista() {
    var lista = document.getElementById('buildList');
    var msgEl = document.getElementById('listaMsg');
    lista.replaceChildren(el('p', 'Carregando builds da comunidade...', 'social-muted'));
    var qs = new URLSearchParams({ page: String(estado.page), sort: estado.sort });
    if (estado.hero) qs.set('hero', estado.hero);
    if (estado.lane) qs.set('lane', estado.lane);
    try {
      var data = await S.api('/api/builds?' + qs.toString());
      lista.replaceChildren();
      if (!data.builds.length) {
        lista.appendChild(el('p', 'Nenhuma build aprovada por aqui ainda. Publique a primeira!', 'social-muted'));
      }
      data.builds.forEach(function (b) { lista.appendChild(cartaoBuild(b)); });
      var pag = document.getElementById('paginacao');
      pag.hidden = data.builds.length < PAGE_SIZE && estado.page === 1;
      document.getElementById('pagInfo').textContent = 'Página ' + estado.page;
      document.getElementById('pagAnt').disabled = estado.page <= 1;
      document.getElementById('pagProx').disabled = data.builds.length < PAGE_SIZE;
      S.msg(msgEl, '', '');
    } catch (err) {
      lista.replaceChildren();
      S.msg(msgEl, err.message, 'erro');
    }
  }

  // ---------- formulário de publicação/edição ----------
  function desenharPicker() {
    var picker = document.getElementById('itensPicker');
    var categoria = document.getElementById('itemCategoria').value;
    picker.replaceChildren();
    (window.SOCIETY_ITEMS || [])
      .filter(function (i) { return !categoria || i.category === categoria; })
      .forEach(function (item) {
        var botao = el('button', null, 'picker-item');
        botao.type = 'button';
        var selecionado = estado.itens.includes(item.name);
        botao.setAttribute('aria-pressed', String(selecionado));
        botao.appendChild(iconeItem(item.name));
        botao.appendChild(el('span', item.name));
        botao.addEventListener('click', function () {
          var idx = estado.itens.indexOf(item.name);
          if (idx >= 0) estado.itens.splice(idx, 1);
          else if (estado.itens.length >= 6) {
            S.msg(document.getElementById('buildMsg'), 'A build pode ter no máximo 6 itens.', 'erro');
            return;
          } else estado.itens.push(item.name);
          desenharPicker();
          desenharSelecionados();
        });
        picker.appendChild(botao);
      });
  }

  function desenharSelecionados() {
    var box = document.getElementById('itensSelecionados');
    box.replaceChildren();
    estado.itens.forEach(function (nome, idx) {
      var chip = el('span', null, 'chip gold');
      chip.appendChild(document.createTextNode((idx + 1) + '. ' + nome));
      var x = el('button', '×', null);
      x.type = 'button';
      x.setAttribute('aria-label', 'Remover ' + nome);
      x.addEventListener('click', function () {
        estado.itens.splice(idx, 1);
        desenharPicker();
        desenharSelecionados();
      });
      chip.appendChild(x);
      box.appendChild(chip);
    });
    document.getElementById('itensContador').textContent =
      estado.itens.length + ' de 3–6 selecionados';
  }

  async function prepararEdicao(id) {
    var form = document.getElementById('buildForm');
    try {
      var data = await S.api('/api/builds/' + encodeURIComponent(id));
      var b = data.build;
      estado.editandoId = b.id;
      estado.itens = (b.items || []).slice();
      form.elements.hero.value = b.hero || '';
      form.elements.lane.value = b.lane || '';
      form.elements.emblem.value = b.emblem || '';
      form.elements.spell.value = b.spell || '';
      form.elements.patch.value = b.patch || '';
      form.elements.notes.value = b.notes || '';
      document.getElementById('formTitulo').textContent = 'Editar build';
      document.getElementById('buildSubmit').textContent = 'Salvar alterações';
      document.getElementById('buildCancelar').hidden = false;
      desenharPicker();
      desenharSelecionados();
      document.getElementById('publicarBox').scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      S.msg(document.getElementById('listaMsg'), err.message, 'erro');
    }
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
    } catch (e) { /* lista é só ajuda */ }
  }

  function initForm(user) {
    var form = document.getElementById('buildForm');
    var precisaEntrar = document.getElementById('precisaEntrar');
    var precisaNick = document.getElementById('precisaNick');
    if (!user) {
      precisaEntrar.hidden = false;
      return;
    }
    if (user.needs_nick) {
      precisaNick.hidden = false;
      return;
    }
    form.hidden = false;
    if (user.status === 'muted') {
      document.getElementById('formAviso').textContent =
        'Sua conta está silenciada no momento: você pode ver e curtir, mas não publicar builds.';
      form.querySelector('button[type="submit"]').disabled = true;
    }
    desenharPicker();
    desenharSelecionados();
    document.getElementById('itemCategoria').addEventListener('change', desenharPicker);

    if (estado.editandoId) prepararEdicao(estado.editandoId);
    document.getElementById('buildCancelar').addEventListener('click', function (e) {
      e.preventDefault();
      history.replaceState(null, '', 'comunidade.html');
      location.reload();
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var body = {
        hero: String(fd.get('hero') || '').trim(),
        lane: String(fd.get('lane') || '').trim() || null,
        items: estado.itens.slice(),
        emblem: String(fd.get('emblem') || '').trim(),
        spell: String(fd.get('spell') || '').trim(),
        patch: String(fd.get('patch') || '').trim(),
        notes: String(fd.get('notes') || '').trim(),
      };
      var msgEl2 = document.getElementById('buildMsg');
      try {
        if (estado.editandoId) {
          var editado = await S.api('/api/builds/' + encodeURIComponent(estado.editandoId), { method: 'PATCH', body: body });
          S.msg(msgEl2, editado.build.status === 'pending'
            ? 'Build atualizada e enviada de volta para a moderação.'
            : 'Build atualizada!', 'ok');
          history.replaceState(null, '', 'comunidade.html');
          estado.editandoId = '';
        } else {
          var criado = await S.api('/api/builds', { method: 'POST', body: body });
          S.msg(msgEl2, criado.build.status === 'pending'
            ? 'Build recebida! Ela entra na fila de moderação e aparece aqui depois de aprovada.'
            : 'Build publicada na comunidade!', 'ok');
          form.reset();
          estado.itens = [];
          desenharPicker();
          desenharSelecionados();
        }
        carregarLista();
      } catch (err) {
        S.msg(msgEl2, err.message, 'erro');
      }
    });
  }

  document.getElementById('filtrosForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var fd = new FormData(e.target);
    estado.hero = String(fd.get('hero') || '').trim();
    estado.lane = String(fd.get('lane') || '').trim();
    estado.sort = String(fd.get('sort') || 'likes');
    estado.page = 1;
    carregarLista();
  });
  document.getElementById('pagAnt').addEventListener('click', function () {
    if (estado.page > 1) { estado.page -= 1; carregarLista(); }
  });
  document.getElementById('pagProx').addEventListener('click', function () {
    estado.page += 1;
    carregarLista();
  });

  carregarHerois();
  S.me().then(function (user) {
    estado.user = user;
    S.atualizarNav(user);
    initForm(user);
    carregarLista();
  });
})();
