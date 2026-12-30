const views = {
  home: "/views/home.html",
  meta: "/views/meta.html",
  builds: "/views/builds.html",
  guide: "/views/guide.html",
  quiz: "/views/quiz.html",
  profile: "/views/profile.html",
  settings: "/views/settings.html",
  tournaments: "/views/tournaments.html",
  tierlist: "/views/tierlist.html",
  copa: "/views/copa.html",
  streamers: "/views/streamers.html",
  admin: "/views/admin.html",
  heroes: "/views/heroes.html",
  hero: "/views/hero.html"
};

Promise.all(Object.entries(views).map(async ([name, url]) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Falha ao carregar a aba " + name + ": HTTP " + response.status);
  return [name, await response.text()];
})).then(entries => {
  entries.forEach(([name, markup]) => {
    document.getElementById("tab-" + name).innerHTML = markup;
  });
  initializeApp();
  document.getElementById("guestLogin").disabled = false;
  window.SocietyArena.init();
}).catch(error => {
  console.error(error);
  document.querySelectorAll(".tab-loading").forEach(message => {
    message.textContent = "Não foi possível carregar esta aba. Atualize a página e tente novamente.";
  });
});


/* ===== Streamers Parceiros (Fase 1) =====
   Estas funções ficam FORA de initializeApp(), onde o helper
   const $ = id => document.getElementById(id) está escopado; por isso usam
   document.getElementById diretamente (mesma semântica, sem $ global). */
const PLATFORM_ICONS = {
  twitch: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 2 3 6v14h4v3h3l3-3h4l5-5V2H4zm14 12-3 3H9l-2 2v-2H4V4h14v10zM16 8h2v5h-2V8zm-5 0h2v5h-2V8z"/></svg>',
  youtube: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M22 7.2a3 3 0 0 0-2.1-2.1C18 4.5 12 4.5 12 4.5s-6 0-7.9.6A3 3 0 0 0 2 7.2 31 31 0 0 0 1.6 12 31 31 0 0 0 2 16.8a3 3 0 0 0 2.1 2.1c1.9.6 7.9.6 7.9.6s6 0 7.9-.6a3 3 0 0 0 2.1-2.1A31 31 0 0 0 22.4 12 31 31 0 0 0 22 7.2zM10 15.5v-7l6 3.5-6 3.5z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 3c.4 2.1 1.7 3.4 3.9 3.7v3c-1.5 0-2.9-.5-3.9-1.3v6.4a5.4 5.4 0 1 1-5.4-5.4c.3 0 .6 0 .9.1v3.1a2.3 2.3 0 1 0 1.5 2.2V3h3z"/></svg>',
};
function platformIcon(platform) {
  const span = document.createElement('span');
  span.className = 'streamer-platform-icon';
  span.innerHTML = PLATFORM_ICONS[String(platform || '').toLowerCase()] || PLATFORM_ICONS.youtube;
  span.setAttribute('aria-hidden', 'true');
  return span;
}

async function loadStreamers(){
  const list = document.getElementById("streamersList"); const empty = document.getElementById("streamersEmpty");
  if (!list) return;
  list.innerHTML = '<p class="section-sub">Carregando...</p>';
  try {
    const r = await fetch('/api/streamers');
    const data = await r.json();
    const items = (data && data.streamers) || [];
    list.textContent = '';
    if (empty) empty.hidden = items.length > 0;
    items.forEach((s) => {
      const card = document.createElement('article');
      card.className = 'streamer-card panel' + (s.live ? ' is-live' : '');
      const top = document.createElement('div'); top.className = 'streamer-card-top';
      const avWrap = document.createElement('span'); avWrap.className = 'streamer-avatar-wrap';
      const av = document.createElement('img'); av.className = 'streamer-avatar';
      av.alt = (s.display_name || s.nick || 'Streamer');
      av.src = s.avatar_url || '/img/logo.png';
      av.loading = 'lazy';
      avWrap.appendChild(av);
      if (window.ProfileUI && window.ProfileUI.registerImageFraming) {
        window.ProfileUI.registerImageFraming(av, avWrap, s.avatar_focal_x, s.avatar_focal_y, s.avatar_zoom);
      }
      const meta = document.createElement('div'); meta.className = 'streamer-meta';
      const name = document.createElement('div'); name.className = 'streamer-name';
      const nameText = document.createElement('span'); nameText.textContent = s.display_name || s.nick || 'Streamer';
      name.appendChild(nameText);
      if (s.live) {
        const badge = document.createElement('span'); badge.className = 'streamer-badge is-live'; badge.textContent = 'AO VIVO';
        name.append(' ', badge);
      }
      const verifiedRole = window.ProfileUI?.createVerifiedRole?.({ role: 'streamer', is_streamer: true }, 'profile-role-label streamer-role');
      if (verifiedRole) name.append(' ', verifiedRole);
      const sub = document.createElement('div'); sub.className = 'streamer-sub';
      const bits = [];
      if (s.nick) bits.push('@' + s.nick);
      if (s.live && s.live_title) bits.push(s.live_title);
      if (s.live && s.live_viewers != null) bits.push(Number(s.live_viewers).toLocaleString('pt-BR') + ' assistindo');
      sub.textContent = bits.join(' · ');
      meta.append(name, sub);
      top.append(avWrap, meta);

      const info = document.createElement('div'); info.className = 'streamer-info';
      const plat = document.createElement('span'); plat.className = 'streamer-platform';
      plat.append(platformIcon(s.platform), document.createTextNode((s.platform || '').toUpperCase()));
      const sched = document.createElement('span'); sched.className = 'streamer-schedule';
      sched.textContent = s.schedule ? '🕐 ' + s.schedule : 'Horário não informado';
      const chip = (t) => { const c = document.createElement('span'); c.className = 'streamer-chip'; c.textContent = t; return c; };
      info.append(plat);
      if (s.lane) info.append(chip(s.lane));
      if (s.main_hero) info.append(chip('Main: ' + s.main_hero));
      info.append(sched);

      if (s.live_thumbnail) {
        const th = document.createElement('img');
        th.className = 'streamer-thumb';
        th.src = s.live_thumbnail;
        th.alt = '';
        th.loading = 'lazy';
        card.appendChild(th);
      }
      const btn = document.createElement('a');
      btn.className = 'primary-btn streamer-watch' + (s.live ? ' is-live' : '');
      btn.href = s.live ? (s.live_url || s.channel_url) : s.channel_url;
      btn.target = '_blank';
      btn.rel = 'noopener noreferrer nofollow';
      btn.append(platformIcon(s.platform), document.createTextNode(s.live ? 'Assistir live' : 'Ver canal'));

      card.append(top, info, btn);
      list.append(card);
    });
    const banner = document.getElementById('streamersLiveBanner');
    if (banner) {
      const anyLive = items.some((s) => s.live);
      if (!items.length || anyLive) {
        banner.hidden = true;
        banner.textContent = '';
      } else {
        const next = items.find((s) => s.schedule);
        banner.hidden = false;
        banner.textContent = 'Ninguém ao vivo agora' + (next ? ` · Próxima live: ${next.schedule} (${next.channel_name || next.nick || 'parceiro'})` : '');
      }
    }
  } catch (e) {
    list.innerHTML = '<p class="form-msg is-error">Não foi possível carregar os streamers.</p>';
    if (empty) empty.hidden = true;
  }
}

async function loadMyStreamerApplications(){
  const gate = document.getElementById("streamerApplyGate"); const form = document.getElementById("streamerApplyForm");
  const list = document.getElementById("streamerMyList"); const empty = document.getElementById("streamerMyEmpty");
  if (!form) return;
  const logged = !!window.Society?.self?.() && !window.Society?.isGuest?.();
  if (gate) gate.hidden = logged;
  form.hidden = !logged;
  if (!logged) { if (list) list.textContent = ''; if (empty) empty.hidden = true; return; }
  if (list) list.innerHTML = '<p class="section-sub">Carregando...</p>';
  try {
    const r = await fetch('/api/streamers/apply', { credentials: 'same-origin' });
    const data = await r.json();
    if (!r.ok) throw new Error((data && data.error) || 'Falha');
    const items = (data && data.applications) || [];
    if (list) list.textContent = '';
    if (empty) empty.hidden = items.length > 0;
    (items||[]).forEach((a) => {
      const row = document.createElement('div'); row.className = 'streamer-my-item';
      const left = document.createElement('div');
      const name = document.createElement('b'); name.textContent = a.channel_name || a.channel_url;
      const meta = document.createElement('div'); meta.className = 'streamer-sub';
      meta.textContent = (a.platform||'').toUpperCase() + (a.schedule ? ' · ' + a.schedule : '');
      left.append(name, meta);
      const st = document.createElement('span');
      const map = { pending:['Pendente','pending'], approved:['Aprovado','approved'], rejected:['Recusado','rejected'] };
      const m = map[a.status] || [a.status,''];
      st.className = 'streamer-status ' + m[1]; st.textContent = m[0];
      row.append(left, st);
      list.append(row);
    });
    // block duplicate pending
    const hasPending = items.some(a => a.status === 'pending');
    const btn = document.getElementById("streamerApplyBtn");
    if (btn) { btn.disabled = hasPending; btn.textContent = hasPending ? 'Aguardando análise' : 'Enviar solicitação'; }
  } catch (e) {
    if (list) list.innerHTML = '<p class="form-msg is-error">Não foi possível carregar suas solicitações.</p>';
  }
}

async function submitStreamerApplication(ev){
  ev.preventDefault();
  const msg = document.getElementById("streamerApplyMsg"); const btn = document.getElementById("streamerApplyBtn");
  if (msg) { msg.textContent = ''; msg.className = 'form-msg'; }
  if (!window.Society?.self?.() || window.Society?.isGuest?.()) { if (msg) { msg.textContent = 'Entre para solicitar.'; msg.classList.add('is-error'); } return; }
  const body = {
    platform: document.getElementById("streamerPlatform")?.value || '',
    channel_name: document.getElementById("streamerChannelName")?.value || '',
    channel_url: document.getElementById("streamerChannelUrl")?.value || '',
    lane: document.getElementById("streamerLane")?.value || '',
    main_hero: document.getElementById("streamerMainHero")?.value || '',
    schedule: document.getElementById("streamerSchedule")?.value || ''
  };
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
  try {
    const r = await fetch('/api/streamers/apply', {
      method:'POST', credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify(body)
    });
    const data = await r.json().catch(()=> ({}));
    if (!r.ok) throw new Error(data.error || 'Erro ao enviar.');
    if (msg) { msg.textContent = 'Solicitação enviada! Ela ficará pública só após aprovação da moderação.'; msg.classList.add('is-ok'); }
    const form = document.getElementById("streamerApplyForm"); if (form) form.reset();
    await loadMyStreamerApplications();
  } catch (e) {
    if (msg) { msg.textContent = e.message || 'Erro ao enviar.'; msg.classList.add('is-error'); }
  } finally {
    const btn2 = document.getElementById("streamerApplyBtn"); if (btn2 && btn2.textContent === 'Enviando...') { btn2.disabled = false; btn2.textContent = 'Enviar solicitação'; }
  }
}

function setupStreamersUI(){
  const form = document.getElementById("streamerApplyForm");
  if (form && !form._bound) { form._bound = true; form.addEventListener('submit', submitStreamerApplication); }
  const reload = document.getElementById("streamersReload");
  if (reload && !reload._bound) { reload._bound = true; reload.addEventListener('click', () => { loadStreamers(); loadMyStreamerApplications(); }); }
  const partnerBtn = document.getElementById("streamerPartnerToggle");
  const applyDetails = document.getElementById("streamerApplyDetails");
  if (partnerBtn && applyDetails && !partnerBtn._bound) {
    partnerBtn._bound = true;
    partnerBtn.addEventListener('click', () => {
      applyDetails.open = !applyDetails.open;
      partnerBtn.setAttribute('aria-expanded', String(applyDetails.open));
      if (applyDetails.open) applyDetails.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    applyDetails.addEventListener('toggle', () => partnerBtn.setAttribute('aria-expanded', String(applyDetails.open)));
  }
  if (!setupStreamersUI._poll) {
    setupStreamersUI._poll = setInterval(() => {
      if (document.getElementById('tab-streamers')?.classList.contains('on')) loadStreamers();
    }, 30000);
  }
}

function initializeApp() {
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const send = o => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(o));
  return true;
};

// ⭐ Expõe send() globalmente para o dm-extras.js e outros módulos
window.appSend = send;
window.send = send;

const TITLES = {home:"", meta:"", builds:"", guide:"Guia do jogo", shop:"Loja", quiz:"Quiz do dia", tools:"", tournaments:"", streamers:"Streamers", tierlist:"", copa:"", profile:"", settings:"", admin:"", heroes:"", hero:""};

let ws, SHOP = {}, ME = {coins:0, owned:[], equip:{}}, SELF = null, LFG = [];
let PROFILE = {}, DM = {with:null}, DM_PROFILE_TARGET = null, UNREAD = 0, QZ = null;
let LFG_DETAILS = {}, LFG_PROFILE_TARGET = null, LFG_TOAST_TIMER = null, LFG_LOADED = false;
let IS_ADMIN = false, IS_MODERATOR = false, IS_DEV = false;
let IS_VIP = false, IS_STREAMER = false, IS_BETA = false;
let IS_GUEST = false;
// abas que exigem conta (o servidor também bloqueia; isto é só UX)
const GUEST_BLOCKED_TABS = new Set(["settings", "profile", "admin", "shop"])
let TOURNAMENTS = [], TOURNAMENT_EDIT_ID = null;
let COMMUNITY_META = [], COMMUNITY_BUILDS = [], COMMUNITY_BUILDS_TRENDING = [], COMMUNITY_BUILDS_RECENT = [];
let COMMUNITY_META_LANE = "all", BUILD_REQUEST_ID = 0, BUILD_LOAD_TIMER = null, BUILD_FILTER_TIMER = null;
let BUILD_LIST_STATE = "idle", BUILD_DETAIL_ID = null, BUILD_LAST_KEY = "", BUILD_PENDING_KEY = "";

let selectedBuildItems = [], selectedItemCategory = "all", COMMUNITY_SETUP_DONE = false;

let HERO_REQUEST_SEQ = 0;
let BUILD_REQUEST_SEQ = 0;

let DM_THREADS = [];
let DM_FILTER = "all";
let DM_SEARCH = "";
let DM_LAST_DAY_KEY = null;

let LOBBY_STARTED = false;

let PROFILE_VIEW_TARGET = null;
let PROFILE_PREVIOUS_TAB = "home";

// ⭐ Painel de amigos
let FRIENDS_BOOTED = false;
let SOCIAL_BOOTED = false;

// ⭐ NOVO: filtros de moderação
let MODERATION_FILTER = "open";
let MODERATION_SEARCH = "";

const INIT_CACHE_KEY = "society.init_cache";

function saveInitCache(m) {
  try {
    const cache = {
      shop: m.shop, me: m.me, self: m.self, profile: m.profile || {},
      quiz: m.quiz || null,
      is_admin: Boolean(m.is_admin),
      is_moderator: Boolean(m.is_moderator),
      is_dev: Boolean(m.is_dev),
      is_vip: Boolean(m.is_vip),
      is_streamer: Boolean(m.is_streamer),
      is_beta: Boolean(m.is_beta),
      role: m.role || "user", auth_provider: m.auth_provider || "password",
      unread: m.unread || 0,
      saved_at: Date.now()
    };
    localStorage.setItem(INIT_CACHE_KEY, JSON.stringify(cache));
  } catch (e) { /* quota cheia: ignora */ }
}

function loadInitCache() {
  try {
    const raw = localStorage.getItem(INIT_CACHE_KEY);
    if (!raw) return null;
    const cache = JSON.parse(raw);
    if (!cache || typeof cache !== "object" || !cache.self) return null;
    if (cache.saved_at && Date.now() - cache.saved_at > 30 * 86400 * 1000) return null;
    return cache;
  } catch (e) { return null; }
}

function clearInitCache() {
  try { localStorage.removeItem(INIT_CACHE_KEY); } catch (e) {}
}

const ITEM_IMAGE_DIR = "/img/icons/itens/";

const ITEM_CATEGORIES = [
  {id:"botas",   label:"Botas"},
  {id:"fisico",  label:"Dano Físico"},
  {id:"magico",  label:"Dano Mágico"},
  {id:"defesa",  label:"Defesa"},
  {id:"selva",   label:"Selva"},
  {id:"roaming", label:"Roaming"}
];

const BUILD_ITEM_CATALOG = [
  {name:"Botas de Guerreiro",  category:"botas", file:"warrior_boots"},
  {name:"Botas Resistentes",   category:"botas", file:"tough_boots"},
  {name:"Botas Rápidas",       category:"botas", file:"swift_boots"},
  {name:"Botas Arcanas",       category:"botas", file:"arcane_boots"},
  {name:"Botas Mágicas",       category:"botas", file:"magic_boots"},
  {name:"Botas Demoníacas",    category:"botas", file:"demon_boots"},
  {name:"Botas Ligeiras",      category:"botas", file:"rapid_boots"},
  {name:"Lâmina do Desespero",           category:"fisico", file:"blade_of_despair",       aliases:["Lâmina da Desespero"]},
  {name:"Fúria do Berserker",            category:"fisico", file:"berserkers_fury"},
  {name:"Garras de Haas",                category:"fisico", file:"haass_claws"},
  {name:"Vento da Natureza",             category:"fisico", file:"wind_of_nature"},
  {name:"Espada do Caçador de Demônios", category:"fisico", file:"demon_hunter_sword"},
  {name:"Bastão Dourado",                category:"fisico", file:"golden_staff"},
  {name:"Foice da Corrosão",             category:"fisico", file:"corrosion_scythe"},
  {name:"Falador do Vento",              category:"fisico", file:"windtalker",             aliases:["Garras da Tempestade"]},
  {name:"Rugido Maléfico",               category:"fisico", file:"malefic_roar",           aliases:["Rugido do Maléfico"]},
  {name:"Lâmina dos Sete Mares",         category:"fisico", file:"blade_of_the_heptaseas", aliases:["Lâmina das Heptaseas"]},
  {name:"Batalha Infinita",              category:"fisico", file:"endless_battle"},
  {name:"Machado de Guerra",             category:"fisico", file:"war_axe"},
  {name:"Alabarda Marinha",              category:"fisico", file:"sea_halberd",            aliases:["Foice da Natureza"]},
  {name:"Lança do Dragão",               category:"fisico", file:"great_dragon_spear",     aliases:["Flecha do Grande Dragão"]},
  {name:"Martelo da Fúria",              category:"fisico", file:"fury_hammer"},
  {name:"Meteoro de Ouro Rosa",          category:"fisico", file:"rose_gold_meteor"},
  {name:"Golpe do Caçador",              category:"fisico", file:"hunter_strike",          aliases:["Ataque do Caçador"]},
  {name:"Perfurador Celeste",            category:"fisico", file:"sky_piercer"},
  {name:"Arma Maléfica",                 category:"fisico", file:"malefic_gun"},
  {name:"Meteoro Renegado",              category:"fisico", file:"rogue_meteor"},
  {name:"Marreta Vampírica",             category:"fisico", file:"vampire_mallet"},
  {name:"Machadinha do Ogro",            category:"fisico", file:"ogre_tomahawk"},
  {name:"Espada da Legião",              category:"fisico", file:"legion_sword"},
  {name:"Lança Comum",                   category:"fisico", file:"regular_spear"},
  {name:"Arco de Caça de Ferro",         category:"fisico", file:"iron_hunting_bow"},
  {name:"Dardo",                         category:"fisico", file:"javelin"},
  {name:"Faca",                          category:"fisico", file:"knife"},
  {name:"Adaga",                         category:"fisico", file:"dagger"},
  {name:"Besta Rápida",                  category:"fisico", file:"swift_crossbow"},
  {name:"Talismã Encantado",          category:"magico", file:"enchanted_talisman"},
  {name:"Cristal Sagrado",            category:"magico", file:"holy_crystal"},
  {name:"Glaive Divina",              category:"magico", file:"divine_glaive"},
  {name:"Varinha do Gênio",           category:"magico", file:"genius_wand"},
  {name:"Varinha da Rainha do Gelo",  category:"magico", file:"ice_queen_wand"},
  {name:"Varinha Brilhante",          category:"magico", file:"glowing_wand"},
  {name:"Asas de Sangue",             category:"magico", file:"blood_wings"},
  {name:"Coroa do Inverno",           category:"magico", file:"winter_crown"},
  {name:"Relógio do Destino",         category:"magico", file:"clock_of_destiny"},
  {name:"Energia Concentrada",        category:"magico", file:"concentrated_energy"},
  {name:"Pena do Paraíso",            category:"magico", file:"feather_of_heaven"},
  {name:"Frasco do Oásis",            category:"magico", file:"flask_of_the_oasis"},
  {name:"Lanterna dos Desejos",       category:"magico", file:"wishing_lantern"},
  {name:"Gema Elegante",              category:"magico", file:"elegant_gem"},
  {name:"Lâmina Azure",               category:"magico", file:"azure_blade",            aliases:["Espada Azure"]},
  {name:"Cajado do Trovão",           category:"magico", file:"lightning_truncheon"},
  {name:"Foice Estelar",              category:"magico", file:"starlium_scythe"},
  {name:"Tempo Fugaz",                category:"magico", file:"fleeting_time"},
  {name:"Flor da Esperança",          category:"magico", file:"flower_of_hope"},
  {name:"Lanterna da Esperança",      category:"magico", file:"lantern_of_hope"},
  {name:"Lâmina Mágica",              category:"magico", file:"magic_blade"},
  {name:"Livro dos Sábios",           category:"magico", file:"book_of_sages"},
  {name:"Códice Misterioso",          category:"magico", file:"mystery_codex"},
  {name:"Tomo do Mal",                category:"magico", file:"tome_of_evil"},
  {name:"Varinha Mágica",             category:"magico", file:"magic_wand"},
  {name:"Colar Mágico",               category:"magico", file:"magic_necklace"},
  {name:"Cristal de Poder",           category:"magico", file:"power_crystal"},
  {name:"Cristal de Vitalidade",      category:"magico", file:"vitality_crystal"},
  {name:"Poção Mágica",               category:"magico", file:"magic_potion"},
  {name:"Poção de Poder",             category:"magico", file:"power_potion"},
  {name:"Poção de Pedra",             category:"magico", file:"rock_potion"},
  {name:"Cinto do Trovão",          category:"defesa", file:"thunder_belt"},
  {name:"Armadura de Lâminas",      category:"defesa", file:"blade_armor"},
  {name:"Imortalidade",             category:"defesa", file:"immortality"},
  {name:"Peitoral Antigo",          category:"defesa", file:"antique_cuirass",        aliases:["Armadura Antiga"]},
  {name:"Armadura Radiante",        category:"defesa", file:"radiant_armor"},
  {name:"Escudo de Atena",          category:"defesa", file:"athenas_shield"},
  {name:"Dominância do Gelo",       category:"defesa", file:"dominance_ice"},
  {name:"Oráculo",                  category:"defesa", file:"oracle"},
  {name:"Capacete Guardião",        category:"defesa", file:"guardian_helmet"},
  {name:"Peitoral da Força Bruta",  category:"defesa", file:"brute_force_breastplate"},
  {name:"Capacete Amaldiçoado",     category:"defesa", file:"cursed_helmet"},
  {name:"Asas da Rainha",           category:"defesa", file:"queens_wings"},
  {name:"Cinto de Ares",            category:"defesa", file:"ares_belt"},
  {name:"Escudo de Gelo Negro",     category:"defesa", file:"black_ice_shield"},
  {name:"Armadura Couraçada",       category:"defesa", file:"dreadnaught_armor"},
  {name:"Véu Exótico",              category:"defesa", file:"exotic_veil"},
  {name:"Túnica do Silêncio",       category:"defesa", file:"silence_robe"},
  {name:"Perneiras de Aço",         category:"defesa", file:"steel_legplates"},
  {name:"Peitoral de Couro",        category:"defesa", file:"leather_jerkin"},
  {name:"Essência Derretida",       category:"defesa", file:"molten_essence"},
  {name:"Contêiner Místico",        category:"defesa", file:"mystic_container"},
  {name:"Ombreira de Punição",      category:"defesa", file:"chastise_pauldron"},
  {name:"Luvas de Especialista",    category:"defesa", file:"expert_gloves"},
  {name:"Colar de Cura",            category:"defesa", file:"healing_necklace"},
  {name:"Manto de Resistência Mágica", category:"defesa", file:"magic_resist_cloak"},
  {name:"Retribuição de Gelo",      category:"selva", file:"ice_retribution"},
  {name:"Retribuição de Fogo",      category:"selva", file:"flame_retribution"},
  {name:"Retribuição Sangrenta",    category:"selva", file:"bloody_retribution"},
  {name:"Bênção do Encorajamento",  category:"roaming", file:"encourage"},
  {name:"Bênção da Ocultação",      category:"roaming", file:"conceal"},
  {name:"Bênção do Golpe Certeiro", category:"roaming", file:"dire_hit"},
  {name:"Bênção do Favor",          category:"roaming", file:"favor"}
];

/* ══════════════════════════════════════════════════════════════
   HIERARQUIA DE PAPÉIS · user < beta < streamer < vip < admin < mod < dev
   ══════════════════════════════════════════════════════════════ */
const ROLE_ORDER = ["user", "beta", "streamer", "vip", "admin", "mod", "dev"];

const ROLE_PERMS = {
  user: {
    title: "Jogador",
    badge: "JOGADOR",
    cls: "is-user",
    perms: [
      ["✅", "Denunciar jogadores", true],
      ["❌", "Moderar denúncias", false],
      ["❌", "Silenciar jogadores", false],
      ["❌", "Gerenciar papéis", false]
    ]
  },
  beta: {
    title: "Beta Tester",
    badge: "BETA",
    cls: "is-beta",
    perms: [
      ["✅", "Acesso a recursos em teste", true],
      ["✅", "Reportar bugs diretamente à equipe", true],
      ["✅", "Denunciar jogadores", true],
      ["❌", "Moderar denúncias", false]
    ]
  },
  streamer: {
    title: "Streamer",
    badge: "Streamer",
    cls: "is-streamer",
    perms: [
      ["✅", "Divulgar transmissões", true],
      ["✅", "Selo de streamer no perfil", true],
      ["✅", "Denunciar jogadores", true],
      ["❌", "Moderar denúncias", false]
    ]
  },
  vip: {
    title: "VIP",
    badge: "VIP",
    cls: "is-vip",
    perms: [
      ["✅", "Selo de verificado azul", true],
      ["✅", "Destaque no perfil e na comunidade", true],
      ["✅", "Denunciar jogadores", true],
      ["❌", "Moderar denúncias", false]
    ]
  },
  admin: {
    title: "Administrador",
    badge: "ADM",
    cls: "is-admin",
    perms: [
      ["✅", "Revisar denúncias", true],
      ["✅", "Marcar em análise / encerrar / descartar", true],
      ["❌", "Silenciar jogadores (só MOD/DEV)", false],
      ["❌", "Gerenciar papéis (só DEV)", false]
    ]
  },
  mod: {
    title: "Moderador",
    badge: "MOD",
    cls: "is-mod",
    perms: [
      ["✅", "Revisar denúncias", true],
      ["✅", "Marcar em análise / encerrar / descartar", true],
      ["✅", "Silenciar (10min / 1h / 24h)", true],
      ["✅", "Remover silenciamento", true],
      ["❌", "Gerenciar papéis (só DEV)", false]
    ]
  },
  dev: {
    title: "Desenvolvedor",
    badge: "DEV",
    cls: "is-dev",
    perms: [
      ["✅", "Todas as permissões do MOD", true],
      ["✅", "Atribuir qualquer cargo (BETA / STREAMER / VIP / ADM / MOD / DEV)", true],
      ["✅", "Remover qualquer cargo", true],
      ["✅", "Ver lista completa de contas", true]
    ]
  }
};

window.addEventListener("hero-catalog-ready", () => {
  try {
    if (BUILD_LIST_STATE === "ready") renderCommunityBuilds();
    renderHomeCommunityPreviews();
    if (typeof renderCommunityMeta === "function") renderCommunityMeta();
  } catch (e) { /* ignora */ }
});

let HOME_COMMUNITY_REQUESTED = false;
let CFG = {names:true, bubbles:true};

function gameSettingsKey(){ return "society.settings." + SELF; }
function loadGameSettings(){
  let localSettings = null, legacySettings = null, storageAvailable = true;
  try {
    localSettings = localStorage.getItem(gameSettingsKey());
    legacySettings = localStorage.getItem("cfg");
    const parsed = JSON.parse(localSettings || legacySettings || "{}");
    CFG = Object.assign({names:true, bubbles:true},
      parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {});
  } catch (error) {
    console.warn("Não foi possível carregar as preferências locais de jogo.", error);
    storageAvailable = false;
    CFG = {names:true, bubbles:true};
  }
  if ($("cfgNames")) $("cfgNames").checked = CFG.names;
  if ($("cfgBubbles")) $("cfgBubbles").checked = CFG.bubbles;
  if (storageAvailable && !localSettings && legacySettings) {
    try {
      localStorage.setItem(gameSettingsKey(), JSON.stringify(CFG));
      localStorage.removeItem("cfg");
    } catch (error) {
      console.error("Não foi possível migrar as preferências de jogo para a conta atual.", error);
      showLfgToast("As preferências antigas não puderam ser migradas neste dispositivo.");
    }
  }
}

function saveGameSettings(){
  try {
    localStorage.setItem(gameSettingsKey(), JSON.stringify(CFG));
  } catch (error) {
    console.error("Não foi possível salvar as preferências locais de jogo.", error);
    showLfgToast("As preferências não puderam ser salvas neste dispositivo.");
  }
}

function connect(authentication){
  if (ws && ws.readyState === WebSocket.OPEN) { try { ws.close(); } catch (e) {} }
  ws = new WebSocket("society-api://adapter"); // adaptador REST (api-adapter.js), sem WebSocket
  ws.onopen = () => {
    if (authentication) { send(authentication); return; }
    const savedToken = (() => { try { return localStorage.getItem("society.session"); } catch (e) { return null; } })();
    if (savedToken) { send({t:"session_login", token:savedToken}); }
    else { send({t:"login", nick:$("nick").value, password:$("password").value}); }
  };
  ws.onmessage = e => { try { handle(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => {
    if (BUILD_LIST_STATE === "loading") showBuildLoadError();
  };
}

async function logout(){
  const w = ws;
  SELF = null;
  try { await fetch("/api/auth/logout", {method:"POST", headers:{"Content-Type":"application/json"}, body:"{}"}); } catch (e) {}
  try { localStorage.removeItem("society.session"); } catch (e) {}
  clearInitCache();
  if (w) w.close();
  location.reload();
}

/* ⭐ Entrega perfis ao dm-extras.js sem depender de interceptar o WebSocket. */
function sendProfileToDmBridge(profile, nick){
  if (!profile || !nick || !DM.with) return false;
  if (String(nick).toLowerCase() !== String(DM.with).toLowerCase()) return false;
  const bridge = window.DmProfileBridge;
  if (!bridge || typeof bridge.applyProfile !== "function") return false;
  try {
    return bridge.applyProfile(profile, nick) === true;
  } catch (e) {
    console.error("[app] DmProfileBridge.applyProfile:", e);
    return false;
  }
}

function handle(m){
  const t = m.t;

  /* ⭐ CORREÇÃO #2 — repassa mensagens do novo painel (admin-panel.js escuta "society:admin"). */
  if (typeof t === "string" && (t.indexOf("moderation_") === 0 || t.indexOf("admin_roles") === 0)) {
    try {
      window.dispatchEvent(new CustomEvent("society:admin", { detail: m }));
    } catch (e) { /* ignora */ }
  }

  if (typeof t === "string" && t.indexOf("hero_") === 0) {
    window.dispatchEvent(new CustomEvent("society:ws", {detail:m}));
    return;
  }
  if (typeof t === "string" && t.indexOf("social_") === 0) {
    try { window.SocialUI?.onMessage(m); } catch (e) { console.error("[social]", e); }
    return;
}
  if (t === "error") {
    $("err").textContent = m.m;
    window.dispatchEvent(new CustomEvent("society-auth-error", {detail:m.m}));
  }
  else if (t === "google_profile_required") {
    window.dispatchEvent(new CustomEvent("society-google-profile-required", {
      detail:{suggestedName:m.suggested_name || ""}
    }));
  }
  else if (t === "init"){
    applyInit(m, false);
  }
  else if (t === "register_required"){
    window.dispatchEvent(new CustomEvent("society-register-required", {
      detail:{nick:m.nick || "", suggestedName:m.suggested_name || ""}
    }));
  }
  else if (t === "session_invalid"){
    try { localStorage.removeItem("society.session"); } catch (e) {}
    clearInitCache();
    SELF = null;
    $("login").style.display = "block";
    $("game").style.display = "none";
    $("err").textContent = "Sua sessão expirou. Entre novamente.";
  }
  else if (t === "guest_restricted") guestPrompt(m.m);
  else if (t === "pview"){
    window.dispatchEvent(new CustomEvent("society:pview", { detail: m }));
    fillCard(m);
    if (LFG_PROFILE_TARGET === m.nick) fillLfgProfile(m);


    if (m.nick && m.nick !== SELF && PROFILE_VIEW_TARGET === m.nick) {
      try {
        if (window.ProfileUI && typeof window.ProfileUI.renderOtherProfile === "function") {
          window.ProfileUI.renderOtherProfile(m.p, m.nick, m.nick);
        }
      } catch (e) {
        console.error("[app] renderOtherProfile:", e);
      }
    }
  }
  else if (t === "tournaments"){ TOURNAMENTS = m.list || []; renderTournaments(); }
  else if (t === "community_meta"){
    COMMUNITY_META = m.list || [];
    renderCommunityMeta();
    renderHomeCommunityPreviews();
    window.dispatchEvent(new CustomEvent("society:meta"));
  }
  else if (t === "community_builds"){
    if (typeof m.request_id === "number" && m.request_id >= 1000000) {
      window.dispatchEvent(new CustomEvent("society:hero-builds", {detail:m}));
      return;
    }
    if (m.request_id != null && m.request_id !== BUILD_REQUEST_ID) return;
    COMMUNITY_BUILDS = m.list || [];
    COMMUNITY_BUILDS_TRENDING = m.trending || COMMUNITY_BUILDS;
    COMMUNITY_BUILDS_RECENT = m.recent || COMMUNITY_BUILDS;
    BUILD_LIST_STATE = "ready";
    BUILD_LAST_KEY = BUILD_PENDING_KEY;
    clearTimeout(BUILD_LOAD_TIMER);
    $("buildLoadError").hidden = true;
    renderCommunityBuilds();
    renderHomeCommunityPreviews();
    window.dispatchEvent(new CustomEvent("society:builds"));
    const sharedBuildId = new URL(location.href).searchParams.get("build");
    if (sharedBuildId && !$("buildDetailDialog").open && BUILD_DETAIL_ID !== sharedBuildId) {
      const cached = [...COMMUNITY_BUILDS_TRENDING, ...COMMUNITY_BUILDS_RECENT].find(entry => entry.id === sharedBuildId);
      if (cached) openBuildDetail(cached);
      else openBuildDetailById(sharedBuildId);
    }
    if ($("buildDetailDialog").open) {
      const updated = [...COMMUNITY_BUILDS_TRENDING, ...COMMUNITY_BUILDS_RECENT]
        .find(entry => entry.id === BUILD_DETAIL_ID);
      if (updated) openBuildDetail(updated);
    }
  }
  else if (t === "community_saved"){
    showCommunityMessage(m.scope, m.m, false);
    showLfgToast(m.m);
    if (m.scope === "meta") $("metaForm").reset();
    if (m.scope === "builds") $("buildForm").reset();
  }
  else if (t === "community_error") showCommunityMessage(m.scope, m.m, true);
  else if (t === "tournament_error") showTournamentMessage(m.m, true);
  else if (t === "tournament_saved") {
    showTournamentMessage(m.m,false);
    window.SocietyApi.api("/api/coins").then(data=>window.Society.balance(data.balance)).catch(()=>{});
  }
  else if (t === "report_submitted") closeCommunityReport(m.m, false);
  else if (t === "report_error") showCommunityReportError(m.m);
  else if (t === "moderation_data") renderModeration(m);
  else if (t === "admin_roles") renderAdminRoles(m.list || []);
  else if (t === "admin_roles_error") showModerationMessage(m.m, true);
  else if (t === "admin_roles_saved") showModerationMessage(m.m, false);
  else if (t === "moderation_error") showModerationMessage(m.m, true);
  else if (t === "moderation_saved") showModerationMessage(m.m, false);
  else if (t === "moderation_notice"){
    showLfgToast(m.m);
    // sem chat nesta versão: só o aviso acima
  }
  else if (t === "role_updated"){
    // ⭐ hierarquia nova: user < beta < streamer < vip < admin < mod < dev
    IS_ADMIN = m.role === "admin" || m.role === "mod" || m.role === "dev";
    IS_MODERATOR = m.role === "mod" || m.role === "dev";
    IS_DEV = m.role === "dev";
    IS_VIP = m.role === "vip";
    IS_STREAMER = m.role === "streamer";
    IS_BETA = m.role === "beta";
    const adminNav = document.querySelector("#nav button[data-t='admin']");
    if (adminNav) adminNav.hidden = !IS_MODERATOR;
    const roleBlock = $("adminRoleManagement");
    if (roleBlock) roleBlock.hidden = !IS_DEV;
    if (!IS_MODERATOR && $("tab-admin").classList.contains("on")) tab("home");
    try { renderModSelf(); } catch (e) {}
    if (IS_MODERATOR) send({ t: "moderation_list" });
    if (IS_DEV) send({ t: "admin_roles_list" });
  }
  else if (t === "profile"){ PROFILE = m.p; fillProfile(true); }
  else if (t === "profile_error") ProfileUI.showError("profileFormMessage", m.m);
  else if (t === "settings"){ PROFILE = m.profile; ProfileUI.settingsSaved(PROFILE, SELF); }
  else if (t === "settings_error") ProfileUI.showError("notificationSettingsMessage", m.m);
  else if (t === "password_error"){
    $("passwordChangeMessage").textContent = m.m;
    $("passwordChangeMessage").classList.add("is-error");
  }
  else if (t === "password_changed"){
    $("passwordChangeForm").reset();
    $("passwordChangeMessage").textContent = m.m;
    $("passwordChangeMessage").classList.remove("is-error");
    showLfgToast(m.m);
  }
     else if (typeof t === "string" && t.indexOf("quiz_") === 0) {
     try { window.SocietyQuiz && window.SocietyQuiz.onMessage(m); } catch (e) { console.error("[quiz]", e); }
   }
  else if (t === "me"){ ME = {coins:m.coins, owned:m.owned, equip:m.equip}; renderItems(); updateCoins(); }
}

function applyInit(m, fromCache) {
  if (!fromCache && m.token) {
    try { localStorage.setItem("society.session", m.token); } catch (e) {}
  }

  SHOP = m.shop || SHOP;
  ME = m.me || ME;
  SELF = m.self || SELF;
  QZ = m.quiz || QZ;
  PROFILE = m.profile || PROFILE;
  IS_ADMIN = Boolean(m.is_admin);
  IS_MODERATOR = Boolean(m.is_moderator);
  IS_DEV = Boolean(m.is_dev);
  IS_VIP = Boolean(m.is_vip);
  IS_STREAMER = Boolean(m.is_streamer);
  IS_BETA = Boolean(m.is_beta);
  IS_GUEST = Boolean(m.is_guest);

  if (!fromCache && IS_GUEST) {
    // visitante nunca persiste sessão nem cache: recarregar volta ao login
    try { localStorage.removeItem("society.session"); } catch (e) {}
    clearInitCache();
  }
  if (!fromCache) {
    if (!IS_GUEST) saveInitCache(m);
    $("nick").value = IS_GUEST ? "" : (SELF || "");
    $("password").value = "";
    $("registerPassword").value = "";
    $("registerPasswordConfirm").value = "";
    const authProvider = m.auth_provider || "password";
    $("passwordCurrentField").hidden = authProvider === "google";
    $("passwordCurrent").required = authProvider !== "google" && authProvider !== "discord";
    $("passwordSecurityDescription").textContent = authProvider === "discord"
      ? "Você entrou com Discord. Se ainda não tem senha, deixe a atual em branco para receber o link de recuperação por email; se já tem, informe a senha atual."
      : "Use uma senha forte, exclusiva e com pelo menos 8 caracteres. A troca exige a senha atual.";
  }

  $("login").style.display = "none";
  $("game").style.display = "block";
  applyGuestMode();

  try { loadGameSettings(); } catch (e) {}
  try { loadBuildFiltersFromUrl(); } catch (e) {}

  if (!fromCache) HOME_COMMUNITY_REQUESTED = false;
  try {
    const aba = new URLSearchParams(location.search).get("aba");
    tab(["home","meta","builds","heroes","guide","quiz","tools","ranking","tierlist","copa","tournaments","shop","profile","settings","admin"].includes(aba) ? aba : "home");
  } catch (e) {}
  try { window.SocietyQuiz && window.SocietyQuiz.setState(QZ, { cached: fromCache }); } catch (e) { console.error("[quiz]", e); }
  try { fillProfile(); } catch (e) {}
  try { setUnread(m.unread || 0); } catch (e) {}
  try { renderItems(); } catch (e) {}
  try { updateCoins(); } catch (e) {}
  try { setupTournaments(); } catch (e) {}
  try { setupModeration(); } catch (e) {}
  try { setupCommunity(); } catch (e) {}
  try { renderModSelf(); } catch (e) {}

}

/* ---------- modo visitante ---------- */
function guestPrompt(message){
  showLfgToast(message || "Crie uma conta gratuita para usar este recurso.");
  const banner = $("guestBanner");
  if (banner && !banner.hidden) {
    banner.classList.remove("is-pulse");
    void banner.offsetWidth;
    banner.classList.add("is-pulse");
  }
}

function applyGuestMode(){
  document.body.classList.toggle("is-guest", IS_GUEST);
  const banner = $("guestBanner");
  if (banner) banner.hidden = !IS_GUEST;
}

function updateCoins(){ $("coinsAmount").textContent = Number(ME.coins || 0).toLocaleString("pt-BR"); }

function addLog(text, who, role, nameColor){
  const log = $("log");
  if (!log) return;
  const d = el("div");
  if (who) {
    const b = el("b", who + ": ");
    if (window.RoleColors && (role || nameColor)) {
      window.RoleColors.apply(b, { role: role, name_color: nameColor });
    }
    d.append(b, text);
  } else d.textContent = text;
  log.append(d);
  while (log.children.length > 8) log.firstChild.remove();
  setTimeout(() => d.remove(), 30000);
}

function mountFriendsUI() {
  if (IS_GUEST || FRIENDS_BOOTED) return;
  if (!window.FriendsUI || typeof window.FriendsUI.mount !== "function") return;
  FRIENDS_BOOTED = true;
  window.FriendsUI.mount({
    send,
    getSelf: () => SELF,
    toast: (msg) => showLfgToast(msg),
    openProfile: (nick) => {
      if (!nick) return;
      try { window.abrirPerfil(nick); } catch (e) { console.error("[friends] openProfile:", e); }
    },
    openDM: () => showLfgToast("Mensagens privadas não fazem parte desta versão."),
  });
}

function mountSocialUI() {
  if (IS_GUEST || SOCIAL_BOOTED) return;
  if (!window.SocialUI || typeof window.SocialUI.mount !== "function") return;
  SOCIAL_BOOTED = true;
  window.SocialUI.mount({
    send,
    getSelf: () => SELF,
    toast: (msg) => showLfgToast(msg),
    openProfile: (nick) => {
      if (!nick) return;
      try { window.abrirPerfil(nick); } catch (e) { console.error("[social] openProfile:", e); }
    },
    openDM: (nick, name) => openDm(nick, name || nick),
  });
}

/* ---------- navegação ---------- */
function requestHomeCommunity(){
  if (HOME_COMMUNITY_REQUESTED) return;
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  HOME_COMMUNITY_REQUESTED = true;
  send({t:"community_meta_list"});
  requestCommunityBuilds(false);
}

function tab(n){
  if (IS_GUEST && GUEST_BLOCKED_TABS.has(n) && !(n === "profile" && PROFILE_VIEW_TARGET)) {
    guestPrompt("Crie uma conta gratuita para acessar esta área.");
    return;
  }
  document.querySelectorAll(".tab").forEach(s => s.classList.toggle("on", s.id === "tab-" + n));
  document.querySelectorAll("#nav button[data-t], #mobileNav button[data-t]").forEach(b => {
    const active = b.dataset.t === (n === "hero" ? "heroes" : n);
    b.classList.toggle("on", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  setMobileMenu(false, true);
  $("pageTitle").textContent = TITLES[n]; $("pageTitle").style.display = TITLES[n] ? "block" : "none";
  if (n === "home") requestHomeCommunity();
  if (n === "tournaments") send({t:"tournament_list"});
  if (n === "streamers") { loadStreamers(); loadMyStreamerApplications(); }
  if (n === "meta") { renderCommunityMeta(); send({t:"community_meta_list"}); }
  if (n === "builds") requestCommunityBuilds(true);
  if (n === "admin") {
    if (IS_ADMIN) { send({t:"moderation_list"}); loadModQueue(); }
    if (IS_DEV) send({t:"admin_roles_list"});
    try { renderModSelf(); } catch (e) {}
  }
  window.dispatchEvent(new CustomEvent("society:tab", {detail:n}));
}
let mobileMenuTrigger = null;
function setMobileMenu(open, restoreFocus, trigger){
  const wasOpen = document.body.classList.contains("menu");
  if (open && !wasOpen) mobileMenuTrigger = trigger || document.activeElement;
  document.body.classList.toggle("menu", open);
  $("menuBtn").setAttribute("aria-expanded", String(open));
  $("mobileMore").setAttribute("aria-expanded", String(open));
  if (open) {
    requestAnimationFrame(() => document.querySelector("#nav button:not([hidden])")?.focus({preventScroll:true}));
  } else if (wasOpen && restoreFocus && mobileMenuTrigger instanceof HTMLElement) {
    mobileMenuTrigger.focus({preventScroll:true});
    mobileMenuTrigger = null;
  }
}
document.querySelectorAll("#nav button[data-t]").forEach(b => b.onclick = () => tab(b.dataset.t));
document.querySelectorAll("#mobileNav button[data-t]").forEach(b => b.onclick = () => tab(b.dataset.t));
document.querySelectorAll("[data-shortcut]").forEach(b => b.onclick = () => {
  const shortcut = b.dataset.shortcut;
  if (shortcut === "winrate") {
    tab("tools");
    if (window.SocietyTools) window.SocietyTools.openWinRate();
    return;
  }
  tab(shortcut);
});
$("logoutBtn").onclick = $("logout2").onclick = logout;
setupStreamersUI();
const guestSignupButton = $("guestSignup");
if (guestSignupButton) guestSignupButton.onclick = () => {
  try { sessionStorage.setItem("society.auth_mode", "register"); } catch (e) {}
  logout();
};
$("menuBtn").onclick = event => setMobileMenu(!document.body.classList.contains("menu"), true, event.currentTarget);
$("menuClose").onclick = () => setMobileMenu(false, true);
$("scrim").onclick = () => setMobileMenu(false, true);
$("sideProfile").onclick = () => tab("profile");
$("mobileMore").onclick = event => setMobileMenu(!document.body.classList.contains("menu"), true, event.currentTarget);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.body.classList.contains("menu")) {
    event.preventDefault();
    setMobileMenu(false, true);
  }
});
$("topbarSearch").addEventListener("submit", event => {
  event.preventDefault();
  const query = $("topbarSearchInput").value.trim();
  if (window.SocietyPalette) { window.SocietyPalette.open(query); return; }
  $("buildHeroFilter").value = query;
  tab("builds");
  $("buildHeroFilter").focus({preventScroll:true});
});
$("enter").onclick = () => {
  $("err").textContent = "";
  connect({t:"password_login", nick:$("nick").value, password:$("password").value});
};
window.societyPasswordRegister = credentials => {
  $("err").textContent = "";
  connect({t:"password_register", ...credentials});
};
window.societyGoogleLogin = detail => {
  $("err").textContent = "";
  connect({t:"google_login", ...detail});
};
window.societyGoogleProfileSubmit = profileName =>
  send({t:"google_profile_name", profile_name:profileName});
window.societyGoogleProfileCancel = () => send({t:"google_profile_cancel"});
window.societyRegisterSubmit = (profileName, passwordConfirm) =>
  send({t:"register_complete", profile_name:profileName, password_confirm:passwordConfirm});
window.societyRegisterCancel = () => send({t:"register_cancel"});
window.societyGuestLogin = () => {
  $("err").textContent = "";
  connect({t:"guest_login"});
};

/* ---------- ABRIR PERFIL DE OUTRO USUÁRIO ---------- */
window.abrirPerfil = function(userId) {
  if (!userId) return;
  console.log("[app] abrirPerfil:", userId);

  if (userId === SELF) {
    PROFILE_VIEW_TARGET = null;
    tab("profile");
    try { ProfileUI.returnToSelf(); } catch (e) {}
    return;
  }

  const activeTab = document.querySelector(".tab.on");
  if (activeTab && activeTab.id && activeTab.id !== "tab-profile") {
    PROFILE_PREVIOUS_TAB = activeTab.id.replace(/^tab-/, "");
  }

  PROFILE_VIEW_TARGET = String(userId);
  send({ t: "profile_view", nick: userId });
  tab("profile");
};

/* ---------- ponte para módulos externos ---------- */
window.Society = {
  tab: n => tab(n),
  send: o => send(o),
  toast: msg => showLfgToast(msg),

  /* ⭐ CORREÇÃO #1 — usados pelo admin-panel.js (onShow / has(min)). */
  role: () => {
    if (IS_DEV) return "dev";
    if (IS_MODERATOR) return "mod";
    if (IS_ADMIN) return "admin";
    if (IS_VIP) return "vip";
    if (IS_STREAMER) return "streamer";
    if (IS_BETA) return "beta";
    return "user";
  },
  self: () => SELF || null,
  balance: value => {
    ME.coins = value;
    if (window.SocietyApi.me()) window.SocietyApi.me().coins = value;
    window.ProfileUI.updateBalance(value);
    updateCoins();
  },
  isGuest: () => IS_GUEST,

  itemFile: name => {
    const n = String(name || "").toLocaleLowerCase("pt-BR");
    const slug = iconSlug(name);
    const it = BUILD_ITEM_CATALOG.find(i =>
      i.name.toLocaleLowerCase("pt-BR") === n || iconSlug(i.name) === slug ||
      (Array.isArray(i.aliases) && i.aliases.some(a => a.toLocaleLowerCase("pt-BR") === n || iconSlug(a) === slug)));
    return it ? it.file : null;
  },
  itemName: file => (BUILD_ITEM_CATALOG.find(i => i.file === file) || {}).name || null,
  getIcon: (type, name) => getIcon(type, name),
  laneName: lane => communityLaneName(lane),
  relDate: ts => communityRelativeDate(ts),
  date: ts => communityDate(ts),
  voteActions: (scope, entry) => createCommunityVoteActions(scope, entry),

  getCurrentDmNick: () => null,
  getCurrentDmName: () => null,
  openCurrentDmProfile: () => {},
  openDm: (nick, name) => { if (nick) openDm(String(nick), name || String(nick)); },
  openProfile: (nick) => {
    if (!nick) return;
    try { window.abrirPerfil(String(nick)); }
    catch (e) { console.error("[society] openProfile:", e); }
  },

  openHero: (name, buildId, tabId) => {
    if (!name) return;
    if (window.SocietyHero && typeof window.SocietyHero.open === "function") {
      try { window.SocietyHero.open(name, buildId || null, tabId || "overview"); return; }
      catch (e) { console.error("[society] SocietyHero.open falhou:", e); }
    }
    console.warn("[society] SocietyHero ainda não está pronto para abrir:", name);
  },

  state: () => ({
    meta: COMMUNITY_META,
    builds: COMMUNITY_BUILDS,
    trending: COMMUNITY_BUILDS_TRENDING,
    recent: COMMUNITY_BUILDS_RECENT
  }),
  requestHeroBuilds: hero => {
    const id = 1000000 + (++HERO_REQUEST_SEQ);
    return send({t:"community_build_list", hero, lane:"", period:"all", sort:"popular", request_id:id}) ? id : 0;
  },
  searchBuilds: query => {
    $("buildHeroFilter").value = query;
    tab("builds");
    $("buildHeroFilter").focus({preventScroll:true});
  },
  startBuild: hero => {
    tab("builds");
    try {
      const panel = $("buildFormPanel");
      const toggle = $("buildFormToggle");
      if (panel && panel.hidden) toggle.click();
      if (toggle.hidden !== panel.hidden) toggle.click();
      const field = $("buildHero");
      if (field) {
        field.value = hero;
        field.dispatchEvent(new Event("input", {bubbles:true}));
        field.dispatchEvent(new Event("change", {bubbles:true}));
      }
      setTimeout(() => {
        const target = panel || field;
        if (target) target.scrollIntoView({behavior:"smooth", block:"start"});
        if (field) field.focus({preventScroll:true});
      }, 100);
    } catch (e) { console.error("[society] startBuild", e); }
  },
  startMeta: hero => {
    tab("meta");
    try {
      if (window.MetaHeroPicker) window.MetaHeroPicker.select(hero);
      $("metaForm").scrollIntoView({behavior:"smooth", block:"center"});
    } catch (e) { console.error("[society] startMeta", e); }
  }
};

window.dispatchEvent(new Event("society-app-ready"));

const savedSession = (() => { try { return localStorage.getItem("society.session"); } catch (e) { return null; } })();
if (savedSession) {
  const cached = loadInitCache();
  if (cached) {
    applyInit(cached, true);
  } else {
    $("login").style.display = "block";
  }
  connect();
} else {
  fetch("/api/me", { credentials: "same-origin", headers: { Accept: "application/json" } })
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      if (data && data.user) {
        try { localStorage.setItem("society.session", "cookie"); } catch (e) {}
        $("login").style.display = "block";
        connect();
      } else {
        // Links de build são públicos. Uma visita sem sessão entra no modo
        // visitante para resolver o link, sem deixar a pessoa na tela de login.
        if (new URL(location.href).searchParams.has("build")) connect({t:"guest_login"});
        else $("login").style.display = "block";
      }
    })
    .catch(() => { $("login").style.display = "block"; });
}

function showCommunityMessage(scope, message, isError){
  const target = scope === "meta" ? $("metaMessage") : $("buildMessage");
  if (!target) return;
  target.textContent = message;
  target.classList.toggle("is-error", Boolean(isError));
}

function communityDate(timestamp){
  return new Intl.DateTimeFormat("pt-BR", {dateStyle:"short", timeStyle:"short"})
    .format(new Date(timestamp * 1000));
}

function communityRelativeDate(timestamp){
  const date = new Date(Number(timestamp) * 1000);
  if (Number.isNaN(date.getTime())) return "Data não disponível";
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const units = [
    ["year", 31536000], ["month", 2592000], ["week", 604800],
    ["day", 86400], ["hour", 3600], ["minute", 60]
  ];
  for (const [unit, length] of units) {
    if (Math.abs(seconds) >= length) {
      return new Intl.RelativeTimeFormat("pt-BR", {numeric:"auto"})
        .format(Math.round(seconds / length), unit);
    }
  }
  return new Intl.RelativeTimeFormat("pt-BR", {numeric:"auto"}).format(seconds, "second");
}

function communityLaneName(lane){
  return ({EXP:"EXP", Jungle:"Selva · Jungle", Mid:"Meio · Mid",
    Gold:"Ouro · Gold", Roam:"Roam · Suporte"})[lane] || lane;
}

function communityPatchLabel(patch){
  const value = String(patch || "Patch não informado");
  return /^S42$/i.test(value) ? "S42 · histórico" : value;
}

function communityRating(entry){ return Number(entry.helpful || 0); }

function homeCommunityRow(title, details, metric, destination, hero, buildId, buildEntry){
  const button = el(buildEntry ? "article" : "button", null, "home-preview-row" + (hero ? " has-hero-icon" : ""));
  if (!buildEntry) button.type = "button";
  if (hero) button.append(getIcon("herois", hero));
  const copy = el("span", null, "home-preview-copy");
  copy.append(el("b", title), el("small", details));
  if (buildEntry) {
    const summary = el("span", null, "home-preview-build-data");
    const items = el("span", null, "home-preview-items");
    items.setAttribute("aria-label", "Seis itens da build na ordem de compra");
    for (let index = 0; index < 6; index++) {
      const name = (buildEntry.items || [])[index] || "";
      const icon = getIcon("itens", name);
      icon.title = name ? (index + 1) + ". " + name : "Item " + (index + 1) + " não informado";
      items.append(icon);
    }
    const gear = el("span", null, "home-preview-gear");
    gear.append(getIcon("emblemas", buildEntry.emblem), getIcon("feiticos", buildEntry.spell));
    const author = el("span", null, "home-preview-build-author");
    if (buildEntry.author_avatar_url && window.ProfileUI?.createAvatar) author.append(window.ProfileUI.createAvatar({
      display_name: buildEntry.author_display_name || buildEntry.author, avatar: buildEntry.author_avatar_url,
      avatar_focal_x: buildEntry.author_avatar_focal_x, avatar_focal_y: buildEntry.author_avatar_focal_y, avatar_zoom: buildEntry.author_avatar_zoom
    }, "home-preview-author-avatar"));
    author.append(el("small", (buildEntry.author_display_name || buildEntry.author || "equipe") + " · " + communityDate(buildEntry.created_at)));
    const roleSeal = authorRoleBadge(buildEntry);
    if (roleSeal) author.append(roleSeal);
    summary.append(items, gear, author);
    copy.append(summary);
  }
  const summary = el("span", null, "home-preview-summary");
  if (!buildEntry) summary.append(el("small", metric), el("span", "→", "home-preview-arrow"));
  if (buildEntry) {
    const open = el("button", null, "home-preview-open");
    open.type = "button";
    open.append(copy, summary);
    open.addEventListener("click", () => {
      if (buildId && typeof window.openBuildDetailById === "function") window.openBuildDetailById(buildId);
      else if (typeof window.openBuildDetail === "function") window.openBuildDetail(buildEntry);
    });
    const votes = { ...buildEntry,
      helpful: Number(buildEntry.likes_count ?? buildEntry.helpful ?? 0),
      not_helpful: Number(buildEntry.dislikes_count ?? buildEntry.not_helpful ?? 0),
      my_vote: Number(buildEntry.my_vote ?? 0),
      own: Boolean(buildEntry.own || buildEntry.author === SELF),
      vote_supports_negative: buildEntry.vote_supports_negative !== false };
    button.append(open, createCommunityVoteActions("builds", votes));
    return button;
  }
  button.append(copy, summary);
  button.setAttribute("aria-label", title + ". " + details + ". Abrir " +
    (destination === "builds" ? "builds" : "meta por rota"));
  button.addEventListener("click", () => {
    if (buildId && typeof window.openBuildDetailById === "function") window.openBuildDetailById(buildId);
    else if (buildEntry && typeof window.openBuildDetail === "function") window.openBuildDetail(buildEntry);
    else if (hero && window.SocietyHero) window.SocietyHero.open(hero, buildId || null);
    else tab(destination);
  });
  return button;
}

const HOME_TIER_ORDER = ["S+", "S", "A+", "A", "B+", "B", "C", "D"];

function homeTierRank(tier){
  const index = HOME_TIER_ORDER.indexOf(String(tier).toUpperCase());
  return index === -1 ? HOME_TIER_ORDER.length : index;
}

/* ---------- heróis com foto (catálogo + meta) ---------- */
const META_LANE_ORDER = ["EXP", "Jungle", "Mid", "Gold", "Roam"];
const META_TIER_ORDER = ["S", "A", "B", "C"];
const CATALOG_LANE_KEYS = {
  EXP: ["exp lane"],
  Jungle: ["jungling", "jungle"],
  Mid: ["mid lane"],
  Gold: ["gold lane"],
  Roam: ["roaming", "roam"]
};

function catalogHeroByName(name){
  const list = window.HERO_CATALOG || [];
  const target = String(name || "").trim().toLocaleLowerCase("pt-BR");
  if (!target) return null;
  return list.find(hero => String(hero.name).toLocaleLowerCase("pt-BR") === target) || null;
}

function catalogImage(url){
  if (!url) return "";
  return (window.HeroCatalog && typeof window.HeroCatalog.routeImg === "function")
    ? window.HeroCatalog.routeImg(url) : url;
}

function heroArtUrl(hero){
  return hero ? catalogImage(hero.wallpaper || hero.head || hero.file || "") : "";
}

function heroPortraitUrl(hero){
  return hero ? catalogImage(hero.file || hero.head || hero.wallpaper || "") : "";
}

function heroRolesText(hero){
  if (!hero || !Array.isArray(hero.roles) || !hero.roles.length) return "";
  const label = window.HeroCatalog && window.HeroCatalog.roleLabel;
  return hero.roles.map(role => (label ? label(role) : role)).join(" / ");
}

function heroInitials(name){
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return parts.slice(0, 2).map(part => part.charAt(0).toLocaleUpperCase("pt-BR")).join("");
}

function heroImageEl(url, name, cls, eager){
  const img = el("img", null, cls);
  img.alt = "";
  img.loading = eager ? "eager" : "lazy";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.src = url;
  img.addEventListener("error", () => {
    const fallback = el("span", heroInitials(name), "hero-photo-fallback");
    if (img.parentNode) img.parentNode.replaceChild(fallback, img);
  }, {once:true});
  return img;
}

function heroTierRank(tier){
  const index = META_TIER_ORDER.indexOf(String(tier || "").toUpperCase());
  return index === -1 ? META_TIER_ORDER.length : index;
}

function laneFromCatalog(value){
  const lane = String(value || "").toLocaleLowerCase("pt-BR");
  if (lane.includes("exp")) return "EXP";
  if (lane.includes("jung")) return "Jungle";
  if (lane.includes("mid")) return "Mid";
  if (lane.includes("gold")) return "Gold";
  if (lane.includes("roam")) return "Roam";
  return "";
}

function catalogLaneHeroes(lane, limit){
  const keys = CATALOG_LANE_KEYS[lane] || [];
  const list = (window.HERO_CATALOG || []).filter(hero =>
    (hero.lanes || []).some(laneName =>
      keys.includes(String(laneName).toLocaleLowerCase("pt-BR"))));
  list.sort((a, b) => heroTierRank(a.tier) - heroTierRank(b.tier) || (b.win || 0) - (a.win || 0));
  return limit ? list.slice(0, limit) : list;
}

function catalogTopHeroes(limit){
  const list = (window.HERO_CATALOG || []).slice().sort((a, b) =>
    heroTierRank(a.tier) - heroTierRank(b.tier) || (b.win || 0) - (a.win || 0));
  return limit ? list.slice(0, limit) : list;
}

function tierBadge(tier, cls){
  if (!tier) return null;
  const badge = el("span", String(tier), cls || "meta-tier-badge");
  badge.dataset.tier = String(tier).charAt(0).toUpperCase();
  return badge;
}

function metaEntriesByRating(lane){
  return COMMUNITY_META
    .filter(entry => !lane || entry.lane === lane)
    .sort((a, b) => communityRating(b) - communityRating(a) ||
      Number(b.created_at) - Number(a.created_at));
}

function openHeroPage(name){
  if (!name) return;
  if (window.SocietyHero && typeof window.SocietyHero.open === "function") {
    try { window.SocietyHero.open(name); return; } catch (error) {
      console.error("[meta] abrir herói:", error);
    }
  }
  tab("heroes");
}

function laneHighlight(lane, used){
  const entries = metaEntriesByRating(lane);
  const referenceHeroes = catalogLaneHeroes(lane, 8);
  const taken = used || new Set();
  let hero = null, primaryName = "";

  if (entries.length) {
    primaryName = entries[0].hero;
    hero = catalogHeroByName(primaryName) || referenceHeroes[0] || null;
  } else {
    hero = referenceHeroes.find(item =>
      !taken.has(String(item.name).toLocaleLowerCase("pt-BR"))) || referenceHeroes[0] || null;
    if (hero) taken.add(String(hero.name).toLocaleLowerCase("pt-BR"));
    primaryName = hero ? hero.name : "";
  }

  return {
    entries,
    referenceHeroes,
    hero,
    primaryName,
    tier: entries.length ? entries[0].tier : (hero && hero.tier)
  };
}

function metaLaneCard(lane, used){
  const { entries, referenceHeroes, hero, primaryName, tier } = laneHighlight(lane, used);
  const card = el("button", null, "meta-lane-card" + (entries.length ? "" : " is-reference"));
  card.type = "button";
  card.setAttribute("aria-label", "Ver meta da rota " + communityLaneName(lane));

  const art = el("span", null, "meta-lane-art");
  const url = heroArtUrl(hero);
  if (url) art.append(heroImageEl(url, primaryName, "meta-lane-img", true));
  else {
    art.classList.add("is-empty");
    art.append(el("span", heroInitials(primaryName), "hero-photo-fallback"));
  }
  card.append(art);

  const content = el("span", null, "meta-lane-content");
  content.append(el("span", communityLaneName(lane), "meta-lane-label"));
  content.append(el("b", primaryName || "Sem indicação", "meta-lane-name"));

  const info = el("span", null, "meta-lane-info");
  const badge = tierBadge(tier, "meta-tier-badge is-small");
  if (badge) info.append(badge);
  info.append(el("small", entries.length
    ? "▲ " + communityRating(entries[0]) + " relevantes · " + communityPatchLabel(entries[0].patch)
    : "Referência do catálogo"));
  content.append(info);

  const picks = entries.length
    ? entries.slice(0, 4).map(entry => entry.hero)
    : referenceHeroes.map(item => item.name);
  const thumbs = el("span", null, "meta-lane-thumbs");
  picks.filter(name => name && name !== primaryName).slice(0, 3).forEach(name => {
    const thumb = el("span", null, "meta-lane-thumb");
    thumb.title = name;
    const thumbUrl = heroPortraitUrl(catalogHeroByName(name));
    if (thumbUrl) thumb.append(heroImageEl(thumbUrl, name, ""));
    else thumb.append(el("span", heroInitials(name), "hero-photo-fallback"));
    thumbs.append(thumb);
  });
  if (thumbs.childElementCount) content.append(thumbs);
  card.append(content);

  card.addEventListener("click", () => {
    COMMUNITY_META_LANE = lane;
    tab("meta");
    const target = $("metaList");
    if (target) target.scrollIntoView({behavior:"smooth", block:"start"});
  });
  return card;
}

function renderMetaLaneShowcase(){
  const wrap = $("metaLaneShowcase");
  if (!wrap) return;
  wrap.replaceChildren();
  if (!(window.HERO_CATALOG || []).length && !COMMUNITY_META.length) {
    wrap.append(el("p", "Carregando heróis do catálogo...", "community-game-message"));
    return;
  }
  const used = new Set();
  META_LANE_ORDER.forEach(lane => wrap.append(metaLaneCard(lane, used)));
}

function metaSuggestionCard(hero, lane){
  const card = el("article", null, "meta-suggest-card");
  const art = el("span", null, "meta-suggest-art");
  const url = heroArtUrl(hero);
  if (url) art.append(heroImageEl(url, hero.name, "meta-suggest-img"));
  else art.append(el("span", heroInitials(hero.name), "hero-photo-fallback"));
  const badge = tierBadge(hero.tier, "meta-tier-badge is-small");
  if (badge) art.append(badge);
  card.append(art);

  const body = el("div", null, "meta-suggest-body");
  body.append(el("b", hero.name, "meta-suggest-name"));
  const details = [heroRolesText(hero),
    hero.win != null ? Number(hero.win).toFixed(1) + "% win" : ""].filter(Boolean).join(" · ");
  body.append(el("small", details || "Herói do catálogo", "meta-suggest-meta"));

  const pick = el("button", "Indicar", "meta-suggest-pick");
  pick.type = "button";
  pick.setAttribute("aria-label", "Indicar " + hero.name + " para o meta");
  pick.addEventListener("click", () => indicateHero(hero.name, lane));
  body.append(pick);
  card.append(body);
  return card;
}

function indicateHero(name, lane){
  if (window.MetaPicker && typeof window.MetaPicker.select === "function") {
    window.MetaPicker.select(name);
  }
  if (lane && $("metaLane")) $("metaLane").value = lane;
  showCommunityMessage("meta", name + " selecionado. Complete rota, nível e patch para publicar.", false);
  const form = $("metaForm");
  if (form) {
    form.scrollIntoView({behavior:"smooth", block:"center"});
    setTimeout(() => {
      const patch = $("metaPatch");
      if (patch) patch.focus({preventScroll:true});
    }, 320);
  }
}

function renderMetaSuggestions(){
  const box = $("metaSuggestions"), grid = $("metaSuggestGrid");
  if (!box || !grid) return;

  const lane = COMMUNITY_META_LANE;
  let heroes;
  if (lane === "all") {
    const seen = new Set();
    heroes = META_LANE_ORDER
      .flatMap(item => catalogLaneHeroes(item, 2))
      .filter(hero => {
        const key = String(hero.name).toLocaleLowerCase("pt-BR");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  } else {
    heroes = catalogLaneHeroes(lane, 10);
  }
  heroes = heroes.slice(0, 12);

  grid.replaceChildren();
  const count = $("metaSuggestCount");
  if (!heroes.length) {
    box.hidden = true;
    if (count) count.textContent = "";
    return;
  }
  box.hidden = false;
  if (count) {
    count.textContent = heroes.length + (heroes.length === 1 ? " herói" : " heróis") +
      (lane === "all" ? " · todas as rotas" : " · " + communityLaneName(lane));
  }
  heroes.forEach(hero => grid.append(metaSuggestionCard(hero, lane === "all" ? "" : lane)));
}

function metaHeroStats(hero){
  const row = el("div", null, "meta-route-stats");
  [["WIN", hero.win, "win"], ["PICK", hero.pick, "pick"], ["BAN", hero.ban, "ban"]].forEach(([label, value, kind]) => {
    if (value == null) return;
    const cell = el("span", null, "meta-route-stat");
    cell.dataset.kind = kind;
    cell.append(el("small", label), el("b", Number(value).toFixed(1) + "%"));
    row.append(cell);
  });
  return row;
}

function metaHeroCard(entry){
  const hero = catalogHeroByName(entry.hero);
  const card = el("article", null, "community-meta-card meta-route-card");

  const art = el("button", null, "meta-route-art");
  art.type = "button";
  art.setAttribute("aria-label", "Abrir a página de " + entry.hero);
  const url = heroArtUrl(hero);
  if (url) art.append(heroImageEl(url, entry.hero, "meta-route-img"));
  else {
    art.classList.add("is-empty");
    art.append(el("span", heroInitials(entry.hero), "hero-photo-fallback"));
  }
  const badge = tierBadge(entry.tier, "meta-route-tier");
  if (badge) art.append(badge);
  art.append(el("span", communityLaneName(entry.lane), "meta-route-lane"));
  art.append(el("span", entry.hero, "meta-route-name"));
  art.addEventListener("click", () => openHeroPage(entry.hero));
  card.append(art);

  const body = el("div", null, "meta-route-body");
  const tags = el("div", null, "meta-route-tags");
  tags.append(el("span", "Patch " + communityPatchLabel(entry.patch), "community-game-tag"));
  const roles = heroRolesText(hero);
  if (roles) tags.append(el("span", roles, "community-game-tag is-muted"));
  body.append(tags);

  if (entry.notes) body.append(el("p", entry.notes, "meta-route-notes"));
  if (hero) body.append(metaHeroStats(hero));

  const byline = el("p", null, "community-meta-subline");
  byline.textContent = "por " + entry.author + " · " + communityDate(entry.created_at);
  body.append(byline);

  const votes = createCommunityVoteActions("meta", entry);
  votes.classList.add("meta-route-votes");
  body.append(votes);

  card.append(body);
  return card;
}

function renderCommunityMeta(){
  const list = $("metaList");
  if (!list) return;
  document.querySelectorAll("[data-meta-lane]").forEach(option => {
    option.setAttribute("aria-pressed", String(option.dataset.metaLane === COMMUNITY_META_LANE));
  });
  refreshMetaPatchFilter();
  renderMetaLaneShowcase();
  renderMetaSuggestions();

  list.replaceChildren();
  const patch = $("metaPatchFilter") ? $("metaPatchFilter").value : "";
  const entries = COMMUNITY_META
    .filter(entry => (COMMUNITY_META_LANE === "all" || entry.lane === COMMUNITY_META_LANE) &&
      (!patch || entry.patch === patch))
    .sort((a, b) => communityRating(b) - communityRating(a) ||
      Number(b.created_at) - Number(a.created_at));

  const empty = $("metaEmpty");
  if (empty) empty.hidden = entries.length > 0;
  list.classList.toggle("is-empty", entries.length === 0);
  entries.forEach(entry => list.append(metaHeroCard(entry)));
}

function homeHeroCard(item){
  const hero = catalogHeroByName(item.name);
  const card = el("button", null, "home-tier-card" + (item.reference ? " is-reference" : ""));
  card.type = "button";
  card.setAttribute("aria-label", "Abrir a página de " + item.name);

  const art = el("span", null, "home-tier-art");
  const url = heroArtUrl(hero);
  if (url) art.append(heroImageEl(url, item.name, "home-tier-img"));
  else {
    art.classList.add("is-empty");
    art.append(el("span", heroInitials(item.name), "hero-photo-fallback"));
  }
  const badge = tierBadge(item.tier, "home-tier-badge");
  if (badge) art.append(badge);
  if (!badge && String(item.name || "").toLocaleLowerCase("pt-BR") === "dori") art.append(el("span", "NOVO", "home-tier-badge home-tier-new"));
  if (item.reference) art.append(el("span", "CATÁLOGO", "home-tier-ref"));

  const copy = el("span", null, "home-tier-copy");
  copy.append(el("b", item.name, "home-tier-name"));
  copy.append(el("small",
    [item.lane ? communityLaneName(item.lane) : "", item.metric].filter(Boolean).join(" · "),
    "home-tier-meta"));
  card.append(art, copy);
  card.addEventListener("click", () => openHeroPage(item.name));
  return card;
}

function homeLaneCard(lane, used){
  const { entries, referenceHeroes, hero, primaryName, tier } = laneHighlight(lane, used);

  const card = el("button", null, "home-lane-card" + (entries.length ? "" : " is-reference"));
  card.type = "button";
  card.setAttribute("aria-label", "Abrir meta da rota " + communityLaneName(lane));

  const art = el("span", null, "home-lane-art");
  const url = heroArtUrl(hero);
  if (url) art.append(heroImageEl(url, primaryName, "home-lane-img", true));
  else {
    art.classList.add("is-empty");
    art.append(el("span", heroInitials(primaryName), "hero-photo-fallback"));
  }
  const badge = tierBadge(tier, "home-lane-tier");
  if (badge) art.append(badge);

  const content = el("span", null, "home-lane-content");
  content.append(el("span", communityLaneName(lane), "home-lane-label"));
  content.append(el("b", primaryName || "Sem indicação", "home-lane-name"));
  content.append(el("small", entries.length
    ? "▲ " + communityRating(entries[0]) + " relevantes · " + communityPatchLabel(entries[0].patch)
    : "Referência do catálogo", "home-lane-meta"));

  const picks = entries.length
    ? entries.slice(0, 4).map(entry => entry.hero)
    : referenceHeroes.map(item => item.name);
  const thumbs = el("span", null, "home-lane-thumbs");
  picks.filter(name => name && name !== primaryName).slice(0, 3).forEach(name => {
    const thumb = el("span", null, "home-lane-thumb");
    thumb.title = name;
    const thumbUrl = heroPortraitUrl(catalogHeroByName(name));
    if (thumbUrl) thumb.append(heroImageEl(thumbUrl, name, ""));
    else thumb.append(el("span", heroInitials(name), "hero-photo-fallback"));
    thumbs.append(thumb);
  });
  if (thumbs.childElementCount) content.append(thumbs);

  card.append(art, content);
  card.addEventListener("click", () => {
    COMMUNITY_META_LANE = lane;
    tab("meta");
    const target = $("metaList");
    if (target) target.scrollIntoView({behavior:"smooth", block:"start"});
  });
  return card;
}

function renderHomeMetaLanes(){
  const wrap = $("homeMetaLanes");
  if (!wrap) return;
  wrap.replaceChildren();
  if (!COMMUNITY_META.length && !(window.HERO_CATALOG || []).length) {
    wrap.append(el("p", "Carregando meta da comunidade...", "home-preview-empty"));
    return;
  }
  const used = new Set();
  META_LANE_ORDER.forEach(lane => wrap.append(homeLaneCard(lane, used)));
}

function renderHomeLiveMeta(){
  const track = $("homeTickerTrack"), grid = $("homeTierPreview");
  if (!track && !grid) return;
  const byRating = (a, b) => communityRating(b) - communityRating(a) ||
    Number(b.created_at) - Number(a.created_at);
  const rated = [...COMMUNITY_META].sort(byRating);
  const byTier = [...COMMUNITY_META].sort((a, b) =>
    homeTierRank(a.tier) - homeTierRank(b.tier) || byRating(a, b));
  const referenceMode = rated.length === 0;

  if (track) {
    track.replaceChildren();
    const hot = referenceMode
      ? catalogTopHeroes(12).map(hero => ({hero:hero.name, tier:hero.tier, reference:true}))
      : rated.slice(0, 12);
    if (!hot.length) {
      track.classList.add("is-static");
      track.append(el("span", "Carregando heróis...", "home-ticker-item"));
    } else {
      track.classList.remove("is-static");
      [false, true].forEach(isCopy => hot.forEach(item => {
        const node = el("span", null, "home-ticker-item");
        if (isCopy) node.setAttribute("aria-hidden", "true");
        node.append(
          getIcon("herois", item.hero),
          el("b", item.hero),
          el("span", "Tier " + item.tier)
        );
        if (item.reference) node.append(el("span", "catálogo", "home-ticker-tag"));
        else node.append(el("span", "▲ " + communityRating(item), "home-ticker-up"));
        track.append(node);
      }));
    }
  }

  if (grid) {
    grid.replaceChildren();
    const cards = referenceMode
      ? catalogTopHeroes(8).map(hero => ({
          name: hero.name,
          tier: hero.tier,
          lane: laneFromCatalog((hero.lanes || [])[0]),
          metric: hero.win != null ? Number(hero.win).toFixed(1) + "% win" : "referência",
          reference: true
        }))
      : byTier.slice(0, 8).map(entry => ({
          name: entry.hero,
          tier: entry.tier,
          lane: entry.lane,
          metric: communityRating(entry) + " 👍 · " + communityPatchLabel(entry.patch),
          reference: false
        }));
    if (!cards.length) grid.append(el("p", "Ainda não há heróis para mostrar.", "home-preview-empty"));
    cards.forEach(item => grid.append(homeHeroCard(item)));
    grid.classList.toggle("is-reference", cards.length > 0 && cards.every(item => item.reference));
  }
}

function renderHomeCommunityPreviews(){
  renderHomeLiveMeta();
  renderHomeMetaLanes();
  const trending = $("homeBuildTrending"), recent = $("homeBuildRecent");
  if (!trending || !recent) return;
  const topBuilds = COMMUNITY_BUILDS_TRENDING.slice(0, Math.max(3, COMMUNITY_BUILDS_TRENDING.filter(b=>b.featured_until).length));
  const recentBuilds = COMMUNITY_BUILDS_RECENT.slice(0, 3);

  trending.replaceChildren();
  recent.replaceChildren();
  if (!topBuilds.length) trending.append(el("p", "Nenhuma build em destaque ainda. Publique a sua e seja o primeiro nome aqui.", "home-preview-empty"));
  topBuilds.forEach(entry => trending.append(homeCommunityRow(
    entry.hero + (entry.featured_until ? " · Destaque com moedas" : ""),
    communityLaneName(entry.lane) + " · " + communityPatchLabel(entry.patch) + " · por " + entry.author,
    entry.helpful_30d + " úteis nos últimos 30 dias",
    "builds",
    entry.hero,
    entry.id,
    entry
  )));
  if (!recentBuilds.length) recent.append(el("p", "A comunidade ainda não publicou nenhuma build. A primeira pode ser a sua — toque em Ver todas as builds.", "home-preview-empty"));
  recentBuilds.forEach(entry => recent.append(homeCommunityRow(
    entry.hero,
    communityLaneName(entry.lane) + " · " + communityPatchLabel(entry.patch) + " · por " + entry.author,
    communityDate(entry.created_at),
    "builds",
    entry.hero,
    entry.id,
    entry
  )));
}

function getBuildFilters(){
  return {
    hero:$("buildHeroFilter").value.trim(),
    lane:$("buildLaneFilter").value,
    period:$("buildPeriodFilter").value,
    sort:$("buildSortFilter").value
  };
}

function loadBuildFiltersFromUrl(){
  const params = new URLSearchParams(location.search);
  $("buildHeroFilter").value = params.get("hero") || "";
  $("buildLaneFilter").value = ["EXP","Jungle","Mid","Gold","Roam"].includes(params.get("lane"))
    ? params.get("lane") : "";
  $("buildPeriodFilter").value = ["7d","30d","all"].includes(params.get("period"))
    ? params.get("period") : "30d";
  $("buildSortFilter").value = ["popular","recent"].includes(params.get("sort"))
    ? params.get("sort") : "popular";
}

function updateBuildUrl(filters){
  const url = new URL(location.href);
  ["hero","lane","period","sort"].forEach(key => url.searchParams.delete(key));
  if (filters.hero) url.searchParams.set("hero", filters.hero);
  if (filters.lane) url.searchParams.set("lane", filters.lane);
  url.searchParams.set("period", filters.period);
  url.searchParams.set("sort", filters.sort);
  history.pushState(null, "", url);
}

function showBuildSkeletons(list){
  list.replaceChildren();
  for (let index = 0; index < 4; index++) {
    const row = el("div", null, "build-row build-row-skeleton");
    row.setAttribute("aria-hidden", "true");
    const hero = el("span", null, "build-skeleton build-skeleton-hero");
    const identity = el("span", null, "build-skeleton build-skeleton-identity");
    const items = el("span", null, "build-skeleton build-skeleton-items");
    const meta = el("span", null, "build-skeleton build-skeleton-meta");
    row.append(hero, identity, items, meta);
    list.append(row);
  }
  list.setAttribute("aria-busy", "true");
}

function showBuildLoadError(){
  clearTimeout(BUILD_LOAD_TIMER);
  BUILD_LIST_STATE = "error";
  $("buildLoadError").hidden = false;
  renderCommunityBuilds();
}

function requestCommunityBuilds(updateUrl){
  const filters = getBuildFilters();
  if (updateUrl) updateBuildUrl(filters);
  const key = JSON.stringify(filters);
  const silent = BUILD_LIST_STATE === "ready" && key === BUILD_LAST_KEY;
  BUILD_PENDING_KEY = key;
  if (!silent) {
    BUILD_LIST_STATE = "loading";
    $("buildLoadError").hidden = true;
    showBuildSkeletons($("buildPopularList"));
    showBuildSkeletons($("buildRecentList"));
    $("buildPopularEmpty").hidden = true;
    $("buildRecentEmpty").hidden = true;
  }
  const requestId = ++BUILD_REQUEST_ID;
  if (!send({t:"community_build_list", ...filters, request_id:requestId})) {
    if (!silent) showBuildLoadError();
    return;
  }
  if (silent) return;
  clearTimeout(BUILD_LOAD_TIMER);
  BUILD_LOAD_TIMER = setTimeout(() => {
    if (BUILD_REQUEST_ID === requestId && BUILD_LIST_STATE === "loading") showBuildLoadError();
  }, 10000);
}

function scheduleBuildFilterRequest(){
  clearTimeout(BUILD_FILTER_TIMER);
  BUILD_FILTER_TIMER = setTimeout(() => requestCommunityBuilds(true), 220);
}

function setupCommunity(){
  if (COMMUNITY_SETUP_DONE) return;
  COMMUNITY_SETUP_DONE = true;
  document.querySelectorAll("[data-meta-lane]").forEach(button => {
    button.addEventListener("click", () => {
      COMMUNITY_META_LANE = button.dataset.metaLane;
      document.querySelectorAll("[data-meta-lane]").forEach(option => {
        option.setAttribute("aria-pressed", String(option === button));
      });
      renderCommunityMeta();
    });
  });
  $("metaPatchFilter").addEventListener("change", renderCommunityMeta);
  $("buildFilters").addEventListener("submit", event => event.preventDefault());
  $("buildHeroFilter").addEventListener("input", scheduleBuildFilterRequest);
  $("buildLaneFilter").addEventListener("change", () => requestCommunityBuilds(true));
  $("buildPeriodFilter").addEventListener("change", () => requestCommunityBuilds(true));
  $("buildSortFilter").addEventListener("change", () => requestCommunityBuilds(true));
  $("buildRetry").addEventListener("click", () => requestCommunityBuilds(false));
  setupBuildItemPicker();
  $("buildFormToggle").addEventListener("click", () => {
    const panel = $("buildFormPanel");
    panel.hidden = !panel.hidden;
    $("buildFormToggle").setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) $("buildHero").focus({preventScroll:true});
  });
  $("buildDetailDialog").addEventListener("click", event => {
    if (event.target === $("buildDetailDialog")) $("buildDetailDialog").close();
  });
  $("buildDetailDialog").addEventListener("cancel", event => {
    event.preventDefault();
    $("buildDetailDialog").close();
  });
  $("buildDetailDialog").addEventListener("close", () => { BUILD_DETAIL_ID = null; const url = new URL(location.href); url.searchParams.delete("build"); history.replaceState(null, "", url); });
  window.addEventListener("popstate", () => {
    loadBuildFiltersFromUrl();
    requestCommunityBuilds(false);
  });
  $("metaForm").addEventListener("submit", event => {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    if (!$("metaHero").value) {
      // Se o jogador digitou o nome exato e clicou em publicar, seleciona agora
      const typed = $("metaHeroSearch") ? $("metaHeroSearch").value.trim() : "";
      if (typed && window.MetaPicker && typeof window.MetaPicker.select === "function") {
        window.MetaPicker.select(typed);
      }
    }
    if (!$("metaHero").value) {
      showCommunityMessage("meta", "Escolha um herói da lista.", true);
      return;
    }
    send({
      t:"community_meta_submit",
      hero:$("metaHero").value,
      lane:$("metaLane").value,
      tier:$("metaTier").value,
      patch:$("metaPatch").value,
      notes:$("metaNotes").value
    });
  });
  $("buildForm").addEventListener("submit", event => {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    if (selectedBuildItems.length < 3) {
      $("buildItemsMessage").textContent = "Selecione pelo menos 3 itens para publicar a build.";
      $("buildItemsMessage").classList.add("is-error");
      $("buildItemGrid").focus();
      return;
    }
    send({
      t:"community_build_submit",
      hero:$("buildHero").value,
      lane:$("buildLane").value,
      patch:$("buildPatch").value,
      spell:$("buildSpell").value,
      emblem:$("buildEmblem").value,
      items:$("buildItems").value,
      notes:$("buildNotes").value
    });
  });
}

function setupBuildItemPicker(){
  const grid = $("buildItemGrid");
  const search = $("buildItemSearch");

  let categoriesBar = $("buildItemCategories");
  if (!categoriesBar) {
    categoriesBar = el("div", null, "build-item-categories");
    categoriesBar.id = "buildItemCategories";
    categoriesBar.setAttribute("role", "tablist");
    categoriesBar.setAttribute("aria-label", "Categorias de itens");

    const allBtn = el("button", "Todos", "build-item-category is-active");
    allBtn.type = "button";
    allBtn.dataset.category = "all";
    allBtn.setAttribute("aria-pressed", "true");
    categoriesBar.append(allBtn);

    ITEM_CATEGORIES.forEach(cat => {
      const btn = el("button", cat.label, "build-item-category");
      btn.type = "button";
      btn.dataset.category = cat.id;
      btn.setAttribute("aria-pressed", "false");
      categoriesBar.append(btn);
    });

    grid.parentNode.insertBefore(categoriesBar, grid);

    categoriesBar.addEventListener("click", event => {
      const button = event.target.closest(".build-item-category");
      if (!button) return;
      selectedItemCategory = button.dataset.category;
      categoriesBar.querySelectorAll(".build-item-category").forEach(b => {
        const active = b === button;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      renderBuildItemGrid();
    });
  }

  search.addEventListener("input", renderBuildItemGrid);

  $("buildForm").addEventListener("reset", () => {
    selectedBuildItems = [];
    selectedItemCategory = "all";
    search.value = "";
    $("buildItemsMessage").textContent = "";
    $("buildItemsMessage").classList.remove("is-error");
    if (categoriesBar) {
      categoriesBar.querySelectorAll(".build-item-category").forEach(b => {
        const active = b.dataset.category === "all";
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
    }
    renderBuildItemGrid();
    renderBuildItemSelection();
  });

  renderBuildItemGrid();
  renderBuildItemSelection();
}

function renderBuildItemGrid(){
  const grid = $("buildItemGrid");
  const search = $("buildItemSearch");
  if (!grid || !search) return;
  grid.replaceChildren();

  const query = search.value.trim().toLocaleLowerCase("pt-BR");
  const filtered = BUILD_ITEM_CATALOG.filter(item => {
    const matchesCategory = selectedItemCategory === "all" || item.category === selectedItemCategory;
    const matchesQuery = query === "" || item.name.toLocaleLowerCase("pt-BR").includes(query);
    return matchesCategory && matchesQuery;
  });

  if (!filtered.length) {
    grid.append(el("p", "Nenhum item encontrado nesta categoria.", "build-item-empty"));
    return;
  }

  filtered.forEach(item => {
    const button = el("button", null, "build-item-option");
    button.type = "button";
    button.dataset.itemName = item.name;
    button.setAttribute("aria-pressed", "false");
    button.append(getIcon("itens", item.name), el("span", item.name));
    button.addEventListener("click", () => toggleBuildItem(item.name));
    grid.append(button);
  });

  const selected = new Set(selectedBuildItems);
  grid.querySelectorAll(".build-item-option").forEach(btn => {
    const active = selected.has(btn.dataset.itemName);
    btn.setAttribute("aria-pressed", String(active));
    btn.classList.toggle("is-selected", active);
  });
}

function toggleBuildItem(name){
  const index = selectedBuildItems.indexOf(name);
  if (index >= 0) {
    selectedBuildItems.splice(index, 1);
  } else if (selectedBuildItems.length < 6) {
    selectedBuildItems.push(name);
  } else {
    $("buildItemsMessage").textContent = "A build já tem 6 itens. Remova um antes de escolher outro.";
    $("buildItemsMessage").classList.add("is-error");
    return;
  }
  $("buildItemsMessage").textContent = "";
  $("buildItemsMessage").classList.remove("is-error");
  renderBuildItemSelection();
}

function renderBuildItemSelection(){
  const selected = new Set(selectedBuildItems);
  const grid = $("buildItemGrid");
  if (grid) {
    grid.querySelectorAll(".build-item-option").forEach(button => {
      const active = selected.has(button.dataset.itemName);
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("is-selected", active);
    });
  }
  $("buildItemCount").textContent = selectedBuildItems.length + "/6";
  $("buildItems").value = selectedBuildItems.join(", ");
  const order = $("buildItemOrder");
  order.replaceChildren();
  if (!selectedBuildItems.length) {
    order.append(el("span", "Os itens escolhidos aparecerão aqui, na ordem de compra.", "build-item-order-empty"));
    return;
  }
  selectedBuildItems.forEach((name, index) => {
    const item = el("span", null, "build-item-order-entry");
    item.append(el("b", String(index + 1)), getIcon("itens", name), el("span", name));
    const remove = el("button", "Remover " + name, "build-item-remove");
    remove.type = "button";
    remove.setAttribute("aria-label", "Remover " + name + " da ordem de compra");
    remove.addEventListener("click", () => toggleBuildItem(name));
    item.append(remove);
    order.append(item);
  });
}

function refreshMetaPatchFilter(){
  const select = $("metaPatchFilter");
  if (!select) return;
  const selected = select.value;
  const patches = [...new Set(COMMUNITY_META.map(entry => entry.patch))]
    .filter(Boolean).sort().reverse();
  select.textContent = "";
  select.append(new Option("Todos", ""));
  patches.forEach(patch => select.append(new Option(patch, patch)));
  select.value = patches.includes(selected) ? selected : "";
}

function createCommunityVoteActions(scope, entry){
  const actions = el("div", null, scope === "builds"
    ? "community-vote-actions community-build-row-actions"
    : "community-vote-actions");
  const kind = scope === "meta" ? "community_meta_vote" : "community_build_vote";
  const choices = scope === "meta"
    ? [[1, "👍 Relevante", entry.helpful], [-1, "👎 Não concordo", entry.not_helpful]]
    : [[1, "positivo", entry.helpful], [-1, "negativo", entry.not_helpful]];
  choices.forEach(([value, label, count]) => {
    const isBuild = scope === "builds";
    const button = el("button", isBuild ? null : label, isBuild ? "build-vote-button" : "");
    button.type = "button";
    button.disabled = entry.own || (isBuild && value === -1 && entry.vote_supports_negative === false);
    if (isBuild) {
      button.dataset.vote = String(value);
      const icon = el("svg");
      icon.setAttribute("viewBox", "0 0 24 24"); icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = '<use href="' + (value === 1 ? "#i-thumb-up" : "#i-thumb-down") + '"></use>';
      button.append(icon, el("span", String(count)));
    }
    button.setAttribute("aria-pressed", String(entry.my_vote === value));
    if (scope === "builds") {
      button.setAttribute("aria-label", value === 1
        ? "Marcar build como útil" : "Marcar build como não funcionou");
      button.title = entry.own ? "Você não pode avaliar sua própria publicação."
        : isBuild && value === -1 && entry.vote_supports_negative === false
          ? "Voto negativo será habilitado após a migration de votos."
          : value === 1 ? "Útil na partida" : "Não funcionou";
    } else if (entry.own) {
      button.title = "Você não pode avaliar sua própria publicação.";
    }
    button.addEventListener("click", () => {
      if (IS_GUEST) return guestPrompt("Crie uma conta para avaliar publicações.");
      send({t:kind, id:entry.id, value});
    });
    actions.append(button);
  });
  return actions;
}

function iconSlug(name){
  return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function getIcon(tipo, nome){
  const folders = {herois:"herois", itens:"itens", emblemas:"emblemas", feiticos:"feiticos"};
  const folder = folders[tipo];
  if (!folder) throw new Error("Tipo de ícone inválido: " + tipo);
  const name = String(nome || "").trim();
  const wrapper = el("span", null, "build-icon build-icon-" + tipo);
  wrapper.setAttribute("role", "img");
  wrapper.setAttribute("aria-label", name || "Ícone não informado");
  wrapper.title = name || "Ícone não informado";

  const size = tipo === "herois" ? 40 : tipo === "itens" ? 30 : 22;
  const image = el("img");
  const nameLower = name.toLocaleLowerCase("pt-BR");
  const nameSlug = iconSlug(name);
  let imageUrl = null;

  if (tipo === "herois") {
    const list = window.HERO_CATALOG || [];
    const knownHero = list.find(hero => hero.name.toLocaleLowerCase("pt-BR") === nameLower);
    if (knownHero && knownHero.file) {
      imageUrl = (window.HeroCatalog && window.HeroCatalog.imageUrl)
        ? window.HeroCatalog.imageUrl(knownHero)
        : knownHero.file;
    }
  } else if (tipo === "itens") {
    const knownItem = BUILD_ITEM_CATALOG.find(item => {
      if (item.name.toLocaleLowerCase("pt-BR") === nameLower) return true;
      if (Array.isArray(item.aliases) &&
          item.aliases.some(a => a.toLocaleLowerCase("pt-BR") === nameLower)) return true;
      if (iconSlug(item.name) === nameSlug) return true;
      if (Array.isArray(item.aliases) && item.aliases.some(a => iconSlug(a) === nameSlug)) return true;
      return false;
    });
    if (knownItem && knownItem.file) imageUrl = ITEM_IMAGE_DIR + knownItem.file + ".png";
  } else if (tipo === "emblemas") {
    const emblemSets = {
      common: "common", comum: "common", "common emblem": "common", "emblema comum": "common",
      tank: "tank", tanque: "tank", "custom tank": "tank",
      assassin: "assassin", assassino: "assassin", assassina: "assassin",
      mage: "mage", mago: "mage", maga: "mage",
      fighter: "fighter", lutador: "fighter", lutadora: "fighter",
      support: "support", suporte: "support", suporteador: "support",
      marksman: "marksman", atirador: "marksman", atiradora: "marksman"
    };
    const first = nameLower.split(/[·|,/]/, 1)[0].trim();
    const set = emblemSets[nameLower] || emblemSets[first] || emblemSets[nameSlug];
    if (set) imageUrl = "/img/assets/emblems/" + set + ".webp";
  } else if (tipo === "feiticos") {
    const spellFiles = {
      "bloody retribution": "bloody_retribution", "flame retribution": "flame_retribution",
      "ice retribution": "retribution", "retribution": "retribution", "retribuição": "retribution",
      "conceal": "conceal", "encourage": "encourage", "favor": "favor",
      "aegis": "aegis", "escudo": "aegis", "arrival": "arrival", "chegada": "arrival",
      "execute": "execute", "executar": "execute", "flameshot": "flameshot", "disparo flamejante": "flameshot",
      "flicker": "flicker", "flash": "flicker", "inspire": "inspire", "inspirar": "inspire",
      "petrify": "petrify", "petrificar": "petrify", "purify": "purify", "purificar": "purify",
      "revitalize": "revitalize", "revitalizar": "revitalize", "sprint": "sprint", "correr": "sprint",
      "vengeance": "vengeance", "vingança": "vengeance"
    };
    const spellFile = spellFiles[nameLower];
    if (spellFile) imageUrl = "/img/assets/spells/" + spellFile + ".webp";
  }

  if (!imageUrl) {
    wrapper.classList.add("is-placeholder");
    wrapper.append(el("span", name ? name.slice(0, 2).toLocaleUpperCase("pt-BR") : "—",
      "build-icon-placeholder"));
    return wrapper;
  }

  image.src = imageUrl;
  image.alt = "";
  image.width = size;
  image.height = size;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => {
    wrapper.classList.add("is-placeholder");
    wrapper.replaceChildren(el("span", name.slice(0, 2).toLocaleUpperCase("pt-BR"),
      "build-icon-placeholder"));
  }, {once:true});
  wrapper.append(image);
  return wrapper;
}

function createBuildVoteSummary(entry, period){
  const helpful = period === "7d" ? Number(entry.helpful_7d || 0)
    : period === "30d" ? Number(entry.helpful_30d || 0) : Number(entry.helpful || 0);
  const score = el("span", helpful ? "▲ " + helpful : "0", "build-row-score");
  score.classList.toggle("has-votes", helpful > 0);
  score.setAttribute("aria-label", helpful + " avaliações positivas");
  return score;
}

/* Selo do cargo do autor da build (vem de users.role no D1 via API). */
function authorRoleBadge(entry){
  if (!entry || !window.ProfileUI?.createVerifiedRole) return null;
  return window.ProfileUI.createVerifiedRole({
    role: entry.author_role,
    is_streamer: Boolean(entry.author_is_streamer),
  }, "profile-role-label build-author-role");
}

function createBuildRow(entry, period){
  const row = el("article", null, "build-row");
  const open = el("button", null, "build-row-open");
  open.type = "button";
  open.setAttribute("aria-label", "Ver detalhes da build de " + entry.hero + ", rota " +
    communityLaneName(entry.lane) + ", publicada " + communityRelativeDate(entry.created_at));

  const hero = el("span", null, "build-row-hero");
  hero.append(getIcon("herois", entry.hero));
  const identity = el("span", null, "build-row-identity");
  identity.append(el("b", entry.hero), el("small", communityLaneName(entry.lane)));
  hero.append(identity);

  const itemIcons = el("span", null, "build-row-items");
  itemIcons.setAttribute("aria-label", "Itens na ordem de compra");
  const items = Array.isArray(entry.items) ? entry.items.slice(0, 6) : [];
  for (let index = 0; index < 6; index++) {
    const itemName = items[index] || "";
    const icon = getIcon("itens", itemName);
    icon.title = itemName ? (index + 1) + ". " + itemName : "Item " + (index + 1) + " não informado";
    icon.setAttribute("aria-label", itemName
      ? "Item " + (index + 1) + ": " + itemName : "Item " + (index + 1) + " não informado");
    itemIcons.append(icon);
  }

  const auxiliaryIcons = el("span", null, "build-row-auxiliary");
  auxiliaryIcons.append(getIcon("emblemas", entry.emblem), getIcon("feiticos", entry.spell));
  const author = el("span", null, "build-row-author");
  if (entry.author_avatar_url && window.ProfileUI?.createAvatar) {
    author.append(window.ProfileUI.createAvatar({ display_name: entry.author_display_name || entry.author, avatar: entry.author_avatar_url,
      avatar_focal_x: entry.author_avatar_focal_x, avatar_focal_y: entry.author_avatar_focal_y, avatar_zoom: entry.author_avatar_zoom }, "build-row-author-avatar"));
  }
  author.append(el("b", entry.author), el("small", communityRelativeDate(entry.created_at)));
  const roleBadge = authorRoleBadge(entry);
  if (roleBadge) author.append(roleBadge);
  if (entry.author_achievement_title) author.append(el("small", entry.author_achievement_title, "achievement-title-label"));
  open.append(hero, itemIcons, auxiliaryIcons, author);
  open.addEventListener("click", () => openBuildDetail(entry));
  const voteArea = el("span", null, "build-row-voting");
  voteArea.append(createBuildVoteSummary(entry, period), createCommunityVoteActions("builds", entry));
  row.append(open, voteArea);
  return row;
}

function openBuildDetail(entry){
  BUILD_DETAIL_ID = entry.id;
  const content = $("buildDetailContent");
  content.replaceChildren();
  const header = el("header", null, "build-detail-heading");
  const identity = el("div", null, "build-detail-identity");
  identity.append(getIcon("herois", entry.hero));
  const title = el("div");
  title.append(el("p", "DETALHES DA BUILD", "community-game-eyebrow"));
  const detailTitle = el("h2", entry.title || entry.hero, "build-detail-title");
  detailTitle.id = "buildDetailTitle";
  title.append(detailTitle, el("p", communityLaneName(entry.lane) + " · " + communityPatchLabel(entry.patch),
    "build-detail-subline"));
  identity.append(title);
  const close = el("button", "Fechar", "build-detail-close");
  close.type = "button";
  close.addEventListener("click", () => $("buildDetailDialog").close());
  header.append(identity, close);

  const metadata = el("p", "Por " + entry.author + " · " + communityDate(entry.created_at) +
    " (" + communityRelativeDate(entry.created_at) + ")", "build-detail-author");
  if (entry.author_avatar_url && window.ProfileUI?.createAvatar) metadata.prepend(window.ProfileUI.createAvatar({
    display_name: entry.author_display_name || entry.author, avatar: entry.author_avatar_url,
    avatar_focal_x: entry.author_avatar_focal_x, avatar_focal_y: entry.author_avatar_focal_y, avatar_zoom: entry.author_avatar_zoom
  }, "build-detail-author-avatar"));
  const detailRoleBadge = authorRoleBadge(entry);
  if (detailRoleBadge) metadata.append(" ", detailRoleBadge);
  if (entry.author_achievement_title) metadata.append(el("span", " · " + entry.author_achievement_title, "achievement-title-label"));
  const itemsSection = el("section", null, "build-detail-section");
  itemsSection.append(el("h3", "Itens em ordem"));
  const itemList = el("div", null, "build-detail-items");
  (Array.isArray(entry.items) ? entry.items : []).forEach((item, index) => {
    const cell = el("div", null, "build-detail-item");
    cell.append(getIcon("itens", item), el("span", (index + 1) + ". " + item));
    itemList.append(cell);
  });
  itemsSection.append(itemList);
  const equipment = el("div", null, "build-detail-equipment");
  [["emblemas", "Emblema e talentos", entry.emblem], ["feiticos", "Feitiço de batalha", entry.spell]]
    .forEach(([type, label, value]) => {
      const field = el("div", null, "build-detail-equipment-item");
      field.append(getIcon(type, value), el("span", null));
      field.lastElementChild.append(el("small", label), el("b", value));
      equipment.append(field);
    });
  if (entry.emblem_talents) equipment.append(el("p", "Talentos: " + entry.emblem_talents, "build-detail-talents"));
  const notes = el("section", null, "build-detail-notes");
  notes.append(el("h3", "Quando usar / observações"), el("p", entry.notes || "Sem observações."));
  const votes = el("section", null, "build-detail-votes");
  votes.append(createBuildVoteSummary(entry, $("buildPeriodFilter").value),
    el("span", entry.helpful + " úteis · " + entry.not_helpful + " não funcionaram", "build-detail-vote-counts"),
    createCommunityVoteActions("builds", entry));
  content.append(header, metadata, itemsSection, equipment, notes, votes);
  const share = document.createElement("button");
  share.type = "button"; share.className = "build-detail-share"; share.textContent = "Copiar link da build";
  share.addEventListener("click", async () => {
    const url = new URL(location.href); url.searchParams.set("build", entry.id);
    try { await navigator.clipboard.writeText(url.toString()); share.textContent = "Link copiado"; }
    catch { history.replaceState(null, "", url); share.textContent = "Link pronto na barra de endereço"; }
  });
  content.append(share);
  const detailUrl = new URL(location.href); detailUrl.searchParams.set("build", entry.id);
  history.replaceState(null, "", detailUrl);
  if (!$("buildDetailDialog").open) $("buildDetailDialog").showModal();
}

function normalizeBuildDetail(raw){
  const author = raw.author && typeof raw.author === "object" ? raw.author : {};
  return { ...raw, title: raw.title || "", author: author.nick || raw.author_nick || raw.author || "equipe",
    author_display_name: author.display_name || raw.author_display_name,
    author_avatar_url: author.avatar_url || raw.author_avatar_url,
    author_avatar_focal_x: author.avatar_focal_x ?? raw.author_avatar_focal_x,
    author_avatar_focal_y: author.avatar_focal_y ?? raw.author_avatar_focal_y,
    author_avatar_zoom: author.avatar_zoom ?? raw.author_avatar_zoom,
    author_role: author.role || raw.author_role,
    helpful: Number(raw.likes_count ?? raw.helpful ?? 0),
    helpful_7d: Number(raw.likes_count ?? raw.helpful_7d ?? 0),
    helpful_30d: Number(raw.likes_count ?? raw.helpful_30d ?? 0),
    not_helpful: Number(raw.dislikes_count ?? raw.not_helpful ?? 0),
    my_vote: Number(raw.my_vote ?? (raw.liked_by_me ? 1 : 0)),
    vote_supports_negative: raw.vote_supports_negative !== false };
}

async function openBuildDetailById(id){
  const buildId = String(id || "").trim();
  if (!buildId) return;
  BUILD_DETAIL_ID = buildId;
  try {
    const response = await fetch("/api/builds/" + encodeURIComponent(buildId), {
      credentials: "same-origin", headers: { Accept: "application/json" }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(response.status === 404
      ? "Esta build não existe, ainda aguarda moderação ou não está disponível para sua conta."
      : data.error || "Não foi possível carregar a build.");
    if (BUILD_DETAIL_ID !== buildId) return;
    openBuildDetail(normalizeBuildDetail(data.build || data));
  } catch (error) {
    if (BUILD_DETAIL_ID !== buildId) return;
    BUILD_DETAIL_ID = null;
    const content = $("buildDetailContent");
    content.replaceChildren(el("h2", "Build indisponível"), el("p", error.message || "Não foi possível carregar a build."));
    const close = el("button", "Fechar", "build-detail-close");
    close.type = "button";
    close.addEventListener("click", () => $("buildDetailDialog").close());
    content.append(close);
    if (!$("buildDetailDialog").open) $("buildDetailDialog").showModal();
  }
}

// Os cards existem em home, herói e moderação; todos usam o mesmo detalhe.
window.openBuildDetail = openBuildDetail;
window.openBuildDetailById = openBuildDetailById;
window.createBuildRow = createBuildRow;

function renderBuildRows(list, entries, period, empty){
  list.replaceChildren();
  list.setAttribute("aria-busy", "false");
  empty.hidden = entries.length > 0;
  entries.forEach(entry => list.append(createBuildRow(entry, period)));
}

function renderCommunityBuilds(){
  if (BUILD_LIST_STATE === "loading") return;
  const popularList = $("buildPopularList"), recentList = $("buildRecentList");
  const popularSection = $("buildPopularSection"), recentSection = $("buildRecentSection");
  const filters = getBuildFilters();
  const periodLabel = filters.period === "all" ? "sempre"
    : filters.period === "7d" ? "últimos 7 dias" : "últimos 30 dias";
  $("buildPopularTitle").textContent = "Mais curtidas, " + periodLabel;
  const lists = $("buildLists");
  if (filters.sort === "popular") lists.append(popularSection, recentSection);
  else lists.append(recentSection, popularSection);
  if (BUILD_LIST_STATE === "error") {
    popularList.replaceChildren();
    recentList.replaceChildren();
    popularList.setAttribute("aria-busy", "false");
    recentList.setAttribute("aria-busy", "false");
    $("buildPopularEmpty").hidden = true;
    $("buildRecentEmpty").hidden = true;
    return;
  }
  renderBuildRows(popularList, COMMUNITY_BUILDS_TRENDING, filters.period, $("buildPopularEmpty"));
  renderBuildRows(recentList, COMMUNITY_BUILDS_RECENT, filters.period, $("buildRecentEmpty"));
}

function formatTournamentDate(value){
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data a confirmar";
  return new Intl.DateTimeFormat("pt-BR", {dateStyle:"medium", timeStyle:"short"}).format(date);
}

function tournamentDateInput(value){
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function tournamentState(tournament){
  if (tournament.status === "open") return "upcoming";
  if (tournament.status === "completed") return "finished";
  if (tournament.status === "cancelled") return "cancelled";
  const now = Date.now(), start = new Date(tournament.start_at).getTime(), end = new Date(tournament.end_at).getTime();
  if (end <= now) return "finished";
  if (tournament.status === "live" || (start <= now && end > now)) return "live";
  return "upcoming";
}

function showTournamentMessage(message, isError){
  const status = $("tournamentAdminMessage");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("is-error", Boolean(isError));
  if (!isError && message) showLfgToast(message);
}

function setTournamentEditor(tournament){
  $("tournamentAdminForm").reset();
  TOURNAMENT_EDIT_ID = tournament ? tournament.id : null;
  $("tournamentEditId").value = tournament ? tournament.id : "";
  $("tournamentTitle").value = tournament ? tournament.title : "";
  $("tournamentGame").value = tournament ? tournament.game : "Mobile Legends: Bang Bang";
  $("tournamentFormat").value = tournament ? tournament.format : "";
  $("tournamentPrize").value = tournament ? tournament.prize : "";
  $("tournamentStart").value = tournament ? tournamentDateInput(tournament.start_at) : "";
  $("tournamentEnd").value = tournament ? tournamentDateInput(tournament.end_at) : "";
  $("tournamentMaxTeams").value = tournament ? tournament.max_teams : 16;
  $("tournamentStatus").value = tournament ? tournament.status : "scheduled";
  $("tournamentWinner").required = $("tournamentStatus").value === "completed";
  $("tournamentDescription").value = tournament ? tournament.description : "";
  $("tournamentWinner").value = tournament ? tournament.winner : "";
  $("tournamentSubmit").textContent = tournament ? "Salvar alterações" : "＋ Cadastrar torneio";
  $("tournamentCancelEdit").hidden = !tournament;
  showTournamentMessage(tournament ? "Editando: " + tournament.title : "", false);
  $("tournamentAdminForm").scrollIntoView({behavior:"smooth", block:"center"});
}

function renderTournaments(){
  const list = $("tournamentList");
  if (!list) return;
  const filterButton = document.querySelector("[data-tournament-filter][aria-pressed='true']");
  const filter = filterButton ? filterButton.dataset.tournamentFilter : "all";
  const visible = TOURNAMENTS.filter(tournament => {
    const state = tournamentState(tournament);
    if (filter === "all") return true;
    if (filter === "live") return state === "live";
    if (filter === "upcoming") return state === "upcoming";
    return state === "finished" || state === "cancelled";
  });
  $("tournamentCount").textContent = visible.length + (visible.length === 1 ? " campeonato" : " campeonatos");
  list.textContent = "";
  $("tournamentEmpty").hidden = visible.length > 0;
  visible.forEach(tournament => {
    const state = tournamentState(tournament);
    const card = el("article", null, "tournament-card");
    const header = el("div", null, "tournament-card-header");
    const heading = el("div", null, "tournament-card-title");
    const badgeLabels = {live:"● AO VIVO", upcoming:"PRÓXIMO", finished:"ENCERRADO", cancelled:"CANCELADO"};
    heading.append(el("span", badgeLabels[state], "tournament-status tournament-status-" + state));
    heading.append(el("h4", tournament.title));
    header.append(heading);
    if (IS_ADMIN || IS_DEV) {
      const actions = el("div", null, "tournament-admin-actions");
      const edit = el("button", "Editar", "tournament-button-secondary");
      edit.type = "button";
      edit.addEventListener("click", () => setTournamentEditor(tournament));
      const remove = el("button", "Excluir", "tournament-button-danger");
      remove.type = "button";
      remove.addEventListener("click", () => {
        if (window.confirm("Excluir o torneio “" + tournament.title + "” e todas as inscrições?")) {
          send({t:"tournament_delete", id:tournament.id});
        }
      });
      actions.append(edit, remove);
      header.append(actions);
    }
    card.append(header);

    const meta = el("div", null, "tournament-meta");
    meta.append(el("span", "🎮 " + tournament.game));
    meta.append(el("span", "⚔️ " + tournament.format));
    meta.append(el("span", "📅 " + formatTournamentDate(tournament.start_at)));
    if (tournament.prize) meta.append(el("span", "🏅 " + tournament.prize));
    card.append(meta);
    if (tournament.description) card.append(el("p", tournament.description, "tournament-description"));

    const teamHeading = el("div", null, "tournament-teams-heading");
    teamHeading.append(el("b", "Jogadores inscritos"));
    teamHeading.append(el("span", tournament.team_count + "/" + tournament.max_teams));
    card.append(teamHeading);
    if (tournament.teams.length) {
      const teams = el("ul", null, "tournament-team-list");
      tournament.teams.forEach(entry => {
        const item = el("li");
        item.append(el("b", entry.team));
        if (entry.players.length) item.append(el("span", entry.players.join(" · ")));
        teams.append(item);
      });
      card.append(teams);
    } else {
      card.append(el("p", "Inscrições individuais por nick.", "tournament-no-teams"));
    }
    if (tournament.winner) {
      card.append(el("p", "🏆 Campeã: " + tournament.winner, "tournament-winner"));
    }
    if (tournament.status === "open" && (tournament.team_count < tournament.max_teams || tournament.registered)) {
      const leave = tournament.registered;
      const register = el("button",leave?"Sair do torneio":"Inscrever-se · 100 moedas","tournament-button-primary");
      register.type="button";
      register.onclick = () => {
        if (confirm(leave?"Sair sem reembolso? Você poderá voltar sem nova cobrança enquanto houver vagas.":"Inscrição individual por 100 moedas, sem reembolso por desistência. Confirmar?")) {
          send({t:"tournament_register",id:tournament.id,leave});
        }
      };
      card.append(register);
    } else if (tournament.status === "open") {
      card.append(el("p", "As vagas desta competição foram preenchidas.", "tournament-full"));
    }
    list.append(card);
  });

  const preview = $("lobbyTournamentPreview");
  if (preview) {
    preview.textContent = "";
    const featured = TOURNAMENTS.find(tournament => tournamentState(tournament) === "live") ||
      TOURNAMENTS.find(tournament => tournamentState(tournament) === "upcoming") ||
      TOURNAMENTS.find(tournament => tournamentState(tournament) === "finished" && tournament.winner);
    if (!featured) {
      preview.append(el("span", "🗓️"));
      const copy = el("div", null, "home-preview-copy");
      copy.append(el("b", "Seu próximo campeonato começa aqui"));
      copy.append(el("small", "Acompanhe os torneios da comunidade e chame sua equipe."));
      preview.append(copy);
    } else {
      const state = tournamentState(featured);
      preview.append(el("span", state === "live" ? "🔴" : state === "finished" ? "🎉" : "🏆"));
      const copy = el("div", null, "home-preview-copy");
      copy.append(el("b", featured.title));
      const detail = state === "live" ? "Em andamento agora" :
        state === "finished" ? "Campeã: " + featured.winner : formatTournamentDate(featured.start_at);
      copy.append(el("small", detail + " · " + featured.team_count + "/" + featured.max_teams + " equipes"));
      preview.append(copy);
    }
  }
}

function setupTournaments(){
  $("tournamentAdmin").hidden = !(IS_ADMIN || IS_DEV);
  document.querySelectorAll("[data-tournament-filter]").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-tournament-filter]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      renderTournaments();
    });
  });
  $("tournamentAdminForm").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const start = new Date($("tournamentStart").value), end = new Date($("tournamentEnd").value);
    if (end <= start) return showTournamentMessage("O término precisa ser depois do início.", true);
    send({
      t:"tournament_save",
      id:TOURNAMENT_EDIT_ID,
      title:$("tournamentTitle").value.trim(),
      game:$("tournamentGame").value.trim(),
      format:$("tournamentFormat").value.trim(),
      prize:$("tournamentPrize").value.trim(),
      start_at:start.toISOString(),
      end_at:end.toISOString(),
      max_teams:Number($("tournamentMaxTeams").value),
      status:$("tournamentStatus").value,
      description:$("tournamentDescription").value.trim(),
      winner:$("tournamentWinner").value.trim()
    });
    setTournamentEditor(null);
  });
  $("tournamentCancelEdit").addEventListener("click", () => setTournamentEditor(null));
  $("tournamentStatus").addEventListener("change", () => {
    $("tournamentWinner").required = $("tournamentStatus").value === "completed";
  });
  setInterval(() => {
    if (TOURNAMENTS.length) renderTournaments();
  }, 60000);
}

function openCommunityReport(target, displayName){
  if (IS_GUEST) { guestPrompt("Crie uma conta para denunciar jogadores."); return; }
  if (!target || target === SELF) return;
  $("communityReportForm").reset();
  $("communityReportDialog").dataset.target = target;
  $("communityReportTarget").textContent = displayName || target;
  $("communityReportMessage").textContent = "";
  $("communityReportMessage").classList.remove("is-error");
  $("communityReportDialog").showModal();
}

function showCommunityReportError(message){
  $("communityReportMessage").textContent = message;
  $("communityReportMessage").classList.add("is-error");
}

function closeCommunityReport(message, isError){
  if (isError) return showCommunityReportError(message);
  $("communityReportDialog").close();
  showLfgToast(message);
}

function appendReportButton(container, target, displayName){
  if (!target || target === SELF) return;
  const button = el("button", "⚑ Denunciar jogador", "community-report-trigger");
  button.type = "button";
  button.addEventListener("click", () => openCommunityReport(target, displayName));
  container.append(button);
}

function showModerationMessage(message, isError){
  const status = $("moderationMessage");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("is-error", Boolean(isError));
}

/* ══════════════════════════════════════════════════════════════
   MODERAÇÃO · helpers + render com filtros e links de perfil
   ══════════════════════════════════════════════════════════════ */

function makeUserLink(nick) {
  const b = el("button", "@" + nick, "moderation-user-link");
  b.type = "button";
  b.setAttribute("aria-label", "Ver perfil de @" + nick);
  b.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openModerationProfile(nick);
  });
  return b;
}

function makeActionButton(label, onClick, className) {
  const b = el("button", label, className);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

function makeModerationAction(label, action, id, className) {
  return makeActionButton(label, () => send({ t: "moderation_action", id, action }), className);
}

function categoryLabel(cat) {
  return ({
    harassment: "Assédio ou intimidação",
    hate: "Discurso de ódio",
    spam: "Spam ou golpe",
    cheating: "Trapaça ou antidesportivo",
    inappropriate: "Conteúdo impróprio",
    other: "Outro problema",
  })[cat] || "Outro problema";
}

function openModerationProfile(nick) {
  if (!nick) return;
  if (typeof window.abrirPerfil === "function") {
    window.abrirPerfil(nick);
  } else {
    console.warn("[moderation] abrirPerfil não disponível");
  }
}

const MOD_STATUS_LABELS = {
  open: "PENDENTE",
  reviewed: "EM ANÁLISE",
  resolved: "RESOLVIDA",
  dismissed: "DESCARTADA",
};

function renderReportCard(report) {
  const card = el("article", null, "moderation-report-card");
  const heading = el("div", null, "moderation-report-heading");
  const identity = el("div", null, "moderation-report-identity");

  identity.append(el("span", "#" + report.id, "moderation-report-id"));
  identity.append(makeUserLink(report.target));
  identity.append(el("small",
    "Denunciado por " + report.reporter + " · " +
    new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })
      .format(new Date(report.created_at * 1000))));

  heading.append(identity);
  heading.append(el("span",
    MOD_STATUS_LABELS[report.status] || String(report.status).toUpperCase(),
    "moderation-status moderation-status-" + report.status));
  card.append(heading);

  card.append(el("b", categoryLabel(report.category), "moderation-category"));
  card.append(el("p", report.details, "moderation-details"));

  if (report.reviewed_by) {
    const when = report.reviewed_at
      ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })
          .format(new Date(report.reviewed_at * 1000))
      : "";
    card.append(el("small",
      "Revisado por @" + report.reviewed_by + (when ? " · " + when : ""),
      "moderation-reviewed-by"));
  }

  const actions = el("div", null, "moderation-actions");

  actions.append(makeActionButton(
    "👤 Ver perfil do denunciado",
    () => openModerationProfile(report.target),
    "moderation-secondary"
  ));

  if (report.reporter && report.reporter !== report.target) {
    actions.append(makeActionButton(
      "👤 Ver perfil do autor",
      () => openModerationProfile(report.reporter),
      "moderation-secondary"
    ));
  }

  if (report.status === "open") {
    actions.append(makeModerationAction("Marcar em análise", "review", report.id, "moderation-secondary"));
  }

  if (IS_MODERATOR && report.status !== "resolved" && report.status !== "dismissed") {
    actions.append(makeModerationAction("Silenciar 10 min", "mute_10m", report.id, "moderation-secondary"));
    actions.append(makeModerationAction("Silenciar 1 hora", "mute_1h", report.id, "moderation-secondary"));
    actions.append(makeModerationAction("Silenciar 24 h", "mute_24h", report.id, "moderation-warn"));
  }

  if (report.status !== "resolved" && report.status !== "dismissed") {
    actions.append(makeModerationAction("Encerrar denúncia", "close", report.id, "moderation-secondary"));
    actions.append(makeModerationAction("Descartar", "dismiss", report.id, "moderation-secondary"));
  }

  card.append(actions);
  return card;
}

function renderMuteCard(mute) {
  const item = el("div", null, "moderation-mute-item");
  const info = el("div");
  info.append(makeUserLink(mute.nick));

  const until = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })
    .format(new Date(mute.muted_until * 1000));
  info.append(el("small", "Até " + until + (mute.reason ? " · " + mute.reason : "")));
  if (mute.by_nick) info.append(el("small", "Aplicado por @" + mute.by_nick));

  const actions = el("div", null, "moderation-mute-actions");
  actions.append(makeActionButton(
    "👤 Ver perfil",
    () => openModerationProfile(mute.nick),
    "moderation-secondary"
  ));

  const unmute = el("button", "Remover silenciamento", "moderation-secondary");
  unmute.type = "button";
  unmute.disabled = !IS_MODERATOR;
  unmute.title = IS_MODERATOR ? "" : "Apenas MOD/DEV podem remover silenciamentos.";
  unmute.addEventListener("click", () => send({ t: "moderation_unmute", target: mute.nick }));
  actions.append(unmute);

  item.append(info, actions);
  return item;
}


function renderPendingStreamers(items){
  const box = $("admStreamersList"); const empty = $("admStreamersEmpty");
  if (!box) return;
  box.textContent = '';
  const list = Array.isArray(items) ? items : [];
  if (empty) empty.hidden = list.length > 0;
  list.forEach((a) => {
    const row = document.createElement('div'); row.className = 'adm-streamer-row';
    const info = document.createElement('div'); info.className = 'adm-streamer-info';
    const title = document.createElement('b');
    title.textContent = (a.display_name || a.nick || 'Usuário') + ' (@' + (a.nick||'?') + ')';
    const meta = document.createElement('div'); meta.className = 'adm-streamer-meta';
    const bits = [(a.platform||'').toUpperCase(), a.channel_name, a.lane || null, a.main_hero ? ('Main: '+a.main_hero) : null, a.schedule || null].filter(Boolean);
    meta.textContent = bits.join(' · ');
    const link = document.createElement('a'); link.href = a.channel_url; link.target='_blank'; link.rel='noopener noreferrer nofollow'; link.textContent = a.channel_url; link.className='adm-streamer-link';
    info.append(title, meta, link);

    const actions = document.createElement('div'); actions.className = 'adm-streamer-actions';
    const prio = document.createElement('input'); prio.type='number'; prio.min='0'; prio.max='999'; prio.value=String(a.featured_priority||0); prio.className='adm-streamer-prio'; prio.title='Prioridade de destaque (maior sobe)';
    const approve = document.createElement('button'); approve.type='button'; approve.className='primary-btn'; approve.textContent='Aprovar';
    const reject = document.createElement('button'); reject.type='button'; reject.className='ghost-btn danger'; reject.textContent='Recusar';
    const msg = document.createElement('span'); msg.className='form-msg';
    approve.onclick = async () => { await modStreamerAction(a.id, 'approve_streamer', prio.value, msg); };
    reject.onclick = async () => { await modStreamerAction(a.id, 'reject_streamer', 0, msg); };
    actions.append(prio, approve, reject, msg);
    row.append(info, actions);
    box.append(row);
  });
}

async function modStreamerAction(id, action, featuredPriority, msgEl){
  if (msgEl) { msgEl.textContent = '...'; msgEl.className='form-msg'; }
  try {
    const r = await fetch('/api/mod/action', { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ action, target_type:'streamer', target_id:id, featured_priority: Number(featuredPriority||0) }) });
    const data = await r.json().catch(()=> ({}));
    if (!r.ok) throw new Error(data.error || 'Erro');
    if (msgEl) { msgEl.textContent = action === 'approve_streamer' ? 'Aprovado.' : 'Recusado.'; msgEl.classList.add('is-ok'); }
    loadModQueue();
    loadStreamers();
  } catch (e) {
    if (msgEl) { msgEl.textContent = e.message || 'Erro.'; msgEl.classList.add('is-error'); }
  }
}

async function loadModQueue(){
  if (!IS_ADMIN) return;
  try {
    const r = await fetch('/api/mod/queue', { credentials:'same-origin' });
    const data = await r.json().catch(()=> ({}));
    if (!r.ok) return;
    renderPendingStreamers(data.pending_streamers || []);
    window.dispatchEvent(new CustomEvent('society:mod-queue', { detail: data }));
    // keep existing moderation render for reports/mutes if present
    try {
      const reports = (data.open_reports || []).map(rep => ({
        id: rep.id, target: rep.target?.nick || rep.target?.hero || rep.target_type, reporter: rep.reporter?.nick || '?',
        category: rep.target_type, details: rep.reason || '', status: 'open', created_at: rep.created_at
      }));
      // only render if renderModeration expects this shape and we have UI; avoid breaking existing
      if ($("moderationReports") && typeof renderModeration === 'function' && !renderModeration._fromRest) {
        // don't override WS-driven report format
      }
    } catch {}
  } catch {}
}
function renderModeration(data) {
  const reports = $("moderationReports"), mutes = $("moderationMutes");
  if (!reports || !mutes) return;

  renderModeration._reports = (data && data.reports) || [];
  renderModeration._mutes = (data && data.mutes) || [];

  const filter = MODERATION_FILTER;
  const query = MODERATION_SEARCH.trim().toLocaleLowerCase("pt-BR");

  const filtered = renderModeration._reports.filter(report => {
    if (filter === "open" && report.status !== "open") return false;
    if (filter === "reviewed" && report.status !== "reviewed") return false;
    if (filter === "closed" && report.status !== "resolved" && report.status !== "dismissed") return false;
    if (query) {
      const hay = (
        (report.target || "") + " " +
        (report.reporter || "") + " " +
        (report.details || "") + " " +
        (report.category || "")
      ).toLocaleLowerCase("pt-BR");
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  reports.textContent = "";
  const empty = $("moderationReportsEmpty");
  if (empty) {
    empty.hidden = filtered.length > 0;
    const b = empty.querySelector("b");
    if (b) {
      b.textContent = query
        ? "Nenhuma denúncia corresponde à busca."
        : filter === "open" ? "Não há denúncias pendentes."
        : filter === "reviewed" ? "Nenhuma denúncia em análise."
        : filter === "closed" ? "Nenhuma denúncia encerrada."
        : "Nenhuma denúncia registrada.";
    }
  }

  filtered.forEach(report => reports.append(renderReportCard(report)));

  mutes.textContent = "";
  const mutesEmpty = $("moderationMutesEmpty");
  if (mutesEmpty) mutesEmpty.hidden = renderModeration._mutes.length > 0;
  renderModeration._mutes.forEach(mute => mutes.append(renderMuteCard(mute)));
}

function setupModerationFilters() {
  if (setupModerationFilters._bound) return;
  setupModerationFilters._bound = true;

  document.querySelectorAll("[data-mod-filter]").forEach(chip => {
    chip.addEventListener("click", () => {
      MODERATION_FILTER = chip.dataset.modFilter || "open";
      document.querySelectorAll("[data-mod-filter]").forEach(c => {
        c.setAttribute("aria-pressed", String(c === chip));
      });
      renderModeration({
        reports: renderModeration._reports || [],
        mutes: renderModeration._mutes || [],
      });
    });
  });

  const searchInput = $("moderationSearchInput");
  if (searchInput) {
    let t = null;
    searchInput.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        MODERATION_SEARCH = searchInput.value;
        renderModeration({
          reports: renderModeration._reports || [],
          mutes: renderModeration._mutes || [],
        });
      }, 120);
    });
  }
}

function renderModSelf(){
  // ⭐ hierarquia nova: user < beta < streamer < vip < admin < mod < dev
  let role = "user";
  if (IS_DEV) role = "dev";
  else if (IS_MODERATOR) role = "mod";
  else if (IS_ADMIN) role = "admin";
  else if (IS_VIP) role = "vip";
  else if (IS_STREAMER) role = "streamer";
  else if (IS_BETA) role = "beta";

  const info = ROLE_PERMS[role] || ROLE_PERMS.user;

  const titleEl = $("modSelfRoleTitle");
  const badgeEl = $("modSelfRoleBadge") || $("admRoleBadge");
  const permsEl = $("modSelfPerms");

  if (titleEl) titleEl.textContent = info.title;
  if (badgeEl) {
    badgeEl.replaceChildren();
    badgeEl.className = "role-badge " + info.cls;
    const verified = window.ProfileUI?.createVerifiedBadge?.(role, "profile-verified-badge-inline moderation-role-check");
    if (verified) badgeEl.append(verified, document.createTextNode(info.badge));
    else badgeEl.textContent = info.badge;
    badgeEl.title = window.ProfileUI?.badgeLabelForRole?.(role) || info.title;
  }
  if (permsEl) {
    permsEl.textContent = "";
    info.perms.forEach(([icon, label, has]) => {
      const li = el("li", null, has ? "" : "is-off");
      li.append(el("span", icon, "perm-icon"), el("span", label));
      permsEl.append(li);
    });
  }
}

function renderAdminRoles(accounts) {
  const list = $("adminRoleList");
  const empty = $("adminRolesEmpty");
  const search = $("adminRolesSearch");
  if (!list) return;

  const allAccounts = Array.isArray(accounts) ? accounts : [];
  renderAdminRoles._all = allAccounts;

  const ROLE_LABEL = {
    user:     { label: "Jogador",  cls: "is-user"     },
    beta:     { label: "Beta",     cls: "is-beta"     },
    streamer: { label: "Streamer", cls: "is-streamer" },
    vip:      { label: "VIP",      cls: "is-vip"      },
    admin:    { label: "ADM",      cls: "is-admin"    },
    mod:      { label: "MOD",      cls: "is-mod"      },
    dev:      { label: "DEV",      cls: "is-dev"      },
  };

  const ROLE_OPTIONS = [
    ["user",     "🟦 Jogador"],
    ["beta",     "⬜ Beta"],
    ["streamer", "🟪 Streamer"],
    ["vip",      "🟨 VIP"],
    ["admin",    "🟧 ADM"],
    ["mod",      "🟫 MOD"],
    ["dev",      "🟥 DEV"],
  ];

  function paint() {
    const q = (search && search.value || "").trim().toLowerCase();
    const filtered = q
      ? allAccounts.filter(a => (a.nick || "").toLowerCase().includes(q))
      : allAccounts;

    list.textContent = "";
    if (empty) empty.hidden = filtered.length > 0;

    if (!filtered.length) {
      list.append(el("p", "Nenhuma conta encontrada.", "moderation-empty"));
      return;
    }

    filtered.forEach(account => {
      const roleInfo = ROLE_LABEL[account.role] || ROLE_LABEL.user;

      const row = el("article", null, "moderation-role-item");
      if (account.nick === SELF) row.classList.add("is-self");

      const identity = el("div");
      identity.append(makeUserLink(account.nick));

      const meta = el("div", null, "role-meta");
      meta.append(el("small", account.source === "google" ? "Google vinculado" : "Conta antiga"));
      meta.append(el("small", account.google_linked ? "🔗 Google" : "🔒 Senha"));
      meta.append(el("small", roleInfo.label));
      if (account.nick === SELF) meta.append(el("small", "Você"));
      identity.append(meta);

      const actions = el("div", null, "moderation-role-actions");

      actions.append(makeActionButton(
        "👤 Ver perfil",
        () => openModerationProfile(account.nick),
        "moderation-secondary"
      ));

      const select = document.createElement("select");
      select.setAttribute("aria-label", "Papel de @" + account.nick);
      ROLE_OPTIONS.forEach(([value, label]) => select.append(new Option(label, value)));
      select.value = account.role || "user";
      select.disabled = account.nick === SELF;
      actions.append(select);

      const save = el("button", "Salvar papel", "moderation-secondary");
      save.type = "button";
      const disableSave = () =>
        (save.disabled = account.nick === SELF || select.value === account.role);
      disableSave();
      select.addEventListener("change", disableSave);
      save.addEventListener("click", () => {
        if (account.nick === SELF) return;
        const nextRole = select.value;
        if (!confirm("Alterar @" + account.nick + " para " +
                     (ROLE_LABEL[nextRole]?.label || nextRole) + "?")) return;
        send({ t: "admin_role_set", nick: account.nick, role: nextRole });
        save.disabled = true;
        save.textContent = "Salvando…";
        setTimeout(() => { save.textContent = "Salvar papel"; }, 4000);
      });
      actions.append(save);

      row.append(identity, actions);
      list.append(row);
    });
  }

  if (search && !search._bound) {
    search._bound = true;
    let timer = null;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(paint, 120);
    });
  }

  paint();
}

function setupModeration(){
  const adminNav = document.querySelector("#nav button[data-t='admin']");
  if (adminNav) adminNav.hidden = !IS_MODERATOR;

  const roleBlock = $("adminRoleManagement");
  if (roleBlock) roleBlock.hidden = !IS_DEV;

  // ⭐ Ativa filtros e busca de denúncias (uma vez)
  setupModerationFilters();

  if (IS_MODERATOR) send({t:"moderation_list"});
  if (IS_DEV) send({t:"admin_roles_list"});

  const r1 = $("moderationRefresh");
  if (r1) r1.addEventListener("click", () => send({t:"moderation_list"}));
  const r2 = $("adminRolesRefresh");
  if (r2) r2.addEventListener("click", () => send({t:"admin_roles_list"}));

  const reportClose = $("communityReportClose");
  if (reportClose) reportClose.addEventListener("click", () => $("communityReportDialog").close());
  const reportCancel = $("communityReportCancel");
  if (reportCancel) reportCancel.addEventListener("click", () => $("communityReportDialog").close());

  const reportForm = $("communityReportForm");
  if (reportForm) {
    reportForm.addEventListener("submit", event => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) return;
      send({
        t:"report_submit",
        target:$("communityReportDialog").dataset.target,
        category:$("communityReportCategory").value,
        details:$("communityReportDetails").value.trim()
      });
    });
  }
}

ProfileUI.mount({
  getUsername: () => SELF,
  send,
  toast: showLfgToast,
  openProfile: () => tab("profile"),
  openDM: (nick, name) => openDm(nick, name || nick),
  reportUser: (nick, name) => openCommunityReport(nick, name),
  goBack: () => {
    PROFILE_VIEW_TARGET = null;
    try { ProfileUI.returnToSelf(); } catch (e) {}
    tab(PROFILE_PREVIOUS_TAB || "home");
  }
});

/* ---------- salas (removido: sem lobby) ---------- */
function renderRooms(list){
  const box = $("roomList"); box.textContent = "";
  let current = "lobby";
  try { current = Lobby.getRoom(); } catch (e) {}
  list.forEach(r => {
    const c = el("div", null, "card thread"); c.append(el("div", r.name + " · " + r.count + " online"));
    const b = el("button", r.id === current ? "Você está aqui" : "Entrar"); b.disabled = r.id === current;
    b.onclick = () => { send({t:"room", id:r.id}); };
    c.append(b); box.append(c);
  });
}

/* ---------- loja e inventário ---------- */
function renderItems(){
  const shop = $("shopItems"), inv = $("invItems"); if (!shop || !inv) return; shop.textContent = ""; inv.textContent = "";
  Object.entries(SHOP).forEach(([id, it]) => {
    const owned = ME.owned.includes(id), on = ME.equip[it.slot] === id, row = el("div", null, "item");
    const icon = it.slot === "hat" ? el("span", it.value, "ico") : el("span", "", "sw");
    if (it.slot === "color") icon.style.background = it.value;
    row.append(icon, el("span", it.name + (it.slot === "hat" ? " (acessório)" : " (cor)"), "nm"));
    let b;
    if (!owned){ b = el("button", it.price + " moedas"); b.disabled = ME.coins < it.price; b.onclick = () => send({t:"buy", id}); }
    else { b = el("button", on ? (it.slot === "hat" ? "Tirar" : "Em uso") : "Usar"); b.disabled = on && it.slot !== "hat";
           b.onclick = () => send(on ? {t:"equip", id, off:true} : {t:"equip", id}); }
    row.append(b); (owned ? inv : shop).append(row);
  });
  if (!shop.childElementCount) shop.textContent = "Você já tem todos os itens!";
}

/* ---------- procurar duo ---------- */
function lfgStorageKey(){ return "society_lfg_details_" + SELF; }
function loadLfgDetails(){
  try {
    const stored = localStorage.getItem(lfgStorageKey());
    LFG_DETAILS = stored ? JSON.parse(stored) : {};
    if (!LFG_DETAILS || typeof LFG_DETAILS !== "object" || Array.isArray(LFG_DETAILS)) LFG_DETAILS = {};
  } catch (error) {
    console.error("Não foi possível carregar os detalhes locais dos anúncios.", error);
    LFG_DETAILS = {};
    showLfgToast("Não foi possível carregar os detalhes salvos dos seus anúncios.");
  }
}
function saveLfgDetails(){
  try {
    localStorage.setItem(lfgStorageKey(), JSON.stringify(LFG_DETAILS));
    return true;
  } catch (error) {
    console.error("Não foi possível salvar os detalhes locais do anúncio.", error);
    showLfgToast("O anúncio foi enviado, mas os detalhes opcionais não puderam ser salvos neste dispositivo.");
    return false;
  }
}
function showLfgToast(message){
  const toast = $("lfgToast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(LFG_TOAST_TIMER);
  LFG_TOAST_TIMER = setTimeout(() => toast.classList.remove("visible"), 3200);
}
function lfgDetails(player){
  const local = LFG_DETAILS[player.nick] || {};
  return {
    ...local,
    desiredRank:player.role || local.desiredRank,
    winRate:player.win_rate !== undefined && player.win_rate !== null ? player.win_rate : local.winRate,
    matches:player.matches || local.matches,
    message:player.message || local.message
  };
}
function formatLfgWinRate(value){
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString("pt-BR", {maximumFractionDigits:1}) : value;
}
function availabilityLabel(player, details){
  if (!player.online) return "Offline";
  if (details.availability) return details.availability;
  const advertised = (player.hour || "").toLocaleLowerCase("pt-BR");
  if (advertised === "agora") return "Agora";
  if (advertised === "hoje") return "Hoje";
  if (advertised === "mais tarde") return "Mais tarde";
  return player.hour ? "Horário específico" : "Agora";
}
function availabilityClass(player, details){
  if (!player.online) return "lfg-status-offline";
  return availabilityLabel(player, details) === "Agora" ? "lfg-status-now" : "lfg-status-soon";
}
function openLfgForm(editing){
  if (IS_GUEST) { guestPrompt("Crie uma conta para publicar anúncios de duo."); return; }
  const dialog = $("lfgFormDialog");
  $("lfgForm").reset();
  $("lfgFormError").textContent = "";
  $("lfgFormTitle").textContent = editing ? "Editar anúncio" : "Criar anúncio";
  if (editing && SELF) {
    const own = LFG.find(player => player.nick === SELF);
    const details = lfgDetails(own);
    if (own) {
      $("lfgRank").value = own.rank || "";
      $("lfgMode").value = own.mode || "Ranked";
      $("lfgHour").value = details.hour || own.hour || "";
      $("lfgGid").value = own.gid || "";
      $("lfgDesiredRank").value = details.desiredRank || "Qualquer";
      $("lfgAvailability").value = details.availability || "Agora";
      $("lfgMessage").value = details.message || "";
      $("lfgWinRate").value = details.winRate || "";
      $("lfgMatches").value = details.matches || "";
    }
  } else {
    $("lfgRank").value = PROFILE.rank || "";
    $("lfgGid").value = PROFILE.gid || "";
  }
  updateLfgForm();
  dialog.showModal();
}
function closeLfgForm(){ $("lfgFormDialog").close(); }
function updateLfgForm(){
  if (!$("lfgAvailability")) return;
  const availability = $("lfgAvailability").value;
  $("lfgHourField").hidden = availability !== "Horário específico";
  $("lfgHour").required = availability === "Horário específico";
  $("lfgCharCount").textContent = $("lfgMessage").value.length + "/160";
  const rank = $("lfgRank").value.trim() || "Seu rank";
  const desired = $("lfgDesiredRank").value;
  const mode = $("lfgMode").value;
  const available = availability === "Horário específico" ? $("lfgHour").value.trim() || "Defina o horário" : availability;
  const message = $("lfgMessage").value.trim() || "Ainda não adicionou uma mensagem.";
  const stats = [$("lfgWinRate").value && formatLfgWinRate($("lfgWinRate").value) + "% WR",
    $("lfgMatches").value && Number($("lfgMatches").value).toLocaleString("pt-BR") + " partidas"].filter(Boolean).join(" · ");
  $("lfgPreview").replaceChildren(el("p", rank + " · " + mode, "lfg-preview-card"),
    el("p", "Busca: " + desired + " · Disponibilidade: " + available, "lfg-preview-card"),
    ...(stats ? [el("p", stats, "lfg-preview-card")] : []),
    el("p", message, "lfg-preview-card"));
}
function submitLfg(event){
  event.preventDefault();
  const rank = $("lfgRank").value.trim();
  const availability = $("lfgAvailability").value;
  const hour = $("lfgHour").value.trim();
  if (!rank) { $("lfgFormError").textContent = "Informe seu rank para publicar o anúncio."; $("lfgRank").focus(); return; }
  if (availability === "Horário específico" && !hour) { $("lfgFormError").textContent = "Informe o horário em que estará disponível."; $("lfgHour").focus(); return; }
  const winRate = $("lfgWinRate").value.trim();
  const matches = $("lfgMatches").value.trim();
  if (winRate && (!Number.isFinite(Number(winRate.replace(",", "."))) || Number(winRate.replace(",", ".")) < 0 || Number(winRate.replace(",", ".")) > 100)) {
    $("lfgFormError").textContent = "O Win Rate deve estar entre 0% e 100%."; $("lfgWinRate").focus(); return;
  }
  if (matches && (!Number.isInteger(Number(matches)) || Number(matches) <= 0)) {
    $("lfgFormError").textContent = "Informe um número válido de partidas."; $("lfgMatches").focus(); return;
  }
  if (!ws || ws.readyState !== WebSocket.OPEN || !SELF) {
    $("lfgFormError").textContent = "Sua conexão foi interrompida. Entre novamente para publicar o anúncio.";
    return;
  }

  const mode = $("lfgMode").value;
  LFG_DETAILS[SELF] = {
    desiredRank: $("lfgDesiredRank").value,
    availability,
    hour: availability === "Horário específico" ? hour : ""
  };
  saveLfgDetails();
  send({t:"lfg_post", rank, role:$("lfgDesiredRank").value, mode,
    hour:availability === "Horário específico" ? hour : availability,
    gid:$("lfgGid").value.trim(),
    win_rate:winRate ? Number(winRate.replace(",", ".")) : "",
    matches:matches ? Number(matches) : "",
    message:$("lfgMessage").value.trim()});
  closeLfgForm();
  showLfgToast("Anúncio publicado! Ele ficará ativo por até 3 horas.");
}
function clearLfgFilters(){
  $("lfgSearch").value = "";
  $("fRank").value = "";
  $("fMode").value = "";
  $("fAvailability").value = "";
  renderLfg();
}
function removeOwnLfg(){
  if (!confirm("Remover seu anúncio ativo?")) return;
  if (LFG_DETAILS[SELF]) {
    delete LFG_DETAILS[SELF];
    saveLfgDetails();
  }
  send({t:"lfg_del"});
  showLfgToast("Seu anúncio foi removido.");
}
function openLfgProfile(player){
  LFG_PROFILE_TARGET = player.nick;
  $("lfgProfileName").textContent = player.display;
  if (player.nick !== SELF) {
    $("lfgProfileContent").textContent = "Carregando perfil…";
    $("lfgProfileDialog").showModal();
    send({t:"profile_view", nick:player.nick});
    return;
  }
  const details = lfgDetails(player);
  $("lfgProfileContent").replaceChildren(
    ProfileUI.createAvatar({
      display_name:player.display, username:player.nick, avatar:player.avatar
    }, "profile-dialog-avatar"),
    el("h3", player.display),
    el("div", "Rank: " + (player.rank || "Não informado")),
    el("div", "Modo: " + (player.mode || "Não informado")),
    el("div", "Status: " + availabilityLabel(player, details)),
    el("div", "Herói principal: " + (player.hero || "Não informado")),
    el("div", "Sobre: " + (player.bio || "Este jogador ainda não preencheu o perfil.")),
    el("small", "Estatísticas de Win Rate e partidas não estão disponíveis no perfil atual.")
  );
  $("lfgProfileDialog").showModal();
}
function fillLfgProfile(message){
  const profile = message.p || {};
  const content = $("lfgProfileContent");
  if (profile.is_private && !profile.details_hidden) {
    content.replaceChildren(
      el("div", "@" + profile.username),
      el("p", "Este jogador mantém o perfil privado.")
    );
    appendReportButton(content, message.nick, profile.display_name || profile.username);
    return;
  }
  if (profile.details_hidden) {
    const avatarEl = ProfileUI.createAvatar(profile, "profile-dialog-avatar");
    content.replaceChildren(
      avatarEl,
      el("h3", profile.display_name || profile.username || "Jogador"),
      el("p", "🔒 Este perfil é " +
        (profile.visibility === "friends" ? "visível apenas para amigos." : "privado."))
    );
    appendReportButton(content, message.nick, profile.display_name || profile.username);
    return;
  }
  content.replaceChildren(
    ProfileUI.createAvatar(profile, "profile-dialog-avatar"),
    el("h3", profile.display_name || profile.username || "Jogador"),
    el("div", "Rank: " + (profile.rank || "Não informado")),
    el("div", "Função principal: " + (profile.game_role || "Não informada")),
    el("div", "Herói principal: " + (profile.hero || "Não informado")),
    el("div", "Sobre: " + (profile.bio || "Este jogador ainda não preencheu o perfil.")),
    el("small", "Estatísticas de Win Rate e partidas não estão disponíveis no perfil atual.")
  );
  appendReportButton(content, message.nick, profile.display_name || profile.username);
}
function setOwnLfgSection(player){
  const section = $("lfgOwnSection");
  if (!section) return;
  if (!player) { section.hidden = true; section.replaceChildren(); return; }
  section.hidden = false;
  const details = lfgDetails(player);
  const remaining = Math.max(0, 10800 - (Date.now() / 1000 - player.ts));
  const hours = Math.floor(remaining / 3600), minutes = Math.floor(remaining % 3600 / 60);
  const timeLeft = hours ? hours + "h " + minutes + "min" : minutes + "min";
  section.replaceChildren(
    el("div", null, "lfg-own-top"),
    el("div", (player.rank || "Rank não informado") + " · " + (player.mode || "Modo não informado"), "lfg-own-details"),
    el("div", details.message || ("Procurando duo · " + availabilityLabel(player, details)), "lfg-player-message"),
    el("div", "◉ " + (details.views || 0) + " visualizações　 ·　 ⏱ Expira em " + timeLeft, "lfg-own-meta")
  );
  const title = section.querySelector(".lfg-own-top");
  title.append(el("span"), el("b", "SEU ANÚNCIO ESTÁ ATIVO"));
  const actions = el("div", null, "lfg-own-actions");
  const edit = el("button", "Editar", "lfg-secondary");
  edit.type = "button";
  edit.onclick = () => openLfgForm(true);
  const remove = el("button", "Remover", "lfg-danger");
  remove.type = "button";
  remove.onclick = removeOwnLfg;
  actions.append(edit, remove);
  section.append(actions);
}
function rankTier(value){
  const rank = (value || "").toLowerCase();
  if (rank.includes("glorioso")) return "Mítico Glorioso";
  if (rank.includes("honrado")) return "Mítico Honrado";
  if (rank.includes("mítico") || rank.includes("mythic")) return "Mítico";
  if (rank.includes("lenda") || rank.includes("legend")) return "Lenda";
  if (rank.includes("épico") || rank.includes("epic")) return "Épico";
  return "";
}
function renderRecommendations(){
  const box = $("lfgRecommended");
  if (!box) return;
  box.textContent = "";
  const own = LFG.find(player => player.nick === SELF);
  const myRank = rankTier((own && own.rank) || PROFILE.rank);
  const recommendations = LFG.filter(player => player.nick !== SELF && player.online)
    .sort((a, b) => Number(rankTier(b.rank) === myRank) - Number(rankTier(a.rank) === myRank))
    .slice(0, 3);
  $("lfgRecommendedHint").textContent = myRank ? "Selecionados por atividade e rank semelhante" : "Jogadores online com anúncio ativo";
  if (!recommendations.length) {
    box.append(el("p", "Ainda não há outros jogadores online com anúncio ativo. Volte em breve!", "lfg-recommended-empty"));
    return;
  }
  recommendations.forEach(player => {
    const card = el("article", null, "lfg-recommended-card");
    const top = el("div", null, "lfg-recommended-top");
    const details = lfgDetails(player);
    top.append(ProfileUI.createAvatar({
      display_name: player.display, username: player.nick, avatar: player.avatar
    }, "lfg-avatar"), el("h4", player.display));
    const similar = myRank && rankTier(player.rank) === myRank;
    card.append(top, el("p", (player.rank || "Rank não informado") + " · " + (player.mode || "Modo não informado")),
      el("p", (details.winRate !== undefined && details.winRate !== "" ? formatLfgWinRate(details.winRate) + "% WR" : "WR não informado") +
        (details.matches ? " · " + Number(details.matches).toLocaleString("pt-BR") + " partidas" : ""), ""),
      el("span", similar ? "Rank semelhante ao seu" : "Online agora", "lfg-recommend-reason"));
    const view = el("button", "Ver perfil", "lfg-secondary");
    view.type = "button";
    view.onclick = () => openLfgProfile(player);
    card.append(view);
    box.append(card);
  });
}
const ago = ts => { const m = Math.floor((Date.now() / 1000 - ts) / 60); return m < 1 ? "agora" : m < 60 ? m + " min" : Math.floor(m / 60) + " h"; };
function renderLfg(){
  const box = $("lfgList");
  if (!box) return;
  box.textContent = "";
  $("lfgLoading").hidden = LFG_LOADED;
  if (!LFG_LOADED) return;
  const search = $("lfgSearch").value.trim().toLocaleLowerCase("pt-BR");
  const rankFilter = $("fRank").value;
  const modeFilter = $("fMode").value;
  const availabilityFilter = $("fAvailability").value;
  const own = LFG.find(player => player.nick === SELF);
  $("lfgActivityCount").textContent = LFG.length + (LFG.length === 1 ? " jogador" : " jogadores");
  $("lfgResultCount").textContent = LFG.length + (LFG.length === 1 ? " jogador encontrado" : " jogadores encontrados");
  setOwnLfgSection(own);
  renderRecommendations();
  const list = LFG.filter(player => {
    const details = lfgDetails(player);
    const desiredAvailability = availabilityLabel(player, details);
    const searchable = [player.display, player.rank, player.mode, player.role, player.hour,
      details.message, details.desiredRank, details.availability, details.winRate, details.matches].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR");
    return (!search || searchable.includes(search)) &&
      (!rankFilter || rankTier(player.rank) === rankFilter) &&
      (!modeFilter || player.mode === modeFilter) &&
      (!availabilityFilter || (availabilityFilter === "offline" ? !player.online : desiredAvailability === availabilityFilter));
  });
  $("lfgResultCount").textContent = list.length + (list.length === 1 ? " jogador encontrado" : " jogadores encontrados");
  $("lfgEmpty").hidden = list.length > 0;
  list.forEach(p => {
    const details = lfgDetails(p);
    const card = el("article", null, "lfg-player-card");
    const main = el("div", null, "lfg-player-main");
    const top = el("div", null, "lfg-player-top");
    const name = el("div", null, "lfg-player-name");
    const status = availabilityLabel(p, details);
    const nameEl = el("h4", p.display);
    if (window.RoleColors) window.RoleColors.apply(nameEl, { role: p.account_role, name_color: p.name_color });
    name.append(nameEl, el("span", status === "Agora" ? "Online · Disponível agora" :
      p.online ? "Online · " + status : "Offline", "lfg-status " + availabilityClass(p, details)));
    top.append(ProfileUI.createAvatar({
      display_name: p.display, username: p.nick, avatar: p.avatar
    }, "lfg-avatar"), name);
    main.append(top, el("p", p.rank || "Rank não informado", "lfg-player-rank"));
    const stats = el("div", null, "lfg-player-stats");
    if (details.winRate !== undefined && details.winRate !== "") stats.append(el("span", formatLfgWinRate(details.winRate) + "% WR"));
    if (details.matches) stats.append(el("span", Number(details.matches).toLocaleString("pt-BR") + " partidas"));
    if (!stats.childElementCount) stats.append(el("span", p.hero ? "Main: " + p.hero : "Estatísticas não informadas"));
    const tags = el("div", null, "lfg-player-tags");
    tags.append(el("span", "🎮 " + (p.mode || "Modo não informado")));
    tags.append(el("span", "🏅 Busca: " + (details.desiredRank || p.role || "Qualquer")));
    if (p.hour && p.hour !== "Agora" && p.hour !== "Hoje" && p.hour !== "Mais tarde") tags.append(el("span", "⏰ " + p.hour));
    main.append(stats, tags);
    if (details.message || p.bio) main.append(el("p", details.message || p.bio, "lfg-player-message"));
    main.append(el("small", "Anúncio publicado " + ago(p.ts), "lfg-muted"));
    const actions = el("div", null, "lfg-player-actions");
    const invite = el("button", "Convidar para jogar", "lfg-invite");
    invite.type = "button";
    invite.disabled = p.nick === SELF || !p.online;
    invite.onclick = () => {
      showLfgToast("Conversa aberta com " + p.display + " para combinar a partida.");
      openDm(p.nick, p.display);
    };
    const profile = el("button", "Ver perfil", "lfg-secondary");
    profile.type = "button";
    profile.onclick = () => openLfgProfile(p);
    actions.append(invite, profile);
    card.append(main, actions);
    box.append(card);
  });
}
/* LFG saiu da Fase 2: os elementos podem não existir; guardar tudo para
   não abortar o initializeApp (o router de heróis é registrado depois). */
if ($("lfgAvailability")) $("lfgAvailability").onchange = updateLfgForm;
if ($("lfgSearch")) $("lfgSearch").oninput = renderLfg;
["fRank", "fMode", "fAvailability"].forEach(id => { const elx = $(id); if (elx) elx.onchange = renderLfg; });
setInterval(() => {
  if (SELF && $("lfgOwnSection") && !$("lfgOwnSection").hidden) {
    setOwnLfgSection(LFG.find(player => player.nick === SELF));
  }
}, 60000);

/* ---------- MENSAGENS DIRETAS (DM) ---------- */
function setUnread(n){ UNREAD = n; $("dmBadge").textContent = n > 0 ? n : ""; }

function dmFormatRelativeShort(ts){
  if (!ts) return "";
  const now = Date.now() / 1000;
  const diff = Math.max(0, now - ts);
  if (diff < 60) return "agora";
  if (diff < 3600) return Math.floor(diff / 60) + " min";
  if (diff < 86400) return Math.floor(diff / 3600) + " h";
  if (diff < 7 * 86400) return Math.floor(diff / 86400) + " d";
  if (diff < 30 * 86400) return Math.floor(diff / (7 * 86400)) + " sem";
  if (diff < 365 * 86400) return Math.floor(diff / (30 * 86400)) + " mês";
  return Math.floor(diff / (365 * 86400)) + " a";
}

function setDmAvatar(container, profile){
  if (!container) return;
  container.replaceChildren();
  const name = profile.display_name || profile.username || "?";
  const initial = name.slice(0, 1).toUpperCase();
  const url = profile.avatar || "";
  if (url) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    img.loading = "lazy";
    img.onerror = () => { container.textContent = initial; };
    container.append(img);
  } else {
    container.textContent = initial;
  }
}

function dmRenderThreadList(){
  const box = $("dmListBody") || $("dmList");
  if (!box) return;
  box.textContent = "";

  const query = DM_SEARCH.trim().toLocaleLowerCase("pt-BR");
  const filtered = DM_THREADS.filter(t => {
    if (DM_FILTER === "unread" && !(t.unread > 0)) return false;
    if (query) {
      const haystack = ((t.name || "") + " " + (t.nick || "") + " " + (t.last || ""))
        .toLocaleLowerCase("pt-BR");
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    const empty = el("div", null, "dm-empty");
    if (query) {
      empty.append(el("b", "Nada encontrado"));
      empty.append(el("small", "Tente outro nome ou limpe a busca."));
    } else if (DM_FILTER === "unread") {
      empty.append(el("b", "Nenhuma mensagem não lida"));
      empty.append(el("small", "Você está em dia com suas conversas."));
    } else {
      empty.append(el("b", "Nenhuma conversa ainda"));
      empty.append(el("small", "Toque em Chamar em um anúncio da aba Procurar duo para começar."));
    }
    box.append(empty);
    return;
  }

  filtered.forEach(t => {
    const unread = t.unread > 0;
    const btn = el("button", null, "dm-thread" + (unread ? " is-unread" : ""));
    btn.type = "button";
    btn.dataset.userId = t.nick;
    btn.setAttribute("aria-label",
      (unread ? t.unread + " mensagens não lidas de " : "") + t.name);

    const av = el("span", null, "dm-thread-avatar");
    setDmAvatar(av, { display_name: t.name, username: t.nick, avatar: t.avatar });
    btn.append(av);

    const copy = el("span", null, "dm-thread-copy" + (unread ? " is-unread" : ""));
    const peerName = el("b", t.name);
    if (window.RoleColors) window.RoleColors.apply(peerName, t);
    copy.append(peerName);
    copy.append(el("span", (t.last || "Sem mensagens ainda").slice(0, 80), "dm-thread-preview"));
    btn.append(copy);

    const meta = el("span", null, "dm-thread-meta");
    if (t.ts) meta.append(el("span", dmFormatRelativeShort(t.ts), "dm-thread-time"));
    if (unread) meta.append(el("span", String(t.unread > 99 ? "99+" : t.unread), "dm-thread-unread"));
    btn.append(meta);

    btn.onclick = () => openDm(t.nick, t.name);
    box.append(btn);
  });
}

function renderThreads(list, unread){
  setUnread(unread);
  DM_THREADS = Array.isArray(list) ? list : [];
  dmRenderThreadList();
}

(function setupDmListControls(){
  const search = $("dmSearchInput");
  if (search) {
    search.addEventListener("input", () => {
      DM_SEARCH = search.value;
      dmRenderThreadList();
    });
  }
  document.querySelectorAll("[data-dm-filter]").forEach(chip => {
    chip.addEventListener("click", () => {
      DM_FILTER = chip.dataset.dmFilter || "all";
      document.querySelectorAll("[data-dm-filter]").forEach(c => {
        c.setAttribute("aria-pressed", String(c === chip));
      });
      dmRenderThreadList();
    });
  });
})();

function openDm(nick, name){
  if (IS_GUEST) { guestPrompt("Crie uma conta para enviar mensagens."); return; }
  tab("dm");
  DM.with = nick;
  DM.name = name;
  $("dmList").style.display = "none";
  $("dmChat").style.display = "block";
  $("dmWith").textContent = name;
  $("dmMsgs").textContent = "";

  const chat = $("dmChat");
  if (chat) chat.dataset.userId = String(nick);

  const match = LFG.find(player => player.nick === nick);
  setDmAvatar($("dmWithAvatar"), {
    display_name: name,
    username: nick,
    avatar: match ? match.avatar : ""
  });

  const status = $("dmWithStatus");
  if (status) status.textContent = "visto por último recentemente";

  send({t:"dm_open", with:nick});
}

window.addEventListener("dm:new-conversation", event => {
  const user = event.detail && event.detail.user;
  if (!user) return;
  const nick = user.nick || user.username || user.id || user.userId || user.user_id;
  if (!nick) return;
  openDm(String(nick), user.display_name || user.name || user.displayName || String(nick));
});

function openDmProfile(){
  if (!DM.with) return;

  const bridge = window.DmProfileBridge;
  if (bridge && typeof bridge.openProfile === "function") {
    try {
      if (bridge.openProfile()) return;
    } catch (e) {
      console.error("[app] DmProfileBridge.openProfile:", e);
    }
  }

  DM_PROFILE_TARGET = DM.with;
  $("dmProfileName").textContent = DM.name || DM.with;
  $("dmProfileContent").textContent = "Carregando perfil...";
  $("dmProfileDialog").showModal();
  send({t:"profile_view", nick:DM.with});
}

function fillDmProfile(message){
  const profile = message.p || {};
  const content = $("dmProfileContent");

  try {
    if (window.ProfileUI && typeof ProfileUI.createProfileSummary === "function") {
      const summary = ProfileUI.createProfileSummary(profile, { nick: message.nick });
      content.replaceChildren(summary);
      appendReportButton(content, message.nick, profile.display_name || profile.username);
      return;
    }
  } catch (e) {
    console.error("[app] createProfileSummary:", e);
  }

  if (profile.details_hidden) {
    content.replaceChildren(
      ProfileUI.createAvatar(profile, "profile-dialog-avatar"),
      el("h3", profile.display_name || profile.username || "Jogador"),
      el("p", "🔒 Este perfil é " +
        (profile.visibility === "friends" ? "visível apenas para amigos." : "privado."))
    );
    appendReportButton(content, message.nick, profile.display_name || profile.username);
    return;
  }
  if (profile.is_private) {
    content.replaceChildren(
      el("div", "@" + profile.username),
      el("p", "Este jogador mantém o perfil privado.")
    );
    appendReportButton(content, message.nick, profile.display_name || profile.username);
    return;
  }
  content.replaceChildren(
    ProfileUI.createAvatar(profile, "profile-dialog-avatar"),
    el("h3", profile.display_name || profile.username || "Jogador"),
    el("div", "Rank: " + (profile.rank || "Não informado")),
    el("div", "Função principal: " + (profile.game_role || "Não informada")),
    el("div", "Herói principal: " + (profile.hero || "Não informado")),
    el("div", "Sobre: " + (profile.bio || "Este jogador ainda não preencheu o perfil."))
  );
  appendReportButton(content, message.nick, profile.display_name || profile.username);
}

function dmDayKey(ts) {
  const date = new Date(Number(ts) * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}

function dmFormatDay(ts) {
  const date = new Date(Number(ts) * 1000);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const thatDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today - thatDay) / 86400000);

  if (diffDays === 0) return "Hoje";
  if (diffDays === 1) return "Ontem";

  if (diffDays > 1 && diffDays < 7) {
    const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long" }).format(date);
    return weekday.charAt(0).toLocaleUpperCase("pt-BR") + weekday.slice(1);
  }

  if (date.getFullYear() === now.getFullYear()) {
    const formatted = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long" }).format(date);
    return formatted.charAt(0).toLocaleUpperCase("pt-BR") + formatted.slice(1);
  }

  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric" }).format(date);
}

function dmMaybeInsertDaySeparator(ts) {
  const effectiveTs = (ts != null && !Number.isNaN(Number(ts)))
    ? Number(ts)
    : Math.floor(Date.now() / 1000);

  const key = dmDayKey(effectiveTs);
  if (!key || key === DM_LAST_DAY_KEY) return false;
  DM_LAST_DAY_KEY = key;

  const box = $("dmMsgs");
  if (!box) return false;

  const label = dmFormatDay(effectiveTs);
  const separator = el("div", null, "dm-day-separator");
  separator.setAttribute("role", "separator");
  separator.setAttribute("aria-label", label);
  separator.append(el("span", label));
  box.append(separator);
  return true;
}

function dmResetDayTracking() {
  DM_LAST_DAY_KEY = null;
}

function addBubble(from, text, ts, msgId){
  dmMaybeInsertDaySeparator(ts);

  const isMine = from === SELF;
  const bubble = el("div", null, "bub" + (isMine ? " me" : ""));
  if (msgId != null) bubble.dataset.msgId = String(msgId);

  bubble.append(el("div", text, "bub-text"));

  const meta = el("span", null, "bub-meta");
  const when = ts ? new Date(ts * 1000) : new Date();
  const hh = String(when.getHours()).padStart(2, "0");
  const mm = String(when.getMinutes()).padStart(2, "0");
  meta.append(el("span", hh + ":" + mm));
  if (isMine) meta.append(el("span", "✓✓", "bub-checks"));
  bubble.append(meta);

  const actions = document.createElement("button");
  actions.type = "button";
  actions.className = "bub-actions";
  actions.setAttribute("aria-label", "Ações da mensagem");
  actions.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
  actions.addEventListener("click", (e) => {
    e.stopPropagation();
    const r = actions.getBoundingClientRect();
    openDmMsgMenu(r.left + r.width / 2, r.bottom + 4, bubble);
  });
  bubble.append(actions);

  bubble.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openDmMsgMenu(e.clientX, e.clientY, bubble);
  });

  $("dmMsgs").append(bubble);
  $("dmMsgs").scrollTop = 1e9;
}

let DM_MSG_MENU = null;
let DM_MSG_MENU_TARGET = null;

function openDmMsgMenu(x, y, bubble){
  closeDmMsgMenu();
  DM_MSG_MENU_TARGET = bubble;

  const id = bubble.dataset.msgId;
  const isMine = bubble.classList.contains("me");
  const text = bubble.querySelector(".bub-text")?.textContent || "";

  const menu = el("div", null, "dm-msg-menu");
  menu.setAttribute("role", "menu");

  const copyBtn = el("button", null, "dm-msg-menu-item");
  copyBtn.type = "button";
  copyBtn.append(el("span", "📋", "dm-msg-menu-icon"), el("span", "Copiar"));
  copyBtn.onclick = () => {
    navigator.clipboard?.writeText(text).catch(() => {});
    closeDmMsgMenu();
  };
  menu.append(copyBtn);

  if (isMine && id) {
    const delBtn = el("button", null, "dm-msg-menu-item dm-msg-menu-danger");
    delBtn.type = "button";
    delBtn.append(el("span", "🗑️", "dm-msg-menu-icon"), el("span", "Apagar"));
    delBtn.onclick = () => {
      closeDmMsgMenu();
      deleteDmMessage(id, bubble);
    };
    menu.append(delBtn);
  }

  document.body.append(menu);

  const rect = menu.getBoundingClientRect();
  const maxX = window.innerWidth - rect.width - 8;
  const maxY = window.innerHeight - rect.height - 8;
  menu.style.left = Math.max(8, Math.min(x, maxX)) + "px";
  menu.style.top  = Math.max(8, Math.min(y, maxY)) + "px";

  DM_MSG_MENU = menu;
}

function closeDmMsgMenu(){
  if (DM_MSG_MENU) {
    DM_MSG_MENU.remove();
    DM_MSG_MENU = null;
  }
  DM_MSG_MENU_TARGET = null;
}

function deleteDmMessage(id, bubble){
  if (!confirm("Apagar esta mensagem para todos?")) return;
  send({ t: "dm_delete", id });
  bubble.classList.add("is-removing");
  setTimeout(() => bubble.remove(), 180);
}

document.addEventListener("click", (e) => {
  if (DM_MSG_MENU && !DM_MSG_MENU.contains(e.target)) closeDmMsgMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDmMsgMenu();
});
window.addEventListener("resize", closeDmMsgMenu);
$("dmMsgs")?.addEventListener("scroll", closeDmMsgMenu);

function openChat(m){
  if (DM.with !== m.nick) return;
  DM.name = m.name || DM.name;
  $("dmWith").textContent = DM.name;

  const chat = $("dmChat");
  if (chat) chat.dataset.userId = String(m.nick);

  setDmAvatar($("dmWithAvatar"), m.profile || { display_name: DM.name, username: m.nick });

  const status = $("dmWithStatus");
  if (status) {
    status.textContent = m.profile && m.profile.rank
      ? "Rank " + m.profile.rank
      : "visto por último recentemente";
  }

  dmResetDayTracking();
  $("dmMsgs").textContent = "";
  m.msgs.forEach(x => addBubble(x.from, x.m, x.ts, x.id));
  if (!m.msgs.length) $("dmMsgs").append(el("small", "Nenhuma mensagem ainda. Diga oi!"));

  sendProfileToDmBridge(m.profile, m.nick);
}

function onDm(m){
  const other = m.from === SELF ? m.to : m.from;
  if (DM.with === other && $("dmChat").style.display !== "none"){
    addBubble(m.from, m.m, m.ts, m.id);
    if (m.from !== SELF) send({t:"dm_seen", nick:other});
  } else if (m.from !== SELF) {
    setUnread(UNREAD + 1);
  }
}

function sendDm(){ const v = $("dmInput").value.trim(); if (v && DM.with){ send({t:"dm_send", to:DM.with, m:v}); $("dmInput").value = ""; } }

/* ---------- perfil, quiz, configurações ---------- */
function profileUpdated(){
  ProfileUI.setProfile(PROFILE, SELF);
  if (LFG_LOADED) send({t:"lfg_list"});
}
function fillProfile(saved){
  if (saved) profileUpdated();
  else ProfileUI.renderProfile(PROFILE, SELF);
}

/* ---------- painéis dentro do jogo (salas, loja, inventário) ---------- */
const PTITLES = {rooms:"Salas", shop:"Loja", inv:"Inventário"}, PIDS = {rooms:"roomList", shop:"shopItems", inv:"invItems"};
function openPanel(n){
  if (n === "look") {
    try { Lobby.openAppearance(); } catch (e) { console.error("[lobby]", e); }
    return;
  }
  if (n === "act") {
    try { Lobby.openActionMenu(); } catch (e) { console.error("[lobby]", e); }
    return;
  }
  const panel = $("panel");
  const title = $("pTitle");
  if (panel.classList.contains("open") && title.dataset.n === n) return closePanel();
  closeCard();
  document.querySelectorAll(".pp").forEach(d => {
    d.style.display = d.id === PIDS[n] ? "block" : "none";
  });
  title.textContent = PTITLES[n];
  title.dataset.n = n;
  panel.classList.add("open");
  if (n === "rooms") send({t:"room_list"});
}
function closePanel(){ $("panel").classList.remove("open"); }
function closeCard(){ $("pcard").classList.remove("open"); }

document.querySelectorAll("#hud button").forEach(b => b.onclick = () => openPanel(b.dataset.p));

function showCard(nick){
  let players;
  try { players = Lobby.getPlayers(); } catch (e) { return; }
  const p = players[nick]; if (!p) return; closePanel();
  const c = $("pcard"); c.textContent = ""; c.append(el("b", p.name), el("div", "Carregando perfil…", "cinfo"));
  const row = el("div", null, "crow");
  if (nick !== SELF){
    const b = el("button", "Enviar mensagem"); b.onclick = () => { closeCard(); openDm(nick, p.name); }; row.append(b);
    const report = el("button", "Denunciar"); report.className = "community-report-trigger";
    report.onclick = () => openCommunityReport(nick, p.name); row.append(report);
  }
  const x = el("button", "Fechar"); x.onclick = closeCard; row.append(x); c.append(row);
  c.classList.add("open"); send({t:"profile_view", nick});
}
function fillCard(m){
  const i = document.querySelector("#pcard .cinfo"); if (!i) return; i.textContent = "";
  const profile = m.p || {};
  i.append(ProfileUI.createAvatar(profile, "profile-dialog-avatar"), el("b", profile.display_name || profile.username || m.nick));
  if (profile.details_hidden) {
    i.append(el("div", "🔒 Este perfil é " +
      (profile.visibility === "friends" ? "visível apenas para amigos." : "privado.")));
    return;
  }
  if (profile.is_private) {
    i.append(el("div", "Este jogador mantém o perfil privado."));
    return;
  }
  [profile.rank, profile.game_role, profile.hero].filter(Boolean).forEach(x => i.append(el("span", x, "tag")));
  if (profile.bio) i.append(el("div", profile.bio));
  if (!profile.rank && !profile.game_role && !profile.hero && !profile.bio) i.append(el("div", "Este jogador ainda não preencheu o perfil."));
}

/* ---------- ROUTER DE HERÓIS (#/heroi/<slug>) ---------- */
function abrirHeroiPorSlug(slug) {
  if (!slug) return;
  slug = String(slug).toLowerCase().replace(/\/+$/, '');

  function tentarAbrir(nome) {
    if (!nome) return false;
    if (window.SocietyHero && typeof window.SocietyHero.open === 'function') {
      try { window.SocietyHero.open(nome, null, 'overview'); return true; }
      catch (e) { console.error('[router] SocietyHero.open falhou:', e); }
    }
    if (window.Society && typeof window.Society.openHero === 'function') {
      try { window.Society.openHero(nome, null, 'overview'); return true; }
      catch (e) { console.error('[router] Society.openHero falhou:', e); }
    }
    console.warn('[router] nenhum handler disponível para abrir:', nome);
    return false;
  }

  const norm = function (s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  };

  const list = window.HERO_CATALOG || [];
  const hero = list.find(function (h) { return norm(h.name) === slug; });
  if (hero) { tentarAbrir(hero.name); return; }

  if (window.HeroOfficial && typeof window.HeroOfficial.loadIndex === 'function') {
    window.HeroOfficial.loadIndex().then(function (idx) {
      const found = (idx.heroes || []).find(function (x) { return x.slug === slug; });
      if (found) tentarAbrir(found.name);
      else console.warn('[router] slug não encontrado no índice:', slug);
    }).catch(function () {
      tentarAbrir(slug.split('-').map(function (w) {
        return w.charAt(0).toUpperCase() + w.slice(1);
      }).join(' '));
    });
    return;
  }

  tentarAbrir(slug.split('-').map(function (w) {
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' '));
}

document.addEventListener('click', function (e) {
  const a = e.target && e.target.closest && e.target.closest('a[href^="#/heroi/"]');
  if (!a) return;
  const href = a.getAttribute('href') || '';
  const slug = href.replace(/^#\/heroi\//i, '').split(/[?#]/)[0];
  if (!slug) return;
  e.preventDefault();
  abrirHeroiPorSlug(slug);
});

window.addEventListener('hashchange', function () {
  const m = (location.hash || '').match(/^#\/heroi\/(.+)$/i);
  if (m) abrirHeroiPorSlug(m[1]);
});

if (/^#\/heroi\//i.test(location.hash)) {
  setTimeout(function () {
    const m = location.hash.match(/^#\/heroi\/(.+)$/i);
    if (m) abrirHeroiPorSlug(m[1]);
  }, 800);
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");

}
