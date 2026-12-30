/* admin-panel.js — Central da comunidade (todos os cargos).
   Usa window.appSend / window.Society e o evento "society:admin" (ver patch do app.js).
   As permissões reais são SEMPRE validadas no servidor; aqui só decidimos o que mostrar. */
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
  const send = (o) => (typeof window.appSend === "function" ? window.appSend(o) : false);
  const ORDER = ["user", "beta", "streamer", "vip", "admin", "mod", "dev"];
  const ROLE = { user: ["Jogador", "is-user"], beta: ["Beta", "is-beta"], streamer: ["Streamer", "is-streamer"], vip: ["VIP", "is-vip"], admin: ["ADM", "is-admin"], mod: ["MOD", "is-mod"], dev: ["DEV", "is-dev"] };
  const TITLE = { user: "Jogador", beta: "Beta Tester", streamer: "Streamer", vip: "VIP", admin: "Administrador", mod: "Moderador", dev: "Desenvolvedor" };
  const CAT = { harassment: "Assédio ou intimidação", hate: "Discurso de ódio", spam: "Spam ou golpe", cheating: "Trapaça ou antidesportivo", inappropriate: "Conteúdo impróprio", other: "Outro problema" };
  const STATUS = { open: "PENDENTE", reviewed: "EM ANÁLISE", resolved: "RESOLVIDA", dismissed: "DESCARTADA" };
  const FEATURES = [
    ["Denunciar jogadores", "user"], ["Relatório de bug pronto para enviar à equipe", "beta"],
    ["Atalho para configurar seu canal de stream", "streamer"], ["Atalho de destaque do perfil", "vip"],
    ["Analisar denúncias, filtrar, exportar e agir em lote", "admin"],
    ["Silenciar e remover silenciamentos", "mod"], ["Ver usuários, conceder moedas e moderar contas", "admin"],
  ];
  const S = { role: "user", reports: [], mutes: [], accounts: [], pendingBuilds: [], pendingStreamers: [], filter: "open", cat: "", sort: "new", q: "", sel: new Set(), selMutes: new Set(), roleFilter: "all", accQ: "", accSort: "role", log: [], timer: 0, profileCache: new Map(), previewNick: "", profileSeq: 0, profileQ: "", shopItems: [], shopOrders: [], shopOrderFilter: "pending", shopEditingId: null };
  const rank = (r) => ORDER.indexOf(r);
  const has = (min) => rank(S.role) >= rank(min);
  // Espelho do backend (functions/_lib/session.js isModOrAbove + mod/action.js):
  const isStaff = () => ["mod", "admin", "dev"].includes(S.role);
  const BACKEND_RANK = { user: 0, beta: 0, streamer: 0, vip: 0, mod: 1, admin: 2, dev: 3 };
  const canTargetUser = (acc, me) => {
    if (!acc || acc.nick === me) return false;
    return (BACKEND_RANK[S.role] ?? 0) > (BACKEND_RANK[acc.role || "user"] ?? 0);
  };
  const canSetRole = () => S.role === "admin" || S.role === "dev";
  const fmt = (ts) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(ts * 1000));

  function msg(text, err) {
    const m = $("admMessage"); if (!m) return;
    m.textContent = text || ""; m.classList.toggle("is-error", Boolean(err));
  }
  function log(text, err) {
    S.log.unshift({ ts: Date.now() / 1000, text, err: Boolean(err) });
    S.log.length = Math.min(S.log.length, 60);
    renderLog();
  }
  function act(payload, label) { const ok = send(payload); log(ok ? label : "Falha de conexão: " + label, !ok); return ok; }
  const profile = (nick) => previewProfile(nick);
  function userLink(nick) {
    const b = el("button", "@" + nick, "moderation-user-link"); b.type = "button";
    b.setAttribute("aria-label", "Ver perfil de @" + nick);
    b.addEventListener("click", (e) => { e.stopPropagation(); profile(nick); });
    return b;
  }
  function btn(label, fn, cls) { const b = el("button", label, cls || "moderation-secondary"); b.type = "button"; b.addEventListener("click", fn); return b; }
  function copy(text, ok) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => msg(ok || "Copiado."), () => msg("Não foi possível copiar neste navegador.", true));
  }
  function csv(rows, name) {
    const body = rows.map((r) => r.map((c) => '"' + String(c ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + body], { type: "text/csv;charset=utf-8" }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  /* ── Prévia de perfis (ADM/MOD/DEV) ── */
  function profileInitials(p) {
    const text = String((p && (p.display_name || p.name || p.username || p.nick)) || "?").trim();
    return text.slice(0, 1).toLocaleUpperCase("pt-BR") || "?";
  }
  function profileAvatar(p, cls) {
    const source = p || {};
    const normalized = { ...source, avatar: source.avatar || source.avatar_url || null };
    if (window.ProfileUI && typeof window.ProfileUI.createAvatar === "function") {
      const avatar = window.ProfileUI.createAvatar(normalized, cls);
      if (p && p.frame) avatar.dataset.frame = p.frame;
      if (p && p.accent) avatar.style.setProperty("--profile-accent", p.accent);
      return avatar;
    }
    return el("span", profileInitials(p), cls);
  }
  function verifiedBadge(profile) {
    return window.ProfileUI?.createVerifiedRole
      ? window.ProfileUI.createVerifiedRole(profile, "profile-role-label") : null;
  }
  function joinedLabel(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("pt-BR");
  }
  function renderProfilePreview(p, nick, loading) {
    const body = $("admProfileDialogBody");
    if (!body) return;
    body.textContent = "";

    const card = el("article", null, "adm-profile-card");
    if (!p) {
      card.append(el("p", "Carregando a prévia de @" + nick + "…", "adm-profile-loading"));
      body.append(card);
      return;
    }

    const banner = el("div", null, "adm-profile-banner");
    if (p.banner) banner.style.backgroundImage =
      'linear-gradient(180deg, rgba(7,8,10,.18), rgba(7,8,10,.85)), url("' + p.banner + '")';
    const close = btn("✕", () => { const d = $("admProfileDialog"); if (d) d.close(); }, "adm-profile-close");
    close.setAttribute("aria-label", "Fechar prévia");
    banner.append(close);
    card.append(banner);

    const head = el("div", null, "adm-profile-head");
    head.append(profileAvatar(p, "adm-profile-avatar"));
    const identity = el("div", null, "adm-profile-identity");
    const name = el("h3", p.display_name || p.username || nick, "adm-profile-name");
    name.id = "admProfileDialogTitle";
    if (window.RoleColors) window.RoleColors.apply(name, p);
    const nameRow = el("div", null, "adm-profile-name-row");
    nameRow.append(name);
    const primaryBadge = verifiedBadge(p);
    if (primaryBadge) nameRow.append(primaryBadge);
    identity.append(nameRow, el("p", "@" + (p.username || nick), "adm-profile-handle"));
    const roles = el("div", null, "adm-profile-roles");
    const primaryRole = window.ProfileUI?.roleFromProfile ? window.ProfileUI.roleFromProfile(p) : "";
    (window.ProfileUI?.rolesFromProfile ? window.ProfileUI.rolesFromProfile(p) : [])
      .filter((role) => role !== primaryRole).forEach((role) => {
        const badge = verifiedBadge(role);
        if (badge) roles.append(badge);
      });
    if (roles.childElementCount) identity.append(roles);
    head.append(identity);
    card.append(head);

    const meta = el("div", null, "adm-profile-meta");
    [["Elo", p.rank], ["Herói", p.hero], ["Função", p.game_role], ["Entrou", joinedLabel(p.joined_at)]].forEach(([label, value]) => {
      if (!value) return;
      const item = el("span", null, "adm-profile-meta-item");
      item.append(el("small", label), el("b", value));
      meta.append(item);
    });
    if (meta.childElementCount) card.append(meta);

    if (p.details_hidden) card.append(el("p", "Perfil privado — os detalhes ficam ocultos para quem não é amigo.", "adm-profile-locked"));
    else if (p.bio) card.append(el("p", p.bio, "adm-profile-bio"));

    const actions = el("div", null, "adm-profile-actions");
    if (["dev", "admin"].includes(String(S.role || "").toLowerCase())) actions.append(btn("Gerar link de recuperação", async () => {
      try {
        const result = await window.SocietyApi.api("/api/mod/password-reset-link", { method: "POST", body: { nick } });
        await navigator.clipboard.writeText(result.url);
        alert("Link de recuperação de @" + result.nick + " copiado. Válido por 1 hora e de uso único.");
      } catch (err) { alert(err.message || "Não foi possível gerar o link."); }
    }, "moderation-secondary"));
    actions.append(btn("Abrir perfil completo", () => {
      const dialog = $("admProfileDialog");
      if (dialog) dialog.close();
      try { window.Society?.openProfile(nick); } catch (e) {}
    }, "moderation-secondary"));
    actions.append(btn("Copiar @" + nick, () => copy("@" + nick, "Nick copiado."), "moderation-secondary"));
    actions.append(btn("Fechar", () => { const d = $("admProfileDialog"); if (d) d.close(); }, "moderation-secondary"));
    card.append(actions);
    body.append(card);
  }
  function previewProfile(nick) {
    if (!nick) return;
    const key = String(nick).toLowerCase();
    const dialog = $("admProfileDialog");
    if (!dialog) { try { window.Society?.openProfile(key); } catch (e) {} return; }
    S.previewNick = key;
    const cached = S.profileCache.get(key);
    renderProfilePreview(cached || null, key, !cached);
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    if (!cached) send({ t: "profile_view", nick: key });
  }
  function renderProfileShortcuts() {
    const box = $("admProfileShortcuts");
    if (!box) return;
    const nicks = [];
    S.reports.forEach((report) => {
      [report.target, report.reporter].forEach((nick) => {
        if (nick && !nicks.includes(nick)) nicks.push(nick);
      });
    });
    S.mutes.forEach((mute) => { if (mute.nick && !nicks.includes(mute.nick)) nicks.push(mute.nick); });
    box.textContent = "";
    if (!nicks.length) { box.hidden = true; return; }
    box.hidden = false;
    box.append(el("span", "Nas denúncias:", "adm-profile-shortcut-label"));
    nicks.slice(0, 10).forEach((nick) => {
      const b = btn("@" + nick, () => previewProfile(nick), "adm-profile-shortcut");
      box.append(b);
    });
  }
  function renderProfileResults(list) {
    const box = $("admProfileResults");
    if (!box) return;
    box.textContent = "";
    const empty = $("admProfileEmpty");
    if (!list.length) {
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;    list.forEach((user) => {
      const card = el("button", null, "adm-profile-result");
      card.type = "button";
      card.setAttribute("aria-label", "Ver prévia do perfil de @" + user.nick);
      const copyBox = el("span", null, "adm-profile-result-copy");
      const name = el("b", user.name || user.nick);
      if (window.RoleColors) window.RoleColors.apply(name, user);
      const nameRow = el("span", null, "adm-profile-name-row");
      nameRow.append(name);
      const badge = verifiedBadge(user);
      if (badge) nameRow.append(badge);
      copyBox.append(nameRow, el("small", "@" + user.nick, "adm-profile-result-nick"));
      card.append(profileAvatar(user, "adm-profile-result-avatar"), copyBox);
      card.addEventListener("click", () => previewProfile(user.nick));
      box.append(card);
    });
  }
  function setProfileEmptyState(title, hint) {
    const box = $("admProfileEmpty");
    if (!box) return;
    const titleEl = box.querySelector("b");
    const hintEl = box.querySelector("small");
    if (titleEl && title) titleEl.textContent = title;
    if (hintEl && hint) hintEl.textContent = hint;
  }
  async function searchProfiles(query) {
    const empty = $("admProfileEmpty");
    const q = String(query || "").trim();
    if (q.length < 2) {
      renderProfileResults([]);
      if (empty) { empty.hidden = false; setProfileEmptyState("Busque um jogador", "Digite pelo menos 2 letras para ver os cards de perfil."); }
      return;
    }
    const seq = ++S.profileSeq;
    try {
      // Sem rota de busca na API nova: filtra as contas já carregadas e
      // tenta o nick exato em /api/users/:nick.
      const needle = q.toLowerCase();
      let users = (S.accounts || []).filter(a =>
        String(a.nick || "").toLowerCase().includes(needle) ||
        String(a.display_name || a.name || "").toLowerCase().includes(needle));
      if (!users.length) {
        const response = await fetch("/api/users/" + encodeURIComponent(q), { headers: { Accept: "application/json" } });
        if (response.ok) {
          const data = await response.json();
          if (data && data.profile) users = [{ nick: data.profile.nick, display_name: data.profile.display_name, role: data.profile.role }];
        }
      }
      if (seq !== S.profileSeq) return;
      renderProfileResults(users);
      if (!users.length && empty) setProfileEmptyState("Nenhum perfil encontrado", "Tente buscar por outro nick ou nome.");
    } catch (error) {
      if (seq !== S.profileSeq) return;
      renderProfileResults([]);
      if (empty) { empty.hidden = false; setProfileEmptyState("Não foi possível buscar", "Verifique a conexão e tente novamente."); }
      msg("Não foi possível buscar perfis agora.", true);
    }
  }

  function renderAccess() {
    document.querySelectorAll("#admRoot [data-min]").forEach((s) => {
      s.hidden = s.dataset.min === "staff" ? !isStaff() : !has(s.dataset.min);
    });
  }

  /* ── Ferramentas por cargo ── */
  function tool(title, desc, items, extra) {
    const c = el("article", null, "adm-tool"); c.append(el("h4", title));
    if (desc) c.append(el("p", desc));
    if (items) { const ul = el("ul"); items.forEach((t) => ul.append(el("li", t))); c.append(ul); }
    if (extra) extra(c);
    return c;
  }
  function renderTools() {
    const box = $("admTools"); box.textContent = "";
    box.append(tool("Regras da comunidade", "O que a equipe considera infração:", [
      "Respeite todos: sem assédio, ameaças ou discurso de ódio.", "Nada de spam, golpes ou divulgação não autorizada.",
      "Jogue limpo: trapaça e conluio levam a punições.", "Conteúdo impróprio ou que exponha dados pessoais é removido."]));
    box.append(tool("Como denunciar bem", "Denúncias claras são resolvidas mais rápido:", [
      "Abra o perfil do jogador e use “Denunciar”.", "Escolha a categoria certa e descreva o que aconteceu.",
      "Inclua o contexto (sala, horário, mensagens). Não denuncie por vingança."]));
    if (has("beta")) box.append(tool("Relatório de bug", "Gera um texto com dados do seu navegador para colar para a equipe.", null, (c) => {
      const ta = document.createElement("textarea"); ta.placeholder = "O que aconteceu? Passos para reproduzir…"; ta.maxLength = 1500;
      c.append(ta, btn("Copiar relatório", () => {
        const me = window.Society?.self?.() || "";
        copy(["BUG · Society MLBB", "Conta: @" + me + " (" + S.role + ")", "Página: " + location.href, "Tela: " + innerWidth + "x" + innerHeight,
          "Navegador: " + navigator.userAgent, "Data: " + new Date().toLocaleString("pt-BR"), "", ta.value.trim() || "(sem descrição)"].join("\n"), "Relatório copiado. Cole na conversa com a equipe.");
      }));
    }));
    if (S.role === "streamer" || S.role === "dev") box.append(tool("Seu canal de stream", "Cadastre o link da Twitch, YouTube ou Kick e use “Entrei ao vivo”.", ["Abra seu perfil e clique em Editar perfil.", "Vá na aba Stream e cole o link do canal."], (c) =>
      c.append(btn("Abrir meu perfil", () => window.Society?.tab("profile")))));
    if (["vip", "streamer", "admin", "mod", "dev"].includes(S.role)) box.append(tool("Destaque do perfil", "Capriche no seu card: banner, moldura, cor e tema.", null, (c) =>
      c.append(btn("Personalizar perfil", () => window.Society?.tab("profile")))));
    if (has("admin")) box.append(tool("Checklist de decisão", "Antes de agir numa denúncia:", [
      "Confira se há reincidência (selo laranja) e o histórico no perfil.", "Prefira “Marcar em análise” antes de punir.",
      "Descarte denúncias sem fundamento; encerre as resolvidas.", "Seu nome fica registrado como revisor."]));
    if (has("mod")) box.append(tool("Guia de silenciamento", "Escolha a duração proporcional à gravidade:", [
      "10 min: aviso rápido, primeira ocorrência leve.", "1 h: reincidência ou ofensa clara.", "24 h: casos graves. Escalone para DEV se necessário."]));
    if (has("dev")) box.append(tool("Boas práticas de cargos", null, [
      "Dê o menor cargo necessário.", "Você não altera o próprio cargo (proteção contra lockout).", "Exporte a lista de contas antes de mudanças grandes."]));
  }

  /* ── Painel ── */
  function stat(label, n, cls, target) { const d = el("button", null, "adm-stat " + (cls || "")); d.type = "button"; d.append(el("b", String(n)), el("span", label)); if (target) d.addEventListener("click", () => document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" })); return d; }
  function counts() { const c = { open: 0, reviewed: 0, resolved: 0, dismissed: 0 }; S.reports.forEach((r) => { if (c[r.status] != null) c[r.status]++; }); return c; }
  function renderStats() {
    const c = counts(), box = $("admStats"); if (!box) return; box.textContent = "";
    box.append(stat("Denúncias pendentes", c.open, c.open ? "is-alert" : "is-ok", "admReportsSection"),
      stat("Builds aguardando", S.pendingBuilds.length, S.pendingBuilds.length ? "is-warn" : "", "admBuildsSection"),
      stat("Solicitações de streamer", S.pendingStreamers.length, S.pendingStreamers.length ? "is-warn" : "", "admStreamersSection"),
      stat("Usuários silenciados", S.mutes.length, S.mutes.length ? "is-warn" : "", "admMutesSection"));
    if (isStaff() && S.accounts.length) box.append(stat("Contas", S.accounts.length), stat("Equipe", S.accounts.filter((a) => ["mod", "admin", "dev"].includes(a.role)).length));
  }

  /* ── Denúncias ── */
  const repeats = () => { const m = {}; S.reports.forEach((r) => { m[r.target] = (m[r.target] || 0) + 1; }); return m; };
  function visibleReports() {
    const q = S.q.trim().toLowerCase().replace(/^#/, ""), rep = repeats();
    let list = S.reports.filter((r) => {
      if (S.filter === "open" && r.status !== "open") return false;
      if (S.filter === "reviewed" && r.status !== "reviewed") return false;
      if (S.filter === "closed" && r.status !== "resolved" && r.status !== "dismissed") return false;
      if (S.cat && r.category !== S.cat) return false;
      if (q && !((r.target || "") + " " + (r.reporter || "") + " " + (r.details || "") + " " + (CAT[r.category] || "") + " " + r.id).toLowerCase().includes(q)) return false;
      return true;
    });
    list.sort((a, b) => S.sort === "old" ? a.created_at - b.created_at : S.sort === "repeat" ? (rep[b.target] - rep[a.target]) || (b.created_at - a.created_at) : b.created_at - a.created_at);
    return list;
  }
  function renderChips() {
    const c = counts(), box = $("admChips"); box.textContent = "";
    [["open", "Pendentes", c.open], ["reviewed", "Em análise", c.reviewed], ["closed", "Encerradas", c.resolved + c.dismissed], ["all", "Todas", S.reports.length]].forEach(([k, label, n]) => {
      const b = el("button", label, "moderation-chip"); b.type = "button"; b.setAttribute("aria-pressed", String(S.filter === k)); b.append(el("em", String(n)));
      b.addEventListener("click", () => { S.filter = k; S.sel.clear(); renderReports(); renderChips(); });
      box.append(b);
    });
  }
  function reportCard(r, rep) {
    const closed = r.status === "resolved" || r.status === "dismissed";
    const card = el("article", null, "moderation-report-card" + (has("admin") ? "" : " no-select"));
    if (has("admin")) {
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = S.sel.has(r.id); cb.disabled = closed;
      cb.setAttribute("aria-label", "Selecionar denúncia #" + r.id);
      cb.addEventListener("change", () => { cb.checked ? S.sel.add(r.id) : S.sel.delete(r.id); updateBulk(); });
      card.append(cb);
    }
    const body = el("div", null, "adm-report-body"), head = el("div", null, "moderation-report-heading"), id = el("div", null, "moderation-report-identity");
    id.append(el("span", "#" + r.id, "moderation-report-id"), userLink(r.target));
    if (rep[r.target] > 1) id.append(el("span", "↻ " + rep[r.target] + " denúncias", "adm-repeat"));
    id.append(el("small", "Denunciado por " + r.reporter + " · " + fmt(r.created_at)));
    head.append(id, el("span", STATUS[r.status] || String(r.status).toUpperCase(), "moderation-status moderation-status-" + r.status));
    body.append(head, el("b", CAT[r.category] || "Outro problema", "moderation-category"), el("p", r.details, "moderation-details"));
    if (r.reviewed_by) body.append(el("small", "Revisado por @" + r.reviewed_by + (r.reviewed_at ? " · " + fmt(r.reviewed_at) : ""), "moderation-reviewed-by"));
    const a = el("div", null, "moderation-actions");
    a.append(btn("👤 Prévia do denunciado", () => profile(r.target)));
    if (r.reporter && r.reporter !== r.target) a.append(btn("👤 Prévia do autor", () => profile(r.reporter)));
    if (r.status === "open") a.append(btn("Marcar em análise", () => act({ t: "moderation_action", id: r.id, action: "review" }, "Denúncia #" + r.id + " marcada em análise")));
    if (has("mod") && !closed) [["10 min", "mute_10m"], ["1 hora", "mute_1h"], ["24 h", "mute_24h"]].forEach(([l, k]) =>
      a.append(btn("Silenciar " + l, () => { if (confirm("Silenciar @" + r.target + " por " + l + "?")) act({ t: "moderation_action", id: r.id, action: k }, "@" + r.target + " silenciado por " + l + " (#" + r.id + ")"); }, k === "mute_24h" ? "moderation-warn" : "moderation-secondary")));
    if (!closed) { a.append(btn("Encerrar", () => act({ t: "moderation_action", id: r.id, action: "close" }, "Denúncia #" + r.id + " encerrada")), btn("Descartar", () => act({ t: "moderation_action", id: r.id, action: "dismiss" }, "Denúncia #" + r.id + " descartada"))); }
    a.append(btn("⧉ Copiar resumo", () => copy("#" + r.id + " · @" + r.target + " · " + (CAT[r.category] || "") + " · " + (STATUS[r.status] || "") + "\nPor " + r.reporter + " em " + fmt(r.created_at) + "\n" + r.details, "Resumo copiado.")));
    body.append(a); card.append(body);
    return card;
  }
  function renderReports() {
    const box = $("admReportList"); if (!box) return;
    const list = visibleReports(), rep = repeats(); box.textContent = "";
    list.forEach((r) => box.append(reportCard(r, rep)));
    $("admReportsEmpty").hidden = list.length > 0;
    $("admBulk").hidden = !has("admin") || !list.some((r) => r.status !== "resolved" && r.status !== "dismissed");
    updateBulk();
  }
  function updateBulk() {
    const ids = visibleReports().filter((r) => r.status !== "resolved" && r.status !== "dismissed").map((r) => r.id);
    S.sel.forEach((id) => { if (!ids.includes(id)) S.sel.delete(id); });
    $("admSelCount").textContent = S.sel.size + (S.sel.size === 1 ? " selecionada" : " selecionadas");
    $("admSelAll").checked = ids.length > 0 && ids.every((id) => S.sel.has(id));
    document.querySelectorAll("#admBulk [data-bulk]").forEach((b) => { b.disabled = !S.sel.size; });
  }
  function bulk(action) {
    const ids = [...S.sel]; if (!ids.length) return;
    const names = { review: "marcar em análise", close: "encerrar", dismiss: "descartar" };
    if (!confirm("Deseja " + names[action] + " " + ids.length + " denúncia(s)?")) return;
    ids.forEach((id) => send({ t: "moderation_action", id, action }));
    log("Em lote: " + names[action] + " " + ids.length + " denúncia(s)");
    S.sel.clear(); setTimeout(refresh, 600);
  }

  /* ── Silenciamentos ── */
  function remain(until) {
    const s = Math.max(0, Math.floor(until - Date.now() / 1000)); if (!s) return "expirado";
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + "h " : "") + String(m).padStart(h ? 2 : 1, "0") + "m " + String(x).padStart(2, "0") + "s";
  }
  function renderMutes() {
    const box = $("admMutes"); if (!box) return; box.textContent = "";
    const list = [...S.mutes].sort((a, b) => a.muted_until - b.muted_until);
    $("admMutesEmpty").hidden = list.length > 0;
    list.forEach((m) => {
      const item = el("div", null, "moderation-mute-item");
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = S.selMutes.has(m.nick);
      cb.setAttribute("aria-label", "Selecionar @" + m.nick);
      cb.addEventListener("change", () => { cb.checked ? S.selMutes.add(m.nick) : S.selMutes.delete(m.nick); $("admUnmuteSel").disabled = !S.selMutes.size; });
      const info = el("div"); info.append(userLink(m.nick));
      const rem = el("small"); rem.append("Termina em ", Object.assign(el("span", remain(m.muted_until), "adm-remaining"), { }), " · " + fmt(m.muted_until) + (m.reason ? " · " + m.reason : ""));
      rem.firstElementChild.dataset.until = m.muted_until; info.append(rem);
      if (m.by_nick) info.append(el("small", "Aplicado por @" + m.by_nick));
      const a = el("div", null, "moderation-mute-actions");
      a.append(btn("👤 Prévia", () => profile(m.nick)), btn("Remover", () => { if (confirm("Remover silenciamento de @" + m.nick + "?")) act({ t: "moderation_unmute", target: m.nick }, "Silenciamento de @" + m.nick + " removido"); }));
      item.append(cb, info, a); box.append(item);
    });
    $("admUnmuteSel").disabled = !S.selMutes.size;
  }

  /* ── Usuários e cargos (equipe: dev/mod/adm) ── */
  function statusChip(acc) {
    const st = acc.status || "active";
    if (st === "banned") return el("span", "Banido", "adm-status-chip is-banned");
    if (st === "muted") {
      const s = el("span", remain(acc.muted_until || 0), "adm-remaining");
      s.dataset.until = acc.muted_until || 0;
      const chip = el("span", null, "adm-status-chip is-muted");
      chip.append("Silenciado · ", s);
      return chip;
    }
    return el("span", "Ativo", "adm-status-chip is-active");
  }
  function coinChip(acc) {
    const chip = el("span", null, "adm-coins-chip");
    chip.innerHTML = '<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-coin"/></svg>';
    chip.append(el("b", Number(acc.coins || 0).toLocaleString("pt-BR")));
    chip.setAttribute("aria-label", Number(acc.coins || 0).toLocaleString("pt-BR") + " moedas");
    return chip;
  }
  function renderAccounts() {
    const box = $("admAccounts"); if (!box) return;
    const REAL_ROLES = ["dev", "admin", "mod", "user"];
    const cc = { all: S.accounts.length }; REAL_ROLES.forEach((r) => { cc[r] = S.accounts.filter((a) => (a.role || "user") === r).length; });
    const chips = $("admRoleChips"); chips.textContent = "";
    ["all", ...REAL_ROLES].forEach((k) => {
      const b = el("button", k === "all" ? "Todos" : ROLE[k][0], "moderation-chip"); b.type = "button"; b.setAttribute("aria-pressed", String(S.roleFilter === k)); b.append(el("em", String(cc[k])));
      b.addEventListener("click", () => { S.roleFilter = k; renderAccounts(); }); chips.append(b);
    });
    const q = S.accQ.trim().toLowerCase();
    const byNick = (a, b) => String(a.nick || "").localeCompare(String(b.nick || ""));
    const statusOrder = { banned: 0, muted: 1, active: 2 };
    const list = S.accounts.filter((a) => (S.roleFilter === "all" || (a.role || "user") === S.roleFilter) &&
        (!q || String(a.nick || "").toLowerCase().includes(q) || String(a.display_name || "").toLowerCase().includes(q)))
      .sort((a, b) => {
        switch (S.accSort) {
          case "nick": return byNick(a, b);
          case "coins_desc": return (Number(b.coins || 0) - Number(a.coins || 0)) || byNick(a, b);
          case "coins_asc": return (Number(a.coins || 0) - Number(b.coins || 0)) || byNick(a, b);
          case "created_desc": return (Number(b.created_at || 0) - Number(a.created_at || 0)) || byNick(a, b);
          case "created_asc": return (Number(a.created_at || 0) - Number(b.created_at || 0)) || byNick(a, b);
          case "status": return ((statusOrder[a.status || "active"] ?? 2) - (statusOrder[b.status || "active"] ?? 2)) || byNick(a, b);
          default: return ((BACKEND_RANK[b.role || "user"] ?? 0) - (BACKEND_RANK[a.role || "user"] ?? 0)) || byNick(a, b);
        }
      });
    box.textContent = ""; $("admAccEmpty").hidden = list.length > 0;
    const me = window.Society?.self?.();
    list.forEach((acc) => {
      const isSelf = acc.nick === me;
      const row = el("article", null, "moderation-role-item adm-account" + (isSelf ? " is-self" : ""));
      const idWrap = el("div", null, "adm-account-id");
      idWrap.append(profileAvatar(acc, "adm-profile-result-avatar adm-account-avatar"));
      const avatarNode = idWrap.firstElementChild;
      if (!acc.avatar && !acc.avatar_url && !S.profileCache.has(String(acc.nick || "").toLowerCase())) {
        fetch("/api/users/" + encodeURIComponent(acc.nick), { headers: { Accept: "application/json" } }).then((response) => response.ok ? response.json() : null).then((data) => {
          const profile = data && data.profile;
          if (!profile || !avatarNode.isConnected) return;
          S.profileCache.set(String(acc.nick).toLowerCase(), profile);
          const hydrated = { ...acc, ...profile };
          avatarNode.replaceWith(profileAvatar(hydrated, "adm-profile-result-avatar adm-account-avatar"));
        }).catch(() => {});
      }
      const copyBox = el("div", null, "adm-account-copy");
      const accName = el("b", acc.display_name || acc.nick, "adm-account-name");
      if (window.RoleColors) window.RoleColors.apply(accName, acc);
      const accNameRow = el("span", null, "adm-profile-name-row");
      accNameRow.append(accName);
      const accBadge = verifiedBadge(acc);
      if (accBadge) accNameRow.append(accBadge);
      copyBox.append(accNameRow, userLink(acc.nick));
      const meta = el("div", null, "role-meta adm-account-meta");
      meta.append(statusChip(acc), coinChip(acc));
      if (acc.created_at) meta.append(el("small", "desde " + joinedLabel(Number(acc.created_at) * 1000)));
      meta.append(el("small", acc.google_linked ? "Google vinculado" : "Senha"));
      if (isSelf) meta.append(el("small", "Você"));
      copyBox.append(meta);
      idWrap.append(copyBox);

      const a = el("div", null, "moderation-role-actions adm-account-actions");
      a.append(btn("👤 Prévia", () => profile(acc.nick)));
      // Cargo: só admin/dev altera; dev só via SQL (espelho do backend).
      if (acc.role === "dev") {
        a.append(el("small", "Cargo DEV só muda via SQL no D1.", "adm-account-note"));
      } else if (canSetRole()) {
        const sel = document.createElement("select");
        sel.className = "adm-select adm-role-select";
        sel.setAttribute("aria-label", "Cargo de @" + acc.nick);
        ["user", "mod", "admin"].forEach((r) => sel.append(new Option(ROLE[r][0], r)));
        sel.value = ["user", "mod", "admin"].includes(acc.role) ? acc.role : "user";
        sel.disabled = isSelf;
        const save = btn("Salvar cargo", () => {
          const next = sel.value;
          if (!confirm("Alterar @" + acc.nick + " de " + (ROLE[acc.role || "user"] || ROLE.user)[0] + " para " + ROLE[next][0] + "?")) return;
          act({ t: "admin_role_set", nick: acc.nick, role: next }, "Cargo de @" + acc.nick + " → " + ROLE[next][0]); save.disabled = true;
        });
        const dis = () => { save.disabled = isSelf || sel.value === (acc.role || "user"); }; dis(); sel.addEventListener("change", dis);
        a.append(sel, save);
      } else {
        a.append(el("small", "Cargo: " + (ROLE[acc.role] || ROLE.user)[0] + " (só admin/dev altera)", "adm-account-note"));
      }
      // Moedas + ban: dev/mod/adm, respeitando a hierarquia do backend.
      if (isStaff() && canTargetUser(acc, me)) {
        if (acc.status === "banned") {
          a.append(el("small", "Banido não recebe moedas.", "adm-account-note"));
        } else {
          const amt = document.createElement("input");
          amt.type = "number"; amt.min = "1"; amt.step = "1"; amt.inputMode = "numeric";
          amt.placeholder = "Qtd. moedas"; amt.className = "adm-coin-amount";
          amt.setAttribute("aria-label", "Quantidade de moedas para @" + acc.nick);
          const note = document.createElement("input");
          note.type = "text"; note.maxLength = 200; note.placeholder = "Motivo (obrigatório)";
          note.className = "adm-coin-note";
          note.setAttribute("aria-label", "Motivo da concessão de moedas para @" + acc.nick);
          const give = btn("Dar moedas", () => {
            const amount = Number(amt.value);
            if (!Number.isInteger(amount) || amount <= 0) { msg("Informe uma quantidade de moedas maior que zero.", true); amt.focus(); return; }
            const reason = note.value.trim();
            if (reason.length < 3) { msg("Informe o motivo da concessão (mínimo 3 caracteres).", true); note.focus(); return; }
            if (!confirm("Conceder " + amount + " moedas a @" + acc.nick + "?\nMotivo: " + reason)) return;
            give.disabled = true;
            act({ t: "admin_coins_adjust", target_id: acc.id || acc.nick, amount, note: reason, idempotency_key: "ui-grant:" + acc.nick + ":" + Date.now() }, "Moedas concedidas a @" + acc.nick);
          });
          a.append(amt, note, give);
        }
        if (acc.status === "banned") {
          a.append(btn("Desbanir", () => { if (confirm("Desbanir @" + acc.nick + "?")) act({ t: "admin_user_action", action: "unban", target_id: acc.id || acc.nick }, "@" + acc.nick + " desbanido"); }));
        } else {
          if (acc.status === "muted") a.append(btn("Remover silêncio", () => { if (confirm("Remover o silenciamento de @" + acc.nick + "?")) act({ t: "admin_user_action", action: "unban", target_id: acc.id || acc.nick }, "Silêncio de @" + acc.nick + " removido"); }));
          a.append(btn("Banir", () => { if (confirm("Banir @" + acc.nick + "? A sessão da pessoa é encerrada na hora.")) act({ t: "admin_user_action", action: "ban", target_id: acc.id || acc.nick }, "@" + acc.nick + " banido"); }, "moderation-warn"));
        }
      }
      if (canSetRole()) {
        a.append(btn("🏅 Fundador", async () => {
          if (!confirm("Conceder o título Fundador a @" + acc.nick + "?")) return;
          try {
            await window.SocietyApi.api("/api/mod/action", { method: "POST", body: { action: "grant_title", target_type: "user", target_id: acc.id || acc.nick, title_key: "fundador" } });
            log("Título Fundador concedido a @" + acc.nick);
          } catch (err) { log("Falha ao conceder Fundador: " + err.message, true); }
        }));
      }
      row.append(idWrap, a); box.append(row);
    });
  }

  /* ── Loja: itens (dev/adm cadastram, mod visualiza) e pedidos ── */
  const SHOP_SLOT_LABEL = { frame: "Moldura", banner: "Banner", title: "Título", badge: "Emblema/Selo", membership: "Membro", pass: "Passe", skin: "Skin", diamonds: "Diamantes" };
  const GAME_SHOP_IMAGES = { "membro-estrela": "starlight", "passe-semanal": "weekly-pass", "passe-mensal": "monthly-pass", "skin-epica": "skin", "diamantes-86": "diamonds" };
  const canManageShop = () => canSetRole();
  function shopItemVisual(item) {
    const box = el("span", null, "adm-shop-item-visual");
    const imageUrl = item.image_url || (GAME_SHOP_IMAGES[item.slug] ? "/img/assets/shop/" + GAME_SHOP_IMAGES[item.slug] + ".webp" : "");
    if (imageUrl) {
      const img = document.createElement("img");
      img.src = imageUrl; img.alt = item.name || ""; img.title = item.name || ""; img.loading = "lazy";
      img.onerror = () => { box.textContent = item.name || "Imagem indisponível"; };
      box.append(img);
    } else box.textContent = item.name || "Imagem indisponível";
    return box;
  }
  function resetShopForm() {
    const f = $("admShopForm"); if (!f) return;
    $("admShopId").value = "";
    ["admShopName", "admShopSlug", "admShopDesc", "admShopIcon", "admShopImage", "admShopPrice", "admShopStock"].forEach((id) => { const n = $(id); if (n) n.value = ""; });
    $("admShopType").value = "game";
    $("admShopSlot").value = "pass";
    $("admShopActive").checked = true;
    const m = $("admShopFormMsg"); if (m) m.textContent = "";
    S.shopEditingId = null;
    const save = $("admShopSave"); if (save) save.textContent = "Salvar item";
  }
  function fillShopForm(item) {
    resetShopForm();
    $("admShopId").value = item.id || "";
    S.shopEditingId = item.id || null;
    $("admShopName").value = item.name || "";
    $("admShopSlug").value = item.slug || "";
    $("admShopDesc").value = item.description || "";
    $("admShopType").value = item.item_type || "cosmetic";
    $("admShopSlot").value = item.slot || "pass";
    $("admShopPrice").value = item.price_coins != null ? item.price_coins : "";
    $("admShopStock").value = item.stock == null ? "" : item.stock;
    $("admShopIcon").value = item.icon || "";
    $("admShopImage").value = item.image_url || "";
    $("admShopActive").checked = item.active !== false;
    const save = $("admShopSave"); if (save) save.textContent = "Salvar alterações";
    const f = $("admShopForm"); if (f) f.hidden = false;
    $("admShopName").focus();
  }
  function renderShopItems() {
    const box = $("admShopItems"); if (!box) return;
    const manage = canManageShop();
    const newBtn = $("admShopNew"); if (newBtn) newBtn.hidden = !manage;
    box.textContent = "";
    const empty = $("admShopItemsEmpty"); if (empty) empty.hidden = S.shopItems.length > 0;
    S.shopItems.forEach((item) => {
      const card = el("article", null, "adm-shop-item" + (item.active ? "" : " is-inactive"));
      const top = el("div", null, "adm-shop-item-top");
      top.append(shopItemVisual(item));
      const copyBox = el("div", null, "adm-shop-item-copy");
      copyBox.append(el("b", item.name, "adm-shop-item-name"), el("small", (SHOP_SLOT_LABEL[item.slot] || item.slot) + " · " + item.slug, "adm-shop-item-sub"));
      if (item.description) copyBox.append(el("p", item.description, "adm-shop-item-desc"));
      top.append(copyBox);
      const price = el("div", null, "adm-shop-item-price");
      price.innerHTML = '<svg class="ico" aria-hidden="true" focusable="false"><use href="#i-coin"/></svg>';
      price.append(el("b", Number(item.price_coins || 0).toLocaleString("pt-BR")), el("small", item.item_type === "game" ? "item do jogo · entrega manual" : "cosmético equipável"));
      top.append(price);
      card.append(top);
      const meta = el("div", null, "adm-shop-item-meta");
      meta.append(el("span", item.active ? "Ativo" : "Inativo", "adm-status-chip " + (item.active ? "is-active" : "is-banned")));
      meta.append(el("span", item.stock == null ? "Estoque: ilimitado" : (item.stock <= 0 ? "Esgotado" : "Estoque: " + item.stock), "adm-shop-stock" + (item.stock != null && item.stock <= 0 ? " is-out" : "")));
      card.append(meta);
      if (manage) {
        const a = el("div", null, "adm-shop-item-actions");
        a.append(btn("Editar", () => fillShopForm(item)));
        a.append(btn(item.active ? "Desativar" : "Ativar", () => act({ t: "mod_shop_item_update", id: item.id, item: { active: item.active ? 0 : 1 } }, "Item " + (item.active ? "desativado" : "ativado") + ": " + item.name)));
        a.append(btn("Excluir", () => { if (confirm("Excluir o item \"" + item.name + "\"?\n\nPedidos já feitos continuam registrados (nome/preço), mas posse/equipamento somem.")) act({ t: "mod_shop_item_delete", id: item.id }, "Item excluído: " + item.name); }, "moderation-warn"));
        card.append(a);
      }
      box.append(card);
    });
  }
  function renderShopOrders() {
    const box = $("admShopOrders"); if (!box) return;
    const pending = S.shopOrders.filter((o) => o.status === "pending").length;
    const cnt = $("admShopOrdersCount"); if (cnt) cnt.textContent = pending ? "· " + pending + " pendente(s)" : "";
    const list = S.shopOrders.filter((o) => S.shopOrderFilter === "all" || o.status === S.shopOrderFilter);
    box.textContent = "";
    const empty = $("admShopOrdersEmpty"); if (empty) empty.hidden = list.length > 0;
    list.forEach((order) => {
      const card = el("article", null, "adm-shop-order");
      const head = el("div", null, "adm-shop-order-head");
      const who = el("div", null, "adm-shop-order-who");
      who.append(el("b", order.item_name), userLink(order.buyer_nick || "?"));
      head.append(who, el("span", order.status === "pending" ? "Pendente" : "Entregue", "adm-status-chip " + (order.status === "pending" ? "is-muted" : "is-active")));
      card.append(head);
      card.append(el("p", Number(order.price_coins || 0).toLocaleString("pt-BR") + " moedas · pedido em " + fmt(order.created_at), "adm-shop-order-meta"));
      if (order.status === "delivered") {
        card.append(el("p", "Entregue por @" + (order.delivered_by_nick || "?") + " em " + fmt(order.delivered_at) + (order.delivery_note ? " · " + order.delivery_note : ""), "adm-shop-order-meta"));
      } else if (isStaff()) {
        const note = document.createElement("input");
        note.type = "text"; note.maxLength = 300; note.placeholder = "Nota da entrega (opcional)";
        note.className = "adm-coin-note adm-shop-order-note";
        note.setAttribute("aria-label", "Nota da entrega do pedido de " + order.item_name);
        const deliver = btn("Marcar entregue", () => {
          if (!confirm("Marcar como entregue?\n" + order.item_name + " para @" + order.buyer_nick)) return;
          deliver.disabled = true;
          act({ t: "mod_shop_order_deliver", id: order.id, note: note.value.trim() }, "Pedido entregue: " + order.item_name);
        });
        const a = el("div", null, "adm-shop-order-actions");
        a.append(note, deliver);
        card.append(a);
      }
      box.append(card);
    });
  }
  function refreshShop() {
    if (!isStaff()) return;
    send({ t: "mod_shop_items_list" });
    send({ t: "mod_shop_orders_list" });
  }

  function renderLog() {
    const ul = $("admLog"); if (!ul) return; ul.textContent = "";
    $("admLogEmpty").hidden = S.log.length > 0;
    S.log.forEach((e) => { const li = el("li", null, e.err ? "is-error" : ""); li.append(el("time", new Intl.DateTimeFormat("pt-BR", { timeStyle: "medium" }).format(new Date(e.ts * 1000))), el("span", e.text)); ul.append(li); });
  }
  const renderAll = () => { renderAccess(); renderStats(); renderChips(); renderReports(); renderMutes(); renderAccounts(); renderShopItems(); renderShopOrders(); renderLog(); renderPendingBuilds(); };

  function refresh() {
    if (has("admin")) send({ t: "moderation_list" });
    if (isStaff()) send({ t: "admin_roles_list" });
    refreshShop();
  }

  /* ── Eventos ── */
  function onMessage(m) {
    if (m.t === "moderation_data") { S.reports = m.reports || []; S.mutes = m.mutes || []; renderStats(); renderChips(); renderReports(); renderMutes(); renderProfileShortcuts(); }
    else if (m.t === "admin_roles") { S.accounts = m.list || []; renderStats(); renderAccounts(); }
    else if (m.t === "mod_shop_items") { S.shopItems = m.items || []; renderShopItems(); }
    else if (m.t === "mod_shop_orders") { S.shopOrders = m.orders || []; renderShopOrders(); }
    else if (/_saved$/.test(m.t)) { msg(m.m, false); log(m.m || "Ação concluída"); setTimeout(refresh, 400); }
    else if (/_error$/.test(m.t)) { msg(m.m, true); log(m.m || "Erro", true); }
  }
  function renderPendingBuilds() {
    const box = $("admPendingBuilds"), empty = $("admPendingBuildsEmpty");
    if (!box) return;
    box.replaceChildren();
    const list = Array.isArray(S.pendingBuilds) ? S.pendingBuilds : [];
    if (empty) empty.hidden = list.length > 0;
    list.forEach((raw) => {
      const author = raw.author && typeof raw.author === "object" ? raw.author : {};
      const item = { ...raw, author: author.nick || raw.author_nick || raw.author || "equipe",
        author_display_name: author.display_name || author.nick || raw.author_display_name,
        author_role: author.role || raw.author_role, author_avatar_url: author.avatar_url || raw.author_avatar_url,
        author_avatar_focal_x: author.avatar_focal_x ?? raw.author_avatar_focal_x,
        author_avatar_focal_y: author.avatar_focal_y ?? raw.author_avatar_focal_y,
        author_avatar_zoom: author.avatar_zoom ?? raw.author_avatar_zoom,
        helpful: Number(raw.likes_count || 0), not_helpful: Number(raw.dislikes_count || 0),
        my_vote: Number(raw.my_vote || 0), vote_supports_negative: raw.vote_supports_negative !== false };
      const card = typeof window.createBuildRow === "function" ? window.createBuildRow(item, "all") : el("article", item.hero + " · " + item.lane + " · " + item.patch, "moderation-role-item");
      card.classList.add("adm-pending-build-card");
      const actions = el("div", null, "adm-pending-build-actions"), status = el("small", "", "adm-pending-build-status");
      [["Aprovar", "approve", "primary-btn"], ["Rejeitar", "reject", "ghost-btn danger"]].forEach(([label, action, cls]) => {
        let button;
        button = btn(label, async () => {
          button.disabled = true; status.textContent = "Salvando…";
          try {
            const response = await fetch("/api/mod/action", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, target_type: "build", target_id: item.id }) });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || "Não foi possível atualizar a build.");
            S.pendingBuilds = S.pendingBuilds.filter((b) => b.id !== item.id);
            renderPendingBuilds(); renderStats();
          } catch (error) { status.textContent = error.message; button.disabled = false; }
        }, cls);
        actions.append(button);
      });
      actions.append(status); card.append(actions); box.append(card);
    });
  }
  window.addEventListener("society:mod-queue", (event) => {
    const data = event.detail || {};
    S.pendingBuilds = data.pending_builds || [];
    S.pendingStreamers = data.pending_streamers || [];
    renderPendingBuilds(); renderStats();
  });
  function onShow() {
    S.role = window.Society?.role?.() || "user";
    renderAll(); renderProfileShortcuts(); refresh();
  }
  function bind() {
    const root = $("admRoot"); if (!root || root.dataset.bound) return; root.dataset.bound = "1";
    $("admRefresh").onclick = $("admAccRefresh").onclick = () => { refresh(); msg("Atualizando…"); };
    $("admCat").append(new Option("Todas as categorias", "")); Object.entries(CAT).forEach(([k, v]) => $("admCat").append(new Option(v, k)));
    $("admCat").onchange = (e) => { S.cat = e.target.value; renderReports(); };
    $("admSort").onchange = (e) => { S.sort = e.target.value; renderReports(); };
    let t = 0; $("admSearch").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value; renderReports(); }, 120); });
    $("admSelAll").onchange = (e) => { visibleReports().filter((r) => r.status !== "resolved" && r.status !== "dismissed").forEach((r) => e.target.checked ? S.sel.add(r.id) : S.sel.delete(r.id)); renderReports(); };
    root.querySelectorAll("[data-bulk]").forEach((b) => { b.onclick = () => bulk(b.dataset.bulk); });
    $("admUnmuteSel").onclick = () => { const n = [...S.selMutes]; if (!n.length || !confirm("Remover o silenciamento de " + n.length + " jogador(es)?")) return; n.forEach((nick) => send({ t: "moderation_unmute", target: nick })); log("Em lote: " + n.length + " silenciamento(s) removido(s)"); S.selMutes.clear(); setTimeout(refresh, 600); };
    $("admAccSearch").addEventListener("input", (e) => { S.accQ = e.target.value; renderAccounts(); });
    $("admAccSort").onchange = (e) => { S.accSort = e.target.value; renderAccounts(); };
    const shopNew = $("admShopNew");
    if (shopNew) shopNew.onclick = () => { resetShopForm(); const f = $("admShopForm"); if (f) f.hidden = false; $("admShopName").focus(); };
    const shopCancel = $("admShopCancel");
    if (shopCancel) shopCancel.onclick = () => { const f = $("admShopForm"); if (f) f.hidden = true; resetShopForm(); };
    const shopType = $("admShopType");
    if (shopType) shopType.onchange = () => {
      const gameSlots = ["membership", "pass", "skin", "diamonds"];
      const cur = $("admShopSlot").value;
      if (shopType.value === "cosmetic" && gameSlots.includes(cur)) $("admShopSlot").value = "frame";
      if (shopType.value === "game" && !gameSlots.includes(cur)) $("admShopSlot").value = "pass";
    };
    const shopForm = $("admShopForm");
    if (shopForm) shopForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const formMsg = (t, err) => { const n = $("admShopFormMsg"); if (n) { n.textContent = t || ""; n.classList.toggle("is-error", Boolean(err)); } };
      const name = $("admShopName").value.trim();
      const price = Number($("admShopPrice").value);
      if (!name) { formMsg("Informe o nome do item.", true); return; }
      if (!Number.isInteger(price) || price < 0) { formMsg("Informe um preço válido em moedas.", true); return; }
      const stockRaw = $("admShopStock").value.trim();
      const stock = stockRaw === "" ? null : Number(stockRaw);
      if (stock !== null && (!Number.isInteger(stock) || stock < 0)) { formMsg("Estoque inválido (número ≥ 0 ou vazio para ilimitado).", true); return; }
      const item = {
        name,
        slug: $("admShopSlug").value.trim(),
        description: $("admShopDesc").value.trim(),
        item_type: $("admShopType").value,
        slot: $("admShopSlot").value,
        price_coins: price,
        css_class: "",
        icon: $("admShopIcon").value.trim(),
        image_url: $("admShopImage").value.trim(),
        stock,
        active: $("admShopActive").checked ? 1 : 0,
      };
      const id = S.shopEditingId || $("admShopId").value;
      if (id) act({ t: "mod_shop_item_update", id, item }, "Item atualizado: " + name);
      else act({ t: "mod_shop_item_create", item }, "Item cadastrado: " + name);
      shopForm.hidden = true;
      resetShopForm();
    });
    const shopRefresh = $("admShopRefresh");
    if (shopRefresh) shopRefresh.onclick = () => { refreshShop(); msg("Atualizando loja…"); };
    const orderFilter = $("admShopOrderFilter");
    if (orderFilter) orderFilter.onchange = (e) => { S.shopOrderFilter = e.target.value; renderShopOrders(); };
    const profileSearch = $("admProfileSearch");
    if (profileSearch) {
      let timer = 0;
      profileSearch.addEventListener("input", (e) => {
        clearTimeout(timer);
        timer = setTimeout(() => { S.profileQ = e.target.value; searchProfiles(S.profileQ); }, 250);
      });
    }
    const profileDialog = $("admProfileDialog");
    if (profileDialog) {
      profileDialog.addEventListener("click", (e) => { if (e.target === profileDialog) profileDialog.close(); });
      profileDialog.addEventListener("close", () => { S.previewNick = ""; });
    }
    $("admLogClear").onclick = () => { S.log = []; renderLog(); };
    const copaSave = $("admCopaSave");
    if (copaSave && !copaSave._bound) {
      copaSave._bound = true;
      window.SocietyApi?.api?.("/api/copa").then((d) => {
        if ($("admCopaInscritas")) $("admCopaInscritas").value = d.inscritas;
        if ($("admCopaTotal")) $("admCopaTotal").value = d.total;
      }).catch(() => {});
      copaSave.onclick = async () => {
        const msgEl = $("admCopaMsg");
        const inscritas = Number($("admCopaInscritas")?.value);
        const total = Number($("admCopaTotal")?.value);
        try {
          const d = await window.SocietyApi.api("/api/admin/copa-settings", { method: "POST", body: { inscritas, total } });
          if (msgEl) { msgEl.textContent = "Vagas atualizadas: " + d.inscritas + "/" + d.total + " equipes."; msgEl.classList.remove("is-error"); }
          if (window.SocietyCopa?.apply) window.SocietyCopa.apply();
        } catch (err) {
          if (msgEl) { msgEl.textContent = err.message || "Não foi possível salvar."; msgEl.classList.add("is-error"); }
        }
      };
    }
    $("admAuto").onchange = (e) => { clearInterval(S.timer); if (e.target.checked) S.timer = setInterval(() => { if ($("tab-admin")?.classList.contains("on")) refresh(); }, 30000); };
    $("admExportReports").onclick = () => csv([["id", "status", "categoria", "denunciado", "denunciante", "data", "detalhes", "revisado_por"], ...visibleReports().map((r) => [r.id, r.status, CAT[r.category] || r.category, r.target, r.reporter, new Date(r.created_at * 1000).toISOString(), r.details, r.reviewed_by || ""])], "denuncias.csv");
    $("admExportAcc").onclick = () => csv([["nick", "nome", "cargo", "moedas", "status", "desde", "google"], ...S.accounts.map((a) => [a.nick, a.display_name || "", a.role, Number(a.coins || 0), a.status || "", a.created_at ? new Date(Number(a.created_at) * 1000).toISOString() : "", a.google_linked ? "sim" : "nao"])], "contas.csv");
    setInterval(() => document.querySelectorAll(".adm-remaining").forEach((n) => { n.textContent = remain(Number(n.dataset.until)); }), 1000);
  }

  window.AdminPanel = { onMessage, onShow, bind };
  window.addEventListener("society:admin", (e) => { bind(); S.role = window.Society?.role?.() || S.role; onMessage(e.detail || {}); });
  window.addEventListener("society:tab", (e) => { if (e.detail === "admin") { bind(); onShow(); } });
  window.addEventListener("society:pview", (e) => {
    const m = e.detail || {};
    if (!m.nick || !m.p) return;
    const key = String(m.nick).toLowerCase();
    S.profileCache.set(key, m.p);
    while (S.profileCache.size > 16) S.profileCache.delete(S.profileCache.keys().next().value);
    if (S.previewNick === key) renderProfilePreview(m.p, key, false);
  });

  // Auto-inicialização: a view admin.html é injetada por innerHTML DEPOIS do carregamento,
  // então desenhamos assim que #admRoot aparecer (não dependemos de nenhum evento anterior).
  function boot() {
    const root = $("admRoot");
    if (!root || root.dataset.rendered) return;
    root.dataset.rendered = "1";
    let anchor = $("admMessage");
    ["admSummarySection", "admReportsSection", "admBuildsSection", "admStreamersSection", "admMutesSection", "admAccountsSection", "admProfileSection"].forEach((id) => {
      const section = $(id); if (section && anchor && section !== anchor) { root.insertBefore(section, anchor.nextSibling); anchor = section; }
    });
    bind();
    onShow();
  }
  new MutationObserver(boot).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("society-app-ready", () => { boot(); if ($("admRoot")) onShow(); });
  boot();
})();
