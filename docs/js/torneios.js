(function () {
  'use strict';
  var S = window.SocietySocial;
  var params = new URLSearchParams(location.search);
  var torneioId = params.get('id');
  var usuario = null;

  function el(tag, texto, cls) {
    var n = document.createElement(tag);
    if (texto != null) n.textContent = texto;
    if (cls) n.className = cls;
    return n;
  }

  var STATUS = {
    draft: 'Rascunho', open: 'Inscrições abertas', ongoing: 'Em andamento',
    finished: 'Encerrado', cancelled: 'Cancelado',
  };

  function cartao(t) {
    var card = el('article', null, 'shop-item');
    var cab = el('div');
    cab.appendChild(el('h3', t.title));
    var metas = el('div', null, 'profile-meta');
    metas.appendChild(el('span', STATUS[t.status] || t.status, 'chip ' + (t.status === 'open' ? 'green' : t.status === 'finished' ? 'gold' : '')));
    metas.appendChild(el('span', t.entries_count + '/' + t.max_entries + ' inscritos', 'chip'));
    if (t.prize_coins > 0) metas.appendChild(el('span', 'Prêmio: ' + t.prize_coins + ' moedas', 'chip gold'));
    cab.appendChild(metas);
    card.appendChild(cab);
    if (t.description) card.appendChild(el('p', t.description));
    if (t.champion) {
      var champ = el('p', null);
      champ.appendChild(document.createTextNode('🏆 Campeão: '));
      var link = el('a', '@' + t.champion.nick);
      link.href = 'perfil.html?nick=' + encodeURIComponent(t.champion.nick);
      link.style.color = 'var(--accent)';
      champ.appendChild(link);
      card.appendChild(champ);
    }
    var ver = el('a', 'Ver chave e inscrições', 'btn btn-outline btn-small');
    ver.href = 'torneios.html?id=' + encodeURIComponent(t.id);
    card.appendChild(ver);
    return card;
  }

  async function carregarLista() {
    var box = document.getElementById('listaTorneios');
    box.replaceChildren(el('p', 'Carregando torneios...', 'social-muted'));
    try {
      var data = await S.api('/api/tournaments');
      box.replaceChildren();
      if (!data.tournaments.length) {
        box.appendChild(el('p', 'Nenhum torneio por enquanto. Quando a moderação publicar o próximo, ele aparece aqui.', 'social-muted'));
      }
      data.tournaments.forEach(function (t) { box.appendChild(cartao(t)); });
    } catch (err) {
      box.replaceChildren();
      S.msg(document.getElementById('listaMsg'), err.message, 'erro');
    }
  }

  function nomeJogador(p) { return p ? (p.display_name || p.nick || 'Jogador') : '—'; }

  function acaoPartida(match, tournament) {
    var box = el('div', null, 'build-actions');
    if (!usuario || tournament.status !== 'ongoing') return box;
    var souP1 = usuario.id === match.player1?.id;
    var souP2 = usuario.id === match.player2?.id;
    var souMod = ['mod', 'admin', 'dev'].includes(usuario.role);

    if (match.status === 'pending' && (souP1 || souP2)) {
      var input = el('input');
      input.maxLength = 20;
      input.placeholder = 'Placar, ex.: 2x1';
      input.setAttribute('aria-label', 'Placar da partida');
      var lancar = el('button', 'Lançar placar', 'btn btn-gold btn-small');
      lancar.type = 'button';
      lancar.addEventListener('click', async function () {
        try {
          await S.api('/api/tournaments/' + tournament.id + '/match', {
            method: 'POST',
            body: { match_id: match.id, action: 'report', score: input.value.trim() },
          });
          carregarDetalhe();
        } catch (err) {
          S.msg(document.getElementById('detalheMsg'), err.message, 'erro');
        }
      });
      box.append(input, document.createTextNode(' '), lancar);
    } else if (match.status === 'reported' && ((souP1 || souP2) && usuario.id !== match.reported_by || souMod) && usuario.id !== match.reported_by || (souMod && match.status === 'reported')) {
      var confirmar = el('button', 'Confirmar placar do adversário', 'btn btn-gold btn-small');
      confirmar.type = 'button';
      confirmar.addEventListener('click', async function () {
        try {
          await S.api('/api/tournaments/' + tournament.id + '/match', {
            method: 'POST',
            body: { match_id: match.id, action: 'confirm' },
          });
          carregarDetalhe();
        } catch (err) {
          S.msg(document.getElementById('detalheMsg'), err.message, 'erro');
        }
      });
      box.appendChild(confirmar);
    }
    return box;
  }

  async function carregarDetalhe() {
    var box = document.getElementById('detalheBox');
    var conteudo = document.getElementById('detalheConteudo');
    box.hidden = false;
    document.getElementById('listaBox').hidden = true;
    document.getElementById('listaTorneios').hidden = true;
    document.getElementById('criarBox').hidden = true;
    try {
      var data = await S.api('/api/tournaments/' + encodeURIComponent(torneioId));
      var t = data.tournament;
      conteudo.replaceChildren();
      var titulo = el('h1', t.title);
      conteudo.appendChild(titulo);
      var metas = el('div', null, 'profile-meta');
      metas.appendChild(el('span', STATUS[t.status] || t.status, 'chip gold'));
      metas.appendChild(el('span', t.entries_count + '/' + t.max_entries + ' inscritos', 'chip'));
      if (t.prize_coins > 0) metas.appendChild(el('span', 'Prêmio ao campeão: ' + t.prize_coins + ' moedas', 'chip gold'));
      if (t.registration_deadline) metas.appendChild(el('span', 'Inscrições até ' + S.dataCurta(t.registration_deadline), 'chip'));
      if (t.starts_at) metas.appendChild(el('span', 'Início: ' + S.dataCurta(t.starts_at), 'chip'));
      conteudo.appendChild(metas);
      if (t.description) conteudo.appendChild(el('p', t.description, 'social-muted'));
      if (t.champion) {
        var champ = el('p', null);
        champ.appendChild(el('b', '🏆 Campeão: '));
        var cl = el('a', '@' + t.champion.nick);
        cl.href = 'perfil.html?nick=' + encodeURIComponent(t.champion.nick || '');
        champ.appendChild(cl);
        conteudo.appendChild(champ);
      }

      var souMod = usuario && ['mod', 'admin', 'dev'].includes(usuario.role);
      var jaInscrito = usuario && data.entries.some(function (e) { return e.user_id === usuario.id && e.status !== 'withdrawn'; });

      if (t.status === 'open') {
        var acoes = el('div', null, 'build-actions');
        if (!usuario) {
          var entrar = el('a', 'Entrar para se inscrever', 'btn btn-gold btn-small');
          entrar.href = 'entrar.html';
          acoes.appendChild(entrar);
        } else if (jaInscrito) {
          var sair = el('button', 'Sair do torneio', 'btn btn-outline btn-small');
          sair.type = 'button';
          sair.addEventListener('click', async function () {
            try {
              await S.api('/api/tournaments/' + t.id + '/join', { method: 'POST', body: { action: 'leave' } });
              carregarDetalhe();
            } catch (err) { S.msg(document.getElementById('detalheMsg'), err.message, 'erro'); }
          });
          acoes.appendChild(sair);
        } else {
          var entrarT = el('button', 'Inscrever-se', 'btn btn-gold btn-small');
          entrarT.type = 'button';
          entrarT.addEventListener('click', async function () {
            try {
              await S.api('/api/tournaments/' + t.id + '/join', { method: 'POST', body: { action: 'join' } });
              carregarDetalhe();
            } catch (err) { S.msg(document.getElementById('detalheMsg'), err.message, 'erro'); }
          });
          acoes.appendChild(entrarT);
        }
        conteudo.appendChild(acoes);
      }

      if (souMod) {
        var modBox = el('div', null, 'build-actions');
        function botaoMod(label, action) {
          var b = el('button', label, 'btn btn-outline btn-small');
          b.type = 'button';
          b.addEventListener('click', async function () {
            try {
              await S.api('/api/tournaments/' + t.id, { method: 'PATCH', body: { action: action } });
              carregarDetalhe();
            } catch (err) { S.msg(document.getElementById('detalheMsg'), err.message, 'erro'); }
          });
          return b;
        }
        if (t.status === 'draft') modBox.appendChild(botaoMod('Abrir inscrições', 'open'));
        if (t.status === 'open') modBox.appendChild(botaoMod('Fechar e gerar chave', 'generate'));
        if (!['finished', 'cancelled'].includes(t.status)) modBox.appendChild(botaoMod('Cancelar torneio', 'cancel'));
        if (modBox.childElementCount) conteudo.appendChild(modBox);
      }

      var titInsc = el('h2', 'Inscritos');
      titInsc.style.marginTop = '20px';
      conteudo.appendChild(titInsc);
      if (!data.entries.length) conteudo.appendChild(el('p', 'Ninguém inscrito ainda.', 'social-muted'));
      data.entries.forEach(function (e) {
        var linha = el('p', null, 'social-muted');
        var rotulo = (e.seed ? '#' + e.seed + ' ' : '') + '@' + e.nick;
        linha.appendChild(el('b', rotulo));
        linha.appendChild(document.createTextNode(' · ' + (e.status === 'registered' ? 'inscrito' : e.status === 'eliminated' ? 'eliminado' : e.status === 'champion' ? '🏆 campeão' : 'saiu')));
        conteudo.appendChild(linha);
      });

      if (data.matches.length) {
        var titChave = el('h2', 'Chave');
        titChave.style.marginTop = '20px';
        conteudo.appendChild(titChave);
        var rodadaAtual = null;
        data.matches.forEach(function (m) {
          if (m.round !== rodadaAtual) {
            rodadaAtual = m.round;
            var nomeRodada = m.round === 1 ? 'Rodada 1'
              : data.matches.reduce(function (mx, x) { return Math.max(mx, x.round); }, 1) === m.round ? 'Final'
              : 'Rodada ' + m.round;
            conteudo.appendChild(el('h3', nomeRodada));
          }
          var card = el('div', null, 'bracket-match');
          function linhaJogador(p, isWinner) {
            var div = el('div', null, 'p' + (isWinner ? ' win' : p && m.winner_id && !isWinner ? ' lose' : ''));
            div.appendChild(el('span', nomeJogador(p) + (p ? ' (@' + p.nick + ')' : '')));
            return div;
          }
          card.appendChild(linhaJogador(m.player1, m.winner_id && m.winner_id === m.player1?.id));
          card.appendChild(linhaJogador(m.player2, m.winner_id && m.winner_id === m.player2?.id));
          var info = el('small', m.status === 'bye' ? 'Bye — avança automaticamente'
            : m.score ? 'Placar: ' + m.score + (m.status === 'reported' ? ' (aguardando confirmação)' : '')
            : 'Aguardando partida');
          card.appendChild(info);
          card.appendChild(acaoPartida(m, t));
          conteudo.appendChild(card);
        });
      }
    } catch (err) {
      conteudo.replaceChildren(el('p', 'Não foi possível carregar este torneio.', 'social-muted'));
      S.msg(document.getElementById('detalheMsg'), err.message, 'erro');
    }
  }

  document.getElementById('criarForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var fd = new FormData(e.target);
    var body = {
      title: String(fd.get('title') || '').trim(),
      description: String(fd.get('description') || '').trim(),
      max_entries: Number(fd.get('max_entries')),
      prize_coins: Number(fd.get('prize_coins')),
    };
    var starts = String(fd.get('starts_at') || '');
    if (starts) body.starts_at = Math.floor(new Date(starts).getTime() / 1000);
    try {
      var data = await S.api('/api/tournaments', { method: 'POST', body: body });
      location.href = 'torneios.html?id=' + encodeURIComponent(data.tournament.id);
    } catch (err) {
      S.msg(document.getElementById('criarMsg'), err.message, 'erro');
    }
  });

  S.me().then(function (user) {
    usuario = user;
    S.atualizarNav(user);
    if (user && ['mod', 'admin', 'dev'].includes(user.role) && !torneioId) {
      document.getElementById('criarBox').hidden = false;
    }
    if (torneioId) carregarDetalhe();
    else carregarLista();
  });
})();
