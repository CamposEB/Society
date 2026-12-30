// Validações de entrada (tudo é validado no servidor).
import { ApiError } from "./respond.js";
import { canonicalHeroName, canonicalItemName } from "./catalog.js";

export const LANES = ["EXP", "Jungle", "Mid", "Gold", "Roam"];
export const PATCH_RE = /^[A-Za-z0-9.\-]{1,12}$/;

function controlChars(s) {
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s);
}

export function text(value, { field = "Campo", max = 200, required = false } = {}) {
  if (value == null) {
    if (required) throw new ApiError(`${field} é obrigatório.`);
    return "";
  }
  if (typeof value !== "string") throw new ApiError(`${field} inválido.`);
  const clean = value.trim();
  if (required && !clean) throw new ApiError(`${field} é obrigatório.`);
  if (clean.length > max) throw new ApiError(`${field} é grande demais (máx. ${max} caracteres).`);
  if (controlChars(clean)) throw new ApiError(`${field} contém caracteres inválidos.`);
  return clean;
}

export function optionalText(value, opts) {
  const v = text(value, opts);
  return v === "" ? null : v;
}

export function validEmailFormat(email) {
  return typeof email === "string" && email.length <= 254 &&
    /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(email);
}

export function normalizeEmail(value) {
  const email = text(value, { field: "Email", max: 254 });
  if (!validEmailFormat(email)) throw new ApiError("Email inválido.");
  return email.toLowerCase();
}

export function validatePassword(value) {
  if (typeof value !== "string" || value.length < 8) {
    throw new ApiError("A senha precisa de pelo menos 8 caracteres.");
  }
  if (value.length > 200) throw new ApiError("Senha grande demais (máx. 200 caracteres).");
  return value;
}

export const NICK_RE = /^[A-Za-z0-9_]{3,14}$/;

export function validateNick(value) {
  const nick = text(value, { field: "Nick", max: 14, required: true });
  if (!NICK_RE.test(nick)) {
    throw new ApiError("O nick precisa ter de 3 a 14 caracteres, usando apenas letras, números e _.");
  }
  return nick;
}

export function validateLane(value, { required = false } = {}) {
  if (value == null || value === "") {
    if (required) throw new ApiError("Escolha a rota da build.");
    return null;
  }
  if (!LANES.includes(value)) throw new ApiError("Rota inválida. Use EXP, Jungle, Mid, Gold ou Roam.");
  return value;
}

// Aceita alias de item ("Lâmina das Heptaseas") e devolve o nome canônico
// do catálogo ("Lâmina dos Sete Mares").
export function validateItems(value) {
  if (!Array.isArray(value)) throw new ApiError("Envie a lista de itens da build.");
  if (value.length < 3) throw new ApiError("A build precisa de pelo menos 3 itens.");
  if (value.length > 6) throw new ApiError("A build pode ter no máximo 6 itens.");
  const seen = new Set();
  return value.map((raw) => {
    if (typeof raw !== "string" || raw.length > 80) throw new ApiError("Item inválido na build.");
    const canonical = canonicalItemName(raw);
    if (!canonical) throw new ApiError(`Item não encontrado no catálogo: ${raw.trim().slice(0, 40)}`);
    if (seen.has(canonical)) throw new ApiError("A build não pode repetir o mesmo item.");
    seen.add(canonical);
    return canonical;
  });
}

export function validateBuildFields(body, { partial = false } = {}) {
  const out = {};
  if (!partial || "hero" in body) {
    const heroRaw = text(body.hero, { field: "Herói", max: 60, required: !partial });
    if (heroRaw) {
      const hero = canonicalHeroName(heroRaw);
      if (!hero) throw new ApiError("Herói não encontrado no catálogo do site.");
      out.hero = hero;
    }
  }
  if (!partial || "lane" in body) out.lane = validateLane(body.lane, { required: !partial });
  if (!partial || "items" in body) out.items = validateItems(body.items);
  if (!partial || "emblem" in body) out.emblem = optionalText(body.emblem, { field: "Emblema", max: 80 });
  if (!partial || "spell" in body) out.spell = optionalText(body.spell, { field: "Feitiço", max: 80 });
  if (!partial || "notes" in body) out.notes = optionalText(body.notes, { field: "Observações", max: 1000 });
  if (!partial || "patch" in body) {
    const patch = optionalText(body.patch, { field: "Patch", max: 12 });
    if (patch && !PATCH_RE.test(patch)) throw new ApiError("Patch inválido (ex.: S42).");
    out.patch = patch ? patch.toUpperCase() : null;
  }
  return out;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ACCENT_RE = /^#[0-9a-fA-F]{6}$/;
const JPEG_DATA_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_AVATAR_IMAGE_CHARS = 120000;
export const MAX_BANNER_IMAGE_CHARS = 350000;
export const VISIBILITIES = ["public", "friends", "private"];
export const AVATAR_SHAPES = ["round", "squircle", "square"];
export const NAME_COLORS = ["default", "role"];

function optionalSlug(value, field) {
  const v = optionalText(value, { field, max: 40 });
  if (v && !SLUG_RE.test(v)) throw new ApiError(`${field} inválido.`);
  return v;
}

function optionalImageUrl(value, field, maxDataChars) {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new ApiError(`${field} inválida.`);
  const v = value.trim();
  if (!v) return null;
  if (JPEG_DATA_RE.test(v)) {
    if (v.length > maxDataChars) throw new ApiError(`${field} grande demais. Envie uma imagem menor.`);
    return v;
  }
  if (v.startsWith("data:")) throw new ApiError(`${field} inválida. Envie JPEG ou uma URL https://.`);
  if (v.length > 500) throw new ApiError(`${field} grande demais (máx. 500 caracteres).`);
  let parsed;
  try { parsed = new URL(v); } catch { throw new ApiError(`${field} inválida.`); }
  if (parsed.protocol !== "https:") throw new ApiError(`${field} precisa começar com https:// ou ser uma imagem JPEG enviada.`);
  return v;
}

function boolInt(value, field) {
  if (value === true || value === 1 || value === "1") return 1;
  if (value === false || value === 0 || value === "0") return 0;
  throw new ApiError(`${field} inválido.`);
}

export function validateStreamUrl(value) {
  const v = optionalText(value, { field: "Canal de stream", max: 200 });
  if (!v) return null;
  let parsed;
  try { parsed = new URL(v); } catch { throw new ApiError("Link do canal inválido. Use Twitch, YouTube ou Kick."); }
  if (parsed.protocol !== "https:") throw new ApiError("Link do canal precisa começar com https://");
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const ok = host === "twitch.tv" || host.endsWith(".twitch.tv") ||
    host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be" ||
    host === "kick.com" || host.endsWith(".kick.com");
  if (!ok) throw new ApiError("Link do canal inválido. Use Twitch, YouTube ou Kick.");
  return v;
}

export function validateProfileFields(body) {
  const out = {};
  if ("display_name" in body) out.display_name = text(body.display_name, { field: "Nome de exibição", max: 40, required: true });
  if ("rank" in body) out.rank = optionalText(body.rank, { field: "Elo", max: 30 });
  if ("lane" in body) out.lane = validateLane(body.lane);
  if ("alt_lane" in body) out.alt_lane = validateLane(body.alt_lane);
  if ("main_hero" in body) {
    const raw = optionalText(body.main_hero, { field: "Herói principal", max: 60 });
    if (raw) {
      const hero = canonicalHeroName(raw);
      if (!hero) throw new ApiError("Herói principal não encontrado no catálogo do site.");
      out.main_hero = hero;
    } else {
      out.main_hero = null;
    }
  }
  if ("game_id" in body) {
    const gameId = optionalText(body.game_id, { field: "ID no jogo", max: 30 });
    if (gameId && !/^[A-Za-z0-9_ \-]+$/.test(gameId)) {
      throw new ApiError("ID no jogo inválido. Use letras, números, _ ou espaço.");
    }
    out.game_id = gameId;
  }
  if ("bio" in body) out.bio = optionalText(body.bio, { field: "Bio", max: 500 });
  if ("avatar_url" in body || "avatar" in body) {
    out.avatar_url = optionalImageUrl(body.avatar_url ?? body.avatar, "URL do avatar", MAX_AVATAR_IMAGE_CHARS);
  }
  if ("banner_url" in body || "banner" in body) {
    out.banner_url = optionalImageUrl(body.banner_url ?? body.banner, "Banner", MAX_BANNER_IMAGE_CHARS);
  }
  // Aparência (antes só localStorage; aliases do editor antigo aceitos).
  if ("profile_frame" in body || "frame" in body) {
    out.profile_frame = optionalSlug(body.profile_frame ?? body.frame, "Moldura");
  }
  if ("profile_theme" in body || "theme" in body) {
    out.profile_theme = optionalSlug(body.profile_theme ?? body.theme, "Tema");
  }
  if ("profile_accent" in body || "accent" in body) {
    const accent = optionalText(body.profile_accent ?? body.accent, { field: "Cor de destaque", max: 7 });
    if (accent && !ACCENT_RE.test(accent)) throw new ApiError("Cor de destaque inválida. Use #RRGGBB (ex.: #d4b45a).");
    out.profile_accent = accent ? accent.toLowerCase() : null;
  }
  if ("profile_title" in body || "title" in body) {
    out.profile_title = optionalText(body.profile_title ?? body.title, { field: "Título", max: 30 });
  }
  if ("avatar_shape" in body) {
    const shape = optionalText(body.avatar_shape, { field: "Forma da foto", max: 20 });
    if (shape && !AVATAR_SHAPES.includes(shape)) throw new ApiError("Forma da foto inválida. Use round, squircle ou square.");
    out.avatar_shape = shape || "round";
  }
  if ("name_color" in body) {
    const pref = optionalText(body.name_color, { field: "Cor do nome", max: 20 });
    if (pref && !NAME_COLORS.includes(pref)) throw new ApiError("Cor do nome inválida. Use default ou role.");
    out.name_color = pref || "default";
  }
  // Privacidade.
  if ("visibility" in body) {
    const vis = optionalText(body.visibility, { field: "Visibilidade", max: 20 });
    if (vis && !VISIBILITIES.includes(vis)) throw new ApiError("Visibilidade inválida. Use public, friends ou private.");
    out.visibility = vis || "public";
  }
  if ("is_private" in body && !("visibility" in body)) {
    out.visibility = boolInt(body.is_private, "Perfil privado") ? "private" : "public";
  }
  if ("show_stats" in body) out.show_stats = boolInt(body.show_stats, "Mostrar estatísticas");
  if ("show_activity" in body) out.show_activity = boolInt(body.show_activity, "Mostrar atividade");
  if ("stream_url" in body) out.stream_url = validateStreamUrl(body.stream_url);
  if ("stars" in body) {
    if (body.stars == null || body.stars === "") {
      out.stars = null;
    } else {
      const n = Number(body.stars);
      if (!Number.isInteger(n) || n < 0 || n > 9999) throw new ApiError("Estrelas inválidas (0 a 9999).");
      out.stars = n;
    }
  }
  if ("favorite_heroes" in body) {
    const raw = body.favorite_heroes;
    if (raw == null || raw === "") {
      out.favorite_heroes = null;
    } else {
      if (!Array.isArray(raw) || raw.length > 5) throw new ApiError("Envie no máximo 5 heróis favoritos.");
      const seen = new Set();
      const list = [];
      for (const item of raw) {
        const hero = typeof item === "string" ? canonicalHeroName(item) : null;
        if (!hero) throw new ApiError(`Herói favorito não encontrado no catálogo: ${String(item).trim().slice(0, 40)}`);
        if (!seen.has(hero)) { seen.add(hero); list.push(hero); }
      }
      out.favorite_heroes = list.length ? JSON.stringify(list) : null;
    }
  }
  if ("notifications" in body) {
    const n = body.notifications;
    if (n == null || typeof n !== "object" || Array.isArray(n)) {
      throw new ApiError("Preferências de notificação inválidas.");
    }
    const pick = (key) => (key in n ? boolInt(n[key], "Notificação") : 1);
    out.notifications_json = JSON.stringify({
      messages: pick("messages"), invites: pick("invites"),
      events: pick("events"), activity: pick("activity"),
    });
  }
  return out;
}

export function parseNotifications(user) {
  const fallback = { messages: true, invites: true, events: true, activity: true };
  try {
    const parsed = JSON.parse(user?.notifications_json || "null");
    if (!parsed || typeof parsed !== "object") return fallback;
    return {
      messages: parsed.messages !== 0 && parsed.messages !== false,
      invites: parsed.invites !== 0 && parsed.invites !== false,
      events: parsed.events !== 0 && parsed.events !== false,
      activity: parsed.activity !== 0 && parsed.activity !== false,
    };
  } catch {
    return fallback;
  }
}

export function parseFavoriteHeroes(user) {
  try {
    const parsed = JSON.parse(user?.favorite_heroes || "null");
    return Array.isArray(parsed) ? parsed.filter((h) => typeof h === "string") : [];
  } catch {
    return [];
  }
}

export function pageParam(url) {
  const raw = Number(new URL(url).searchParams.get("page") || "1");
  if (!Number.isFinite(raw) || raw < 1) return 1;
  return Math.min(Math.floor(raw), 10000);
}

export function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
