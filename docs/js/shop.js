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
  var SLOT_LABEL = { frame: "Moldura", banner: "Banner", title: "Título", badge: "Selo" };

  function renderShop() {
    var section = document.getElementById("tab-shop");
    if (!section) return;
    section.textContent = "";
    var head = el("div", null, "tournament-card");
    head.append(el("h3", "Loja de cosméticos"));
    var msg = el("p", "Carregando itens...", "tournament-description");
    head.append(msg);
    section.append(head);
    api("/api/shop").then(function (data) {
      msg.textContent = data.balance != null
        ? "Seu saldo: " + Number(data.balance).toLocaleString("pt-BR") + " moedas. Ganhe moedas no quiz, publicando builds e sugerindo a meta."
        : "Entre na sua conta para comprar com moedas.";
      var grid = el("div", null, "tournament-team-list");
      (data.items || []).forEach(function (item) {
        var card = el("article", null, "tournament-card");
        card.append(el("h4", item.name));
        card.append(el("p", (SLOT_LABEL[item.slot] || item.slot) +
          (item.description ? " · " + item.description : ""), "tournament-description"));
        var btn;
        if (item.equipped) {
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
      if (!(data.items || []).length) grid.append(el("p", "Nenhum item na loja ainda.", "tournament-no-teams"));
      section.append(grid);
    }).catch(function (err) {
      msg.textContent = "Não foi possível carregar a loja: " + err.message;
    });
  }
  function equip(item, on, msg) {
    api("/api/me/items", { method: "POST", body: { slot: item.slot, item_id: on ? item.id : null } })
      .then(function () { renderShop(); })
      .catch(function (err) { if (msg) msg.textContent = err.message; });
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
    titles.append(el("p", "FILA DE APROVAÇÃO", "moderation-eyebrow"));
    titles.append(el("h3", "Builds e meta aguardando revisão"));
    header.append(titles);
    section.append(header);
    var list = el("div", null, "moderation-report-list");
    function row(label, onApprove, onReject) {
      var card = el("article", null, "moderation-report-card");
      card.append(el("p", label, "moderation-details"));
      var actions = el("div", null, "moderation-report-actions");
      var ok = el("button", "Aprovar", "moderation-secondary"); ok.type = "button";
      var no = el("button", "Rejeitar/ocultar", "moderation-secondary"); no.type = "button";
      ok.addEventListener("click", function () { onApprove().then(refresh); });
      no.addEventListener("click", function () { onReject().then(refresh); });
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
    root.append(section);
  });
})();
