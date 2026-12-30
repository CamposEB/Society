/* shop.js — Fase 3: loja de cosméticos da API nova na aba Loja,
   usando as classes visuais do site antigo. Também injeta a fila de
   builds/meta pendentes na Central da comunidade (moderação). */
(function () {
  "use strict";
  var api = function (path, options) {
    return window.SocietyApi.api(path, options);
  };
  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  var SLOT_LABEL = { frame: "Moldura", banner: "Banner", title: "Título", badge: "Selo", membership: "Membro", pass: "Passe", skin: "Skin", diamonds: "Diamantes" };
  var shopNotice = "";
  var GAME_SHOP_IMAGES = { "membro-estrela": "starlight", "passe-semanal": "weekly-pass", "passe-mensal": "monthly-pass", "skin-epica": "skin", "diamantes-86": "diamonds" };
  function shopImage(item) { return item.image_url || (GAME_SHOP_IMAGES[item.slug] ? "/img/assets/shop/" + GAME_SHOP_IMAGES[item.slug] + ".webp" : ""); }

  function renderShop() {
    var section = document.getElementById("tab-shop");
    if (!section) return;
    section.textContent = "";
    var head = el("div", null, "tournament-card");
    head.append(el("h3", "Loja"));
    var msg = el("p", "Carregando itens...", "tournament-description");
    head.append(msg);
    section.append(head);
    api("/api/shop").then(function (data) {
      msg.textContent = data.balance != null
        ? "Seu saldo: " + Number(data.balance).toLocaleString("pt-BR") + " moedas. Extrato no seu perfil."
        : "Entre na sua conta para comprar com moedas.";
      if (shopNotice) { msg.textContent = shopNotice; shopNotice = ""; }
      var grid = el("div", null, "tournament-team-list");
      (data.items || []).forEach(function (item) {
        var card = el("article", null, "tournament-card");
        var imageUrl = shopImage(item);
        if (imageUrl) {
          var img = el("img", null, "shop-item-img");
          img.src = imageUrl; img.alt = item.name; img.loading = "lazy"; img.title = item.name;
          card.append(img);
        } else if (item.icon) {
          card.append(el("div", item.icon, "shop-item-icon"));
        }
        card.append(el("h4", item.name));
        card.append(el("p", (SLOT_LABEL[item.slot] || item.slot) +
          (item.description ? " · " + item.description : ""), "tournament-description"));
        if (item.item_type === "game") {
          card.append(el("p", "Entrega manual pela equipe após a compra.", "tournament-description"));
        }
        if (item.stock != null) {
          card.append(el("p", item.stock > 0 ? "Estoque: " + item.stock + " disponível(is)" : "Esgotado", "shop-stock-label" + (item.stock > 0 ? "" : " is-out")));
        }
        var btn;
        if (item.item_type === "game") {
          btn = el("button", item.sold_out ? "Esgotado" : item.price_coins + " moedas", "tournament-button-primary");
          btn.disabled = item.sold_out || data.balance == null || data.balance < item.price_coins;
          btn.addEventListener("click", function () {
            btn.disabled = true;
            api("/api/shop/buy", { method: "POST", body: { item_id: item.id } })
              .then(function () { shopNotice = item.name + " comprado! Pedido pendente de entrega pela equipe — acompanhe em Meus pedidos."; renderShop(); })
              .catch(function (err) { msg.textContent = err.message; btn.disabled = false; });
          });
        } else if (item.equipped) {
          btn = el("button", "Desequipar", "tournament-button-secondary");
          btn.addEventListener("click", function () { equip(item, false, msg); });
        } else if (item.owned) {
          btn = el("button", "Equipar", "tournament-button-primary");
          btn.addEventListener("click", function () { equip(item, true, msg); });
        } else {
          btn = el("button", item.price_coins + " moedas", "tournament-button-primary");
          btn.disabled = data.balance == null || data.balance < item.price_coins;
          btn.addEventListener("click", function () {
            btn.disabled = true;
            api("/api/shop/buy", { method: "POST", body: { item_id: item.id } })
              .then(function () { renderShop(); })
              .catch(function (err) { msg.textContent = err.message; btn.disabled = false; });
          });
        }
        btn.type = "button";
        card.append(btn);
        grid.append(card);
      });
      if (!(data.items || []).length) grid.append(el("p", "Catálogo em preparação: a equipe cadastrará os itens reais com preços em moedas. Nada de item de exemplo à venda.", "tournament-no-teams"));
      section.append(grid);
      if (data.balance != null) {
        api("/api/me/shop-orders").then(function (od) {
          var orders = od.orders || [];
          if (!orders.length) return;
          var box = el("div", null, "tournament-card");
          box.append(el("h3", "Meus pedidos"));
          orders.forEach(function (o) {
            var row = el("div", null, "shop-order-row");
            row.append(el("span", o.item_name + " · " + o.price_coins + " moedas"));
            row.append(el("span", o.status === "delivered"
              ? "Entregue" + (o.delivered_at ? " em " + new Date(o.delivered_at * 1000).toLocaleDateString("pt-BR") : "")
              : "Pendente de entrega", "shop-stock-label"));
            box.append(row);
          });
          section.append(box);
        }).catch(function () { /* pedidos são complemento; a loja já renderizou */ });
        renderRewards(section, msg);
      }
    }).catch(function (err) {
      msg.textContent = "Não foi possível carregar a loja: " + err.message;
    });
  }
  function equip(item, on, msg) {
    api("/api/me/items", { method: "POST", body: { slot: item.slot, item_id: on ? item.id : null } })
      .then(function () { renderShop(); })
      .catch(function (err) { if (msg) msg.textContent = err.message; });
  }

  /* Compras com moedas que moravam no perfil: moldura, banner, título, boost e ticket. */
  function renderRewards(section, msg) {
    Promise.all([
      api("/api/rewards"),
      api("/api/me/builds").catch(function () { return { builds: [] }; }),
    ]).then(function (res) {
      var rd = res[0];
      var builds = (res[1].builds || []).filter(function (b) { return b.status === "approved" && !b.featured_until; });
      var box = el("div", null, "tournament-card");
      box.append(el("h3", "Moldura, banner, título e mais"));
      box.append(el("p", "Compre com moedas. Equipar fica no seu perfil, em Editar perfil.", "tournament-description"));
      var grid = el("div", null, "tournament-team-list");
      (rd.items || []).forEach(function (item) {
        var card = el("article", null, "tournament-card");
        card.append(el("h4", item.label));
        var owned = item.quantity > 0 && ["frame", "banner", "title"].indexOf(item.key) >= 0;
        if (item.key === "ticket") card.append(el("p", "Você tem " + item.quantity + " ticket(s).", "tournament-description"));
        if (owned) {
          card.append(el("span", item.equipped ? "Equipado no perfil" : "No seu perfil", "shop-stock-label"));
          grid.append(card);
          return;
        }
        var select = null;
        if (item.key === "boost") {
          if (!builds.length) {
            card.append(el("p", item.price + " moedas · Requer uma build aprovada sem destaque ativo.", "tournament-description"));
            grid.append(card);
            return;
          }
          select = el("select");
          builds.forEach(function (b) {
            var opt = el("option", b.hero + " · " + new Date(b.created_at * 1000).toLocaleDateString("pt-BR"));
            opt.value = b.id;
            select.appendChild(opt);
          });
          card.append(select);
        }
        var btn = el("button", item.price + " moedas", "tournament-button-primary");
        btn.type = "button";
        btn.addEventListener("click", function () {
          var body = { key: item.key, requestId: crypto.randomUUID() };
          if (item.key === "boost") {
            body.build = select.value;
            if (!body.build) { msg.textContent = "Selecione uma build aprovada sem destaque ativo."; return; }
          }
          if (!confirm(item.label + " por " + item.price + " moedas?")) return;
          btn.disabled = true;
          api("/api/rewards", { method: "POST", body })
            .then(function () {
              shopNotice = "Compra registrada no extrato.";
              if (window.Society && window.Society.balance) api("/api/coins").then(function (c) { window.Society.balance(c.balance); }).catch(function () {});
              renderShop();
            })
            .catch(function (err) { msg.textContent = err.message; btn.disabled = false; });
        });
        card.append(btn);
        grid.append(card);
      });
      box.append(grid);
      section.append(box);
    }).catch(function () { /* recompensas são complemento; a loja já renderizou */ });
  }

  window.addEventListener("society:tab", function (ev) {
    if (ev.detail === "shop") renderShop();
  });

  /* Fila de moderação: builds e meta pendentes (sem tela no site antigo). */
  window.addEventListener("society:mod-queue", function (ev) {
    var q = ev.detail || {};
    var root = document.getElementById("admRoot");
    if (!root) return;
    var old = document.getElementById("admPendingQueue");
    if (old) old.remove();
    var builds = q.pending_builds || [], meta = q.pending_meta || [];
    if (!builds.length && !meta.length) return;
    var section = el("section", null, "moderation-section");
    section.id = "admPendingQueue";
    var header = el("header", null, "moderation-section-header");
    var titles = el("div");
    titles.append(el("p", "FILA DE APROVAÇÃO · " + (builds.length + meta.length) + " PENDENTE(S)", "moderation-eyebrow"));
    titles.append(el("h3", "Builds e meta aguardando revisão"));
    titles.append(el("p", "A primeira aprovação de uma build pode render 15 moedas.", "adm-hint"));
    header.append(titles);
    section.append(header);
    var list = el("div", null, "moderation-report-list");
    function row(label, onApprove, onReject) {
      var card = el("article", null, "moderation-report-card");
      card.append(el("p", label, "moderation-details"));
      var actions = el("div", null, "moderation-report-actions");
      var ok = el("button", "Aprovar", "moderation-secondary"); ok.type = "button";
      var no = el("button", "Rejeitar/ocultar", "moderation-secondary"); no.type = "button";
      ok.addEventListener("click", function () { if (confirm("Aprovar?\n" + label)) onApprove().then(refresh); });
      no.addEventListener("click", function () { if (confirm("Rejeitar/ocultar?\n" + label)) onReject().then(refresh); });
      actions.append(ok, no);
      card.append(actions);
      list.append(card);
    }
    function refresh() {
      if (window.Society && window.Society.send) window.Society.send({ t: "moderation_list" });
    }
    builds.forEach(function (b) {
      row("Build de " + b.hero + " (" + (b.lane || "") + ") por @" + (b.author ? b.author.nick : "?") +
          " — " + (b.items || []).join(", "),
        function () { return api("/api/mod/action", { method: "POST", body: { action: "approve", target_type: "build", target_id: b.id } }); },
        function () { return api("/api/mod/action", { method: "POST", body: { action: "reject", target_type: "build", target_id: b.id } }); });
    });
    meta.forEach(function (e) {
      row("Meta: " + e.hero + " na rota " + e.lane + " (tier " + (e.tier || "-") + ") por @" +
          (e.author ? e.author.nick : "?"),
        function () { return api("/api/mod/action", { method: "POST", body: { action: "approve_meta", target_type: "meta", target_id: e.id } }); },
        function () { return api("/api/mod/action", { method: "POST", body: { action: "hide_meta", target_type: "meta", target_id: e.id } }); });
    });
    section.append(list);
    // Fica junto de Usuários (antes da lista de contas), não no fim da página.
    var accountsSection = (document.getElementById("admAccounts") || {}).closest ? document.getElementById("admAccounts").closest("section") : null;
    if (accountsSection && accountsSection.parentNode === root) root.insertBefore(section, accountsSection);
    else root.append(section);
  });
})();
