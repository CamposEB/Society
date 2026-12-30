/* Tier List Season 43 — calculada dos dados oficiais (win/pick/ban).
   Dados gerados por scripts/export-tierlist.mjs; a tier da aba Meta
   (comunidade) é outra lista, separada. */
(function () {
  'use strict';
  var data = null;
  var state = { q: '', lane: '', role: '' };
  var TIER_ORDER = ['S', 'A', 'B', 'C', 'D'];

  function fmt(n, d) { return Number(n).toFixed(d == null ? 1 : d); }

  async function load() {
    if (data) return data;
    const r = await fetch('/data/tierlist.json');
    if (!r.ok) throw new Error('tier list indisponível');
    data = await r.json();
    return data;
  }

  function heroCard(h) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tier-hero';
    btn.setAttribute('aria-label', h.name + ' — abrir página do herói');
    const img = document.createElement('img');
    img.src = h.icon || '';
    img.alt = '';
    img.loading = 'lazy';
    const name = document.createElement('span'); name.className = 'tier-hero-name'; name.textContent = h.name;
    const win = document.createElement('span'); win.className = 'tier-hero-win'; win.textContent = fmt(h.win) + '%';
    const ban = document.createElement('span');
    ban.className = 'tier-hero-ban' + (h.ban > 15 ? ' is-high' : '');
    ban.textContent = fmt(h.ban) + '% ban';
    btn.append(img, name, win, ban);
    btn.addEventListener('click', () => {
      if (window.Society && typeof window.Society.openHero === 'function') window.Society.openHero(h.name, null, 'overview');
      else if (window.SocietyHero && window.SocietyHero.open) window.SocietyHero.open(h.name);
    });
    return btn;
  }

  function render() {
    const rowsEl = document.getElementById('tierlistRows');
    if (!rowsEl || !data) return;
    const q = state.q.trim().toLowerCase();
    const filtered = data.heroes.filter(h =>
      (!q || h.name.toLowerCase().includes(q))
      && (!state.lane || (h.lanes || []).includes(state.lane))
      && (!state.role || (h.roles || []).includes(state.role)));
    rowsEl.replaceChildren();
    for (const tier of TIER_ORDER) {
      const def = data.tiers[tier] || { label: tier, desc: '' };
      const list = filtered.filter(h => h.tier === tier);
      const row = document.createElement('section');
      row.className = 'tier-row tier-' + tier.toLowerCase();
      const side = document.createElement('div');
      side.className = 'tier-side';
      const letter = document.createElement('span'); letter.className = 'tier-letter'; letter.textContent = tier;
      const tname = document.createElement('span'); tname.className = 'tier-name'; tname.textContent = def.label;
      const tdesc = document.createElement('small'); tdesc.className = 'tier-desc'; tdesc.textContent = def.desc + ' · ' + list.length + ' heróis';
      side.append(letter, tname, tdesc);
      const grid = document.createElement('div');
      grid.className = 'tier-grid';
      if (!list.length) {
        const p = document.createElement('p');
        p.className = 'tier-empty';
        p.textContent = 'Nenhum herói neste filtro.';
        grid.appendChild(p);
      }
      list.forEach(h => grid.appendChild(heroCard(h)));
      row.append(side, grid);
      rowsEl.appendChild(row);
    }
    const countEl = document.getElementById('tierlistCount');
    if (countEl) countEl.textContent = filtered.length + ' heróis';
  }

  async function init() {
    const metaEl = document.getElementById('tierlistMeta');
    const summaryEl = document.getElementById('tierlistSummary');
    const sourceEl = document.getElementById('tierlistSource');
    try {
      await load();
      if (metaEl) metaEl.textContent = 'Patch ' + data.generated.patch + ' · dados de ' + data.generated.statsUpdated + ' · ' + data.generated.heroes + ' heróis ranqueados de S a D.';
      if (summaryEl && data.summary) {
        const topBans = data.summary.topBans.map(b => b.name + ' (' + fmt(b.ban) + '%)').join(', ');
        summaryEl.textContent = 'No topo da S: ' + data.summary.strongest.join(', ') + '. Maiores ban rates: ' + topBans + '.';
      }
      if (sourceEl) sourceEl.textContent = 'Fonte: ' + data.generated.source + ' · atualizado em ' + data.generated.statsUpdated + '. Fórmula: ' + data.formula;
      render();
    } catch (e) {
      if (metaEl) metaEl.textContent = 'Não foi possível carregar a tier list.';
    }
  }

  function bind() {
    const search = document.getElementById('tierlistSearch');
    const lane = document.getElementById('tierlistLane');
    const role = document.getElementById('tierlistRole');
    if (search && !search._bound) { search._bound = true; search.addEventListener('input', () => { state.q = search.value; render(); }); }
    if (lane && !lane._bound) { lane._bound = true; lane.addEventListener('change', () => { state.lane = lane.value; render(); }); }
    if (role && !role._bound) { role._bound = true; role.addEventListener('change', () => { state.role = role.value; render(); }); }
    const gotoMeta = document.querySelector('[data-goto="meta"]');
    if (gotoMeta && !gotoMeta._bound) {
      gotoMeta._bound = true;
      gotoMeta.addEventListener('click', () => { if (window.Society && window.Society.tab) window.Society.tab('meta'); });
    }
  }

  window.addEventListener('society:tab', (ev) => {
    if (ev.detail === 'tierlist') { bind(); init(); }
  });
  if (document.getElementById('tab-tierlist')?.classList.contains('on')) { bind(); init(); }
})();
