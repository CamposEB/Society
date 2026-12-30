/* Society MLBB — melhoria inspirada no MLBB Hub (UX), sem copiar marca/textos/assets.
   Aditivo: injeta seções na home existente, sem alterar o frontend aprovado. */
(function () {
  "use strict";

  var MILESTONES = [
    { at: 120, name: "Turtle", tip: "Primeira Turtle: chegue com jungle, roam e mid por perto." },
    { at: 240, name: "Turtle", tip: "Janela de Turtle: limpe a wave antes de rotacionar." },
    { at: 360, name: "Turtle", tip: "Última janela forte de Turtle antes do Lord." },
    { at: 480, name: "Lord", tip: "Lord nasce: visão no rio e waves empurradas antes de começar." },
    { at: 720, name: "Lord aprimorado", tip: "Lord fica mais forte: não inicie sem vantagem ou visão." },
    { at: 1080, name: "Lord evoluído", tip: "Lord evoluído decide o jogo: priorize visão e não lute sozinho." }
  ];

  function parseTime(value) {
    var m = String(value || "").trim().match(/^(\d{1,2}):([0-5]\d)$/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }
  function fmt(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ":" + String(s).padStart(2, "0");
  }
  function nextObjectives(nowSec) {
    return MILESTONES.filter(function (x) { return x.at > nowSec; })
      .map(function (x) { return { name: x.name, at: x.at, inSec: x.at - nowSec, tip: x.tip }; });
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseTime: parseTime, fmt: fmt, nextObjectives: nextObjectives, MILESTONES: MILESTONES };
  }
  if (typeof document === "undefined") return;

  function go(tabName) {
    if (window.Society && typeof window.Society.tab === "function") { window.Society.tab(tabName); return; }
    var btn = document.querySelector('#nav button[data-t="' + tabName + '"], #mobileNav button[data-t="' + tabName + '"]');
    if (btn) btn.click();
  }

  function build() {
    var home = document.querySelector(".home-page");
    if (!home || home.querySelector(".hub-decision")) return false;
    var hero = home.querySelector(".home-hero");
    if (!hero) return false;

    /* Busca de herói em destaque no hero (reaproveita a busca global) */
    var copy = hero.querySelector(".home-hero-copy") || hero;
    var form = document.createElement("form");
    form.className = "hub-hero-search";
    form.innerHTML = '<label class="hub-sr" for="hubHeroSearch">Buscar herói</label>' +
      '<input id="hubHeroSearch" type="search" placeholder="Buscar herói, build ou counter…" autocomplete="off">' +
      '<button type="submit">Buscar</button>';
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = form.querySelector("input").value.trim();
      if (!q) { go("heroes"); return; }
      if (window.SocietyPalette && typeof window.SocietyPalette.open === "function") window.SocietyPalette.open(q);
      else if (window.Society && typeof window.Society.searchBuilds === "function") window.Society.searchBuilds(q);
      else go("heroes");
    });
    var heroActions = copy.querySelector(".home-hero-actions");
    if (heroActions) copy.insertBefore(form, heroActions); else copy.appendChild(form);
    // Sem selo de patch/data na home: a meta é da comunidade e os votos
    // aparecem nas próprias indicações (tier list), não num aviso no hero.

    /* Barra de decisão rápida */
    var bar = document.createElement("nav");
    bar.className = "hub-decision";
    bar.setAttribute("aria-label", "Decisão rápida");
    var decisionItems = [
      ["Heróis", "heroes", "Rotas e counters"],
      ["Montar build", "builds", "Itens e emblemas"],
      ["Ranking", "ranking", "Vitórias e MVPs"],
      ["Tier List", "tierlist", "Meta por rota"]
    ];
    var copaPhase = (window.SocietyCopa && window.SocietyCopa.phase) ? window.SocietyCopa.phase()
      : (Date.now() <= Date.parse('2027-01-06T02:59:59Z') ? 'open' : 'closed');
    if (copaPhase === 'open') decisionItems.unshift(["Copa do Infinito", "copa", "Inscreva sua equipe"]);
    var DECISION_ICONS = {
      copa: '<use href="#i-trophy"/>',
      heroes: '<path d="M3 3l4 1 11 12-2 2L4 7zM14 19l5-5m-2 3 4 4M14 8l3-4 4-1-1 4-4 4M9 14l-4 4m0-4 5 5m-3-2-4 4"/>',
      builds: '<path d="M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5"/><path fill="currentColor" stroke="none" d="m12 5 4 2-4 2-4-2z"/>',
      ranking: '<use href="#i-flame"/>',
      tierlist: '<use href="#i-chart"/>'
    };
    decisionItems.forEach(function (item) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "hub-decision-card" + (item[1] === "copa" ? " is-copa" : "");
      b.innerHTML = '<span class="hub-decision-icon" aria-hidden="true"><svg viewBox="0 0 24 24" class="ico" aria-hidden="true" focusable="false">' + DECISION_ICONS[item[1]] + '</svg></span>'
        + '<span class="hub-decision-copy"><b></b><small></small></span>'
        + '<span class="hub-decision-arrow" aria-hidden="true">›</span>'
        + (item[1] === "copa" ? '<span class="hub-decision-badge">Últimas vagas</span>' : "");
      b.querySelector("b").textContent = item[0];
      b.querySelector("small").textContent = item[2];
      b.addEventListener("click", function () { go(item[1]); });
      bar.appendChild(b);
    });
    hero.after(bar);
    var reiBanner = document.createElement("a");
    reiBanner.className = "rei-banner";
    reiBanner.href = "https://www.reidoscoins.com.br/?tracking=6963c2293ed38";
    reiBanner.target = "_blank";
    reiBanner.rel = "noopener noreferrer sponsored";
    reiBanner.setAttribute("aria-label", "Rei dos Coins — recarregar diamantes (parceiro)");
    reiBanner.innerHTML = '<span class="rei-banner-icon" aria-hidden="true"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#ebc76c" d="M14 6h20l8 10-18 26L6 16z"/><path fill="#f5d98b" d="M14 6h20l-4 10H10z"/><path fill="#b8912f" d="M6 16h36L24 42z"/><path stroke="#17120a" stroke-width="2" fill="none" d="M10 16h28M18 6l6 36M30 6L24 42"/></svg></span>'
      + '<span class="rei-banner-copy"><b>Vai recarregar seus diamantes?</b><small>Apoie os campeonatos da Society com sua recarga pela Rei dos Coins.</small></span>'
      + '<span class="rei-banner-cta">Recarregar diamantes ›</span>';
    bar.after(reiBanner);
    reiBanner.after(home.querySelector(".quick-wr"));

    /* Timer de objetivos */
    var timer = document.createElement("section");
    timer.className = "hub-timer home-section";
    timer.innerHTML = '<header class="home-section-heading"><div>' +
      '<p class="home-eyebrow">TIMER DE OBJETIVOS</p>' +
      '<h3>Qual é o próximo objetivo?</h3>' +
      '<p class="home-section-sub">Informe o tempo da partida e veja Turtle, Lord e Lord evoluído.</p></div></header>' +
      '<form class="hub-timer-form"><label>Tempo de jogo <input name="t" inputmode="text" autocomplete="off" placeholder="mm:ss" value="01:30" aria-label="Tempo de jogo em minutos e segundos (mm:ss)"></label>' +
      '<button type="submit">Calcular</button></form><div class="hub-timer-out" aria-live="polite"></div>';
    home.querySelector(".quick-wr").after(timer);
    var out = timer.querySelector(".hub-timer-out");
    function render() {
      var sec = parseTime(timer.querySelector("input").value);
      if (sec === null) { out.innerHTML = '<p class="hub-timer-empty">Use o formato mm:ss, por exemplo 07:30.</p>'; return; }
      var next = nextObjectives(sec).slice(0, 3);
      if (!next.length) { out.innerHTML = '<p class="hub-timer-empty">Depois do Lord evoluído, jogue pela visão e pelo próximo Lord.</p>'; return; }
      out.innerHTML = "";
      next.forEach(function (x, i) {
        var card = document.createElement("article");
        card.className = "hub-obj" + (i === 0 ? " is-next" : "");
        card.innerHTML = "<span></span><b></b><small></small>";
        card.querySelector("span").textContent = fmt(x.at);
        card.querySelector("b").textContent = x.name + " em " + fmt(x.inSec);
        card.querySelector("small").textContent = x.tip;
        out.appendChild(card);
      });
    }
    timer.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); render(); });
    timer.querySelector("input").addEventListener("input", render);
    render();

    /* FAQ curta */
    var faq = document.createElement("section");
    faq.className = "hub-faq home-section";
    faq.innerHTML = '<header class="home-section-heading"><div><p class="home-eyebrow">PERGUNTAS RÁPIDAS</p>' +
      '<h3>Sobre a Society</h3></div></header>';
    [
      ["É grátis?", "Sim. Meta, heróis, builds e ferramentas são abertos para consultar."],
      ["Preciso de conta?", "Para publicar build, votar, sugerir meta e responder o quiz, sim."],
      ["Como ganho moedas?", "Após 7 dias de conta, ganhe por partidas oficiais validadas, builds aprovadas, quiz perfeito, torneios e concessões da equipe. Confira o extrato no perfil."],
      ["De onde vem a meta?", "Das indicações e votos da comunidade — não são dados oficiais nem estatísticas inventadas."],
      ["É oficial?", "Não. A Society é um projeto independente, sem vínculo com a Moonton."]
    ].forEach(function (qa) {
      var d = document.createElement("details");
      var s = document.createElement("summary"); s.textContent = qa[0];
      var p = document.createElement("p"); p.textContent = qa[1];
      d.append(s, p); faq.appendChild(d);
    });
    var note = home.querySelector(".home-unofficial-note");
    if (note) note.before(faq); else home.appendChild(faq);
    return true;
  }

  if (!build()) {
    var obs = new MutationObserver(function () { if (build()) obs.disconnect(); });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function () { obs.disconnect(); }, 15000);
  }
})();
