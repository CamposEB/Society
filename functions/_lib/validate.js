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

export function validateProfileFields(body) {
  const out = {};
  if ("display_name" in body) out.display_name = text(body.display_name, { field: "Nome de exibição", max: 40, required: true });
  if ("rank" in body) out.rank = optionalText(body.rank, { field: "Elo", max: 30 });
  if ("lane" in body) out.lane = validateLane(body.lane);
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
  if ("avatar_url" in body) {
    const url = optionalText(body.avatar_url, { field: "URL do avatar", max: 500 });
    if (url) {
      let parsed;
      try { parsed = new URL(url); } catch { throw new ApiError("URL do avatar inválida."); }
      if (parsed.protocol !== "https:") throw new ApiError("A URL do avatar precisa começar com https://");
    }
    out.avatar_url = url;
  }
  return out;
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
