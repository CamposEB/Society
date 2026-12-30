(function () {
  'use strict';
  var S = window.SocietySocial;
  var grid = document.getElementById('shopGrid');
  var msgEl = document.getElementById('lojaMsg');
  var saldoEl = document.getElementById('saldoLoja');
  var usuario = null;
  var GAME_SHOP_IMAGES = { 'membro-estrela': 'starlight', 'passe-semanal': 'weekly-pass', 'passe-mensal': 'monthly-pass', 'skin-epica': 'skin', 'diamantes-86': 'diamonds' };

  function el(tag, texto, cls) {
    var n = document.createElement(tag);
    if (texto != null) n.textContent = texto;
    if (cls) n.className = cls;
    return n;
  }

  function preview(item) {
    var box = el('div', null, 'shop-preview');
    var rotulos = { frame: 'Moldura', banner: 'Banner', title: 'Título', badge: 'Emblema', membership: 'Membro', pass: 'Passe', skin: 'Skin', diamonds: 'Diamantes' };
    var gameImage = item.image_url || (GAME_SHOP_IMAGES[item.slug] ? '/api/media/shop%2F' + GAME_SHOP_IMAGES[item.slug] + '.webp' : '');
    if (gameImage) {
      var img = el('img', null, 'shop-item-img');
      img.src = gameImage; img.alt = item.name; img.loading = 'lazy'; img.title = item.name;
      box.appendChild(img);
      box.setAttribute('aria-label', item.name);
      return box;
    }
    if (item.item_type === 'game') {
      box.appendChild(el('span', item.icon || '🎁', 'shop-item-icon'));
      box.appendChild(el('span', item.name));
      box.setAttribute('aria-label', item.name);
      return box;
    }
    if (item.slot === 'banner') {
      box.className = 'shop-preview slot-banner ' + (item.css_class || '');
      box.textContent = item.name;
    } else if (item.slot === 'frame') {
      var circ = el('span', 'S', 'avatar ' + (item.css_class || ''));
      circ.style.width = '46px';
      circ.style.height = '46px';
      box.appendChild(circ);
      box.appendChild(document.createTextNode(' ' + item.name));
    } else if (item.slot === 'badge') {
      box.appendChild(el('span', item.name, 'chip gold ' + (item.css_class || '')));
    } else {
      var t = el('span', item.name, (item.css_class || ''));
      box.appendChild(t);
    }
    box.setAttribute('aria-label', (rotulos[item.slot] || item.slot) + ': ' + item.name);
    return box;
  }

  async function acao(item, tipo) {
    S.msg(msgEl, tipo === 'buy' ? 'Processando compra...' : 'Atualizando...', '');
    try {
      if (tipo === 'buy') {
        await S.api('/api/shop/buy', { method: 'POST', body: { item_id: item.id } });
        S.msg(msgEl, item.item_type === 'game'
          ? item.name + ' comprado! Pedido pendente — a equipe entregará no jogo.'
          : item.name + ' é seu! Equipe no seu perfil ou aqui mesmo.', 'ok');
      } else {
        await S.api('/api/me/items', {
          method: 'POST',
          body: { slot: item.slot, item_id: item.equipped ? null : item.id },
        });
        S.msg(msgEl, item.equipped ? item.name + ' desequipada.' : item.name + ' equipada!', 'ok');
      }
      carregar();
    } catch (err) {
      S.msg(msgEl, err.message, 'erro');
    }
  }

  function cartao(item) {
    var card = el('article', null, 'shop-item');
    card.appendChild(preview(item));
    card.appendChild(el('h3', item.name));
    if (item.description) card.appendChild(el('p', item.description));
    if (item.item_type === 'game') card.appendChild(el('p', 'Entrega manual pela equipe após a compra.', 'social-muted'));
    if (item.stock != null) card.appendChild(el('p', item.stock > 0 ? 'Estoque: ' + item.stock + ' disponível(is)' : 'Esgotado', 'shop-stock-label' + (item.stock > 0 ? '' : ' is-out')));
    var rodape = el('div', null, 'build-actions');
    rodape.appendChild(el('span', item.price_coins === 0 ? 'Grátis' : item.price_coins + ' moedas', 'shop-price'));
    if (!usuario) {
      var entrar = el('a', 'Entrar para comprar', 'btn btn-outline btn-small');
      entrar.href = 'entrar.html';
      rodape.appendChild(entrar);
    } else if (!item.owned) {
      var comprar = el('button', item.sold_out ? 'Esgotado' : 'Comprar', 'btn btn-gold btn-small');
      comprar.type = 'button';
      comprar.disabled = Boolean(item.sold_out);
      comprar.addEventListener('click', function () { acao(item, 'buy'); });
      rodape.appendChild(comprar);
    } else {
      rodape.appendChild(el('span', 'Na sua coleção', 'chip green'));
      var equipar = el('button', item.equipped ? 'Desequipar' : 'Equipar', 'btn btn-outline btn-small');
      equipar.type = 'button';
      equipar.addEventListener('click', function () { acao(item, 'equip'); });
      rodape.appendChild(equipar);
    }
    card.appendChild(rodape);
    return card;
  }

  async function carregar() {
    grid.replaceChildren(el('p', 'Carregando a loja...', 'social-muted'));
    try {
      var data = await S.api('/api/shop');
      grid.replaceChildren();
      if (!data.items.length) {
        grid.appendChild(el('p', 'Catálogo em preparação: a equipe cadastrará os itens reais com preços em moedas de prêmio de torneio.', 'social-muted'));
      }
      data.items.forEach(function (item) { grid.appendChild(cartao(item)); });
      saldoEl.textContent = usuario
        ? 'Seu saldo: ' + (data.balance || 0) + ' moedas · Moedas vêm de prêmios de torneio e de concessões da moderação (dev/mod/adm).'
        : 'Entre para ver seu saldo e comprar. Moedas são ganhas em torneios e, excepcionalmente, concedidas pela moderação.';
    } catch (err) {
      grid.replaceChildren();
      S.msg(msgEl, err.message, 'erro');
    }
  }

  S.me().then(function (user) {
    usuario = user;
    S.atualizarNav(user);
    carregar();
  });
})();
