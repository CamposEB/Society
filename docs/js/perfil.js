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

  function avatarEl(profile, sizeCls) {
    var avatar = el('div', null, 'avatar ' + (sizeCls || '') +
      (profile.cosmetics?.frame ? ' has-frame ' + (profile.cosmetics.frame.css_class || '') : ''));
    if (profile.avatar_url) {
      var img = el('img');
      img.src = profile.avatar_url;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      avatar.appendChild(img);
    } else {
      avatar.textContent = (profile.nick || '?').slice(0, 2).toUpperCase();
    }
    return avatar;
  }

  function chipsCosmeticos(profile) {
    var metas = el('div', null, 'profile-meta');
    var cos = profile.cosmetics || {};
    if (cos.title) metas.appendChild(el('span', cos.title.name, 'chip gold'));
    if (cos.badge) metas.appendChild(el('span', cos.badge.name, 'chip'));
    return metas;
  }

  function gradeStats(stats) {
    var grade = el('div', null, 'stat-grid');
    var itens = [
      [stats.builds_approved, 'builds aprovadas'],
      [stats.likes_received, 'curtidas recebidas'],
      [stats.quiz_best_score == null ? '—' : stats.quiz_best_score, 'melhor quiz (acertos)'],
      [stats.quiz_best_streak, 'melhor sequência de dias'],
      [stats.tournaments_joined, 'torneios jogados'],
      [stats.tournaments_won, 'torneios vencidos'],
    ];
    itens.forEach(function (par) {
      var box = el('div', null, 'stat-box');
      box.appendChild(el('b', String(par[0])));
      box.appendChild(el('span', par[1]));
      grade.appendChild(box);
    });
    return grade;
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

  function cabecalhoPublico(p) {
    var wrap = el('div');
    if (p.cosmetics?.banner) {
      var banner = el('div', null, 'profile-banner ' + (p.cosmetics.banner.css_class || ''));
      banner.appendChild(el('b', p.cosmetics.banner.name));
      wrap.appendChild(banner);
    }
    var cab = el('div', null, 'profile-head');
    cab.appendChild(avatarEl(p));
    var textos = el('div');
    textos.appendChild(el('h1', p.display_name));
    textos.appendChild(el('span', '@' + p.nick, 'nick'));
    var metas = el('div', null, 'profile-meta');
    if (p.rank) metas.appendChild(el('span', p.rank, 'chip gold'));
    if (p.lane) metas.appendChild(el('span', p.lane, 'chip'));
    if (p.main_hero) metas.appendChild(el('span', 'Main: ' + p.main_hero, 'chip'));
    if (p.game_id) metas.appendChild(el('span', 'ID: ' + p.game_id, 'chip'));
    if (p.role && p.role !== 'user') metas.appendChild(el('span', p.role, 'chip'));
    textos.appendChild(metas);
    textos.appendChild(chipsCosmeticos(p));
    cab.appendChild(textos);
    wrap.appendChild(cab);
    return wrap;
  }

  async function modoPublico() {
    var box = document.getElementById('publicoBox');
    var conteudo = document.getElementById('publicoConteudo');
    var msgEl = document.getElementById('publicoMsg');
    box.hidden = false;
    try {
      var data = await S.api('/api/users/' + encodeURIComponent(nickPublico));
      var p = data.profile;
      conteudo.appendChild(cabecalhoPublico(p));
      if (p.bio) conteudo.appendChild(el('p', p.bio, 'social-muted'));
      var desde = el('p', 'Membro desde ' + S.dataCurta(p.created_at) + '.', 'social-muted');
      conteudo.appendChild(desde);
      if (p.stats) conteudo.appendChild(gradeStats(p.stats));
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

  async function carregarMoedas(page, append) {
    var lista = document.getElementById('extratoLista');
    var saldoEl = document.getElementById('saldoMoedas');
    try {
      var data = await S.api('/api/coins?page=' + page);
      saldoEl.textContent = 'Saldo: ' + data.balance + ' moedas';
      if (!append) lista.replaceChildren();
      var rotulos = {
        quiz: 'Quiz do dia', build_approved: 'Build aprovada', build_likes: 'Marco de curtidas',
        meta_approved: 'Sugestão de meta aprovada', tournament: 'Prêmio de torneio',
        shop_buy: 'Compra na loja', admin_adjust: 'Ajuste da moderação', clawback: 'Estorno da moderação',
        daily: 'Bônus diário',
      };
      data.entries.forEach(function (e) {
        var row = el('div', null, 'ledger-row');
        var esq = el('div');
        esq.appendChild(el('b', rotulos[e.reason] || e.reason));
        esq.appendChild(el('small', S.dataCurta(e.created_at) + (e.note ? ' · ' + e.note : '')));
        var amt = el('span', (e.amount > 0 ? '+' : '') + e.amount, 'amt ' + (e.amount >= 0 ? 'pos' : 'neg'));
        row.append(esq, amt);
        lista.appendChild(row);
      });
      if (!data.entries.length && !append) {
        lista.appendChild(el('p', 'Nenhuma movimentação ainda. Responda o quiz e publique builds para ganhar moedas.', 'social-muted'));
      }
      document.getElementById('extratoMais').hidden = data.entries.length < data.page_size;
      document.getElementById('extratoMais').dataset.page = String(page);
    } catch (err) {
      S.msg(document.getElementById('perfilMsg'), err.message, 'erro');
    }
  }

  async function carregarInventario() {
    var box = document.getElementById('inventarioLista');
    try {
      var data = await S.api('/api/me/items');
      box.replaceChildren();
      if (!data.items.length) {
        box.appendChild(el('p', 'Você ainda não tem cosméticos. Visite a loja!', 'social-muted'));
        return;
      }
      data.items.forEach(function (item) {
        var linha = el('div', null, 'ledger-row');
        var esq = el('div');
        esq.appendChild(el('b', item.name));
        esq.appendChild(el('small', item.slot + (item.equipped ? ' · equipado' : '')));
        var btn = el('button', item.equipped ? 'Desequipar' : 'Equipar', 'btn btn-outline btn-small');
        btn.type = 'button';
        btn.addEventListener('click', async function () {
          try {
            await S.api('/api/me/items', { method: 'POST', body: { slot: item.slot, item_id: item.equipped ? null : item.id } });
            carregarInventario();
            location.reload();
          } catch (err) {
            S.msg(document.getElementById('perfilMsg'), err.message, 'erro');
          }
        });
        linha.append(esq, btn);
        box.appendChild(linha);
      });
    } catch (err) {
      box.appendChild(el('p', err.message, 'social-muted'));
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
    form.querySelectorAll('[name]').forEach(function (campo) {
      campo.value = user[campo.name] || '';
    });

    // Estatísticas e cosméticos via perfil público (se já tiver nick).
    if (!user.needs_nick) {
      try {
        var pub = await S.api('/api/users/' + encodeURIComponent(user.nick));
        var p = pub.profile;
        document.getElementById('meuNome').textContent = p.display_name;
        var avatarBox = document.getElementById('meuAvatar');
        avatarBox.replaceWith(avatarEl(p));
        avatarBox.id = 'meuAvatar';
        var meta = document.getElementById('meuMeta');
        meta.appendChild(el('span', '@' + p.nick, 'chip gold'));
        if (p.cosmetics) {
          var chips = chipsCosmeticos(p);
          while (chips.firstElementChild) meta.appendChild(chips.firstElementChild);
        }
        if (p.stats) {
          var statsBox = document.getElementById('meuStats');
          statsBox.replaceChildren(gradeStats(p.stats));
        }
        var bannerBox = document.getElementById('meuBannerBox');
        if (p.cosmetics?.banner) {
          var banner = el('div', null, 'profile-banner ' + (p.cosmetics.banner.css_class || ''));
          banner.appendChild(el('b', p.cosmetics.banner.name));
          bannerBox.replaceChildren(banner);
        }
      } catch (e) { /* sem nick ainda */ }
    } else {
      document.getElementById('meuNome').textContent = user.display_name;
    }

    var meta2 = document.getElementById('meuMeta');
    if (user.status === 'muted') meta2.appendChild(el('span', 'Silenciado no momento', 'chip red'));
    if (user.status === 'banned') meta2.appendChild(el('span', 'Suspenso', 'chip red'));
    document.getElementById('contaInfo').textContent =
      'Conta criada em ' + S.dataCurta(user.created_at) +
      (user.email ? ' · Email: ' + user.email : ' · Sem email cadastrado: não há recuperação de senha para esta conta.');

    var primeiroBox = document.getElementById('primeiroBox');
    if (user.needs_nick || params.get('primeiro') === '1') {
      primeiroBox.hidden = false;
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

    document.getElementById('extratoMais').addEventListener('click', function () {
      var proxima = Number(this.dataset.page || '1') + 1;
      carregarMoedas(proxima, true);
    });
    carregarMoedas(1, false);
    carregarInventario();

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
