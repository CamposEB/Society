// Sessão por cookie HttpOnly; no banco fica só o hash SHA-256 do token.
import { ApiError } from "./respond.js";
import { nowSec, effectiveStatus, isMuted } from "./db.js";
import { parseNotifications, parseFavoriteHeroes } from "./validate.js";
import { randomToken, sha256Hex, base64UrlEncode, base64UrlDecode, timingSafeEqual } from "./password.js";

export const SESSION_COOKIE = "society_session";
export const SESSION_SECONDS = 30 * 24 * 3600;

function cookieSecure(request) {
  try {
    const url = new URL(request.url);
    if (url.protocol === "https:") return true;
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return true;
  }
}

export function parseCookies(request) {
  const header = request.headers.get("Cookie") || "";
  const out = new Map();
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (name) {
      try { out.set(name, decodeURIComponent(value)); } catch { out.set(name, value); }
    }
  }
  return out;
}

export function cookieDomain(request) {
  try {
    const host = String(new URL(request.url).hostname || "").toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") return "";
    if (host === "society-128.pages.dev" || host.endsWith(".society-128.pages.dev")) {
      return "society-128.pages.dev";
    }
    return "";
  } catch { return ""; }
}

function buildCookie(request, name, value, maxAge, { domain = cookieDomain(request), secure = cookieSecure(request) } = {}) {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
  ];
  if (domain) parts.push(`Domain=${domain}`);
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function sessionCookieHeader(request, value, maxAge) {
  return buildCookie(request, SESSION_COOKIE, value, maxAge);
}

export async function createSession(db, request, userId) {
  const token = randomToken(32);
  const id = await sha256Hex(token);
  const now = nowSec();
  const expiresAt = now + SESSION_SECONDS;
  await db.prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, userId, expiresAt, now)
    .run();
  return {
    token,
    header: sessionCookieHeader(request, token, SESSION_SECONDS),
  };
}

export function clearSessionCookieHeaders(request) {
  const headers = [sessionCookieHeader(request, "", 0)];
  try {
    const host = String(new URL(request.url).hostname || "").toLowerCase();
    // Migra cookie antigo mal-escopado (host-only no preview) limpando também sem Domain.
    if (host === "relancamento-cloudflare.society-128.pages.dev") {
      const hostOnly = buildCookie(request, SESSION_COOKIE, "", 0, { domain: "" });
      if (!headers.includes(hostOnly)) headers.push(hostOnly);
    }
  } catch { /* noop */ }
  return headers;
}

export function clearCookieHeader(request) {
  return clearSessionCookieHeaders(request)[0];
}

export async function deleteCurrentSession(db, request) {
  const token = parseCookies(request).get(SESSION_COOKIE);
  if (!token) return;
  const id = await sha256Hex(token);
  await db.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
}

export async function deleteAllUserSessions(db, userId) {
  await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
}

// Devolve { user, sessionId } ou null. Usuário banido perde a sessão;
// mute expirado volta a "active" automaticamente.
export async function getSessionUser(db, request) {
  const token = parseCookies(request).get(SESSION_COOKIE);
  if (!token) return null;
  const sessionId = await sha256Hex(token);
  const now = nowSec();
  const row = await db.prepare(
    `SELECT u.*, s.id AS session_id, s.expires_at AS session_expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > ?`,
  ).bind(sessionId, now).first();
  if (!row) return null;
  if (row.status === "banned") {
    await db.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
    return null;
  }
  if (row.status === "muted" && row.muted_until != null && Number(row.muted_until) <= now) {
    await db.prepare("UPDATE users SET status = 'active', muted_until = NULL WHERE id = ?")
      .bind(row.id).run();
    row.status = "active";
    row.muted_until = null;
  }
  const { session_id, session_expires_at, ...user } = row;
  return { user, sessionId: session_id };
}

export async function requireUser(db, request) {
  const session = await getSessionUser(db, request);
  if (!session) throw new ApiError("Você precisa entrar para continuar.", 401);
  return session;
}

export function requireNickDefined(user) {
  if (Number(user.needs_nick) === 1) {
    const err = new ApiError("Escolha seu nick para continuar usando a comunidade.", 403);
    err.code = "needs_nick";
    throw err;
  }
}

export function requireNotMuted(user) {
  if (isMuted(user)) throw new ApiError("Sua conta está silenciada no momento e não pode publicar.", 403);
}

export function requireRole(user, roles) {
  if (!roles.includes(user.role)) {
    throw new ApiError("Você não tem permissão para esta ação.", 403);
  }
}

export function isModOrAbove(user) {
  return ["mod", "admin", "dev"].includes(user.role);
}

// URL de leitura de uma imagem do R2 (chave com barras vai %2F-encoded).
export function mediaUrlForKey(key) {
  return key ? `/api/media/${encodeURIComponent(key)}` : null;
}

// Visão pública/segura do usuário (nunca inclui password_hash).
export function publicUser(user) {
  if (!user) return null;
  const status = effectiveStatus(user);
  return {
    id: user.id,
    nick: user.nick,
    display_name: user.display_name,
    email: user.email ?? null,
    avatar_url: mediaUrlForKey(user.avatar_r2_key) || user.avatar_url || null,
    role: user.role,
    is_streamer: Number(user.is_streamer) === 1 || user.is_streamer === true,
    rank: user.rank ?? null,
    lane: user.lane ?? null,
    alt_lane: user.alt_lane ?? null,
    main_hero: user.main_hero ?? null,
    game_id: user.game_id ?? null,
    bio: user.bio ?? null,
    coins: user.coins ?? 0,
    equipped_frame: user.equipped_frame ?? null,
    equipped_banner: user.equipped_banner ?? null,
    equipped_title: user.equipped_title ?? null,
    equipped_badge: user.equipped_badge ?? null,
    profile_frame: user.profile_frame ?? null,
    profile_theme: user.profile_theme ?? null,
    profile_accent: user.profile_accent ?? null,
    profile_title: user.profile_title ?? null,
    equipped_achievement: user.equipped_achievement ?? null,
    banner_url: user.banner_url || mediaUrlForKey(user.banner_r2_key),
    avatar_r2_key: user.avatar_r2_key ?? null,
    banner_r2_key: user.banner_r2_key ?? null,
    avatar_focal_x: user.avatar_focal_x == null ? null : Number(user.avatar_focal_x),
    avatar_focal_y: user.avatar_focal_y == null ? null : Number(user.avatar_focal_y),
    avatar_zoom: user.avatar_zoom == null ? null : Number(user.avatar_zoom),
    banner_focal_x: user.banner_focal_x == null ? null : Number(user.banner_focal_x),
    banner_focal_y: user.banner_focal_y == null ? null : Number(user.banner_focal_y),
    banner_zoom: user.banner_zoom == null ? null : Number(user.banner_zoom),
    avatar_shape: user.avatar_shape ?? "round",
    name_color: user.name_color ?? "default",
    visibility: user.visibility ?? "public",
    is_private: (user.visibility ?? "public") === "private",
    show_stats: Number(user.show_stats ?? 1) === 1,
    show_activity: Number(user.show_activity ?? 1) === 1,
    stream_url: user.stream_url ?? null,
    stream_live: Boolean(user.stream_live),
    stream_live_url: user.stream_live ? (user.stream_live_url || user.stream_url || null) : null,
    stars: user.stars == null ? null : Number(user.stars),
    favorite_heroes: parseFavoriteHeroes(user),
    notifications: parseNotifications(user),
    status,
    muted_until: status === "muted" ? user.muted_until : null,
    needs_nick: Number(user.needs_nick) === 1,
    created_at: user.created_at,
  };
}

// --- Cookies assinados (HMAC) para o fluxo OAuth ---
// Payload carrega state + verifier PKCE + expiração; a assinatura usa
// SESSION_SECRET (ou o client_secret do provedor como reserva).

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signPayload(payload, secret) {
  const body = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return `${body}.${base64UrlEncode(new Uint8Array(sig))}`;
}

export async function verifyPayload(token, secret) {
  if (!token || !String(token).includes(".")) return null;
  const [body, sig] = String(token).split(".");
  if (!body || !sig) return null;
  try {
    const key = await hmacKey(secret);
    const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
    const given = base64UrlDecode(sig);
    if (!timingSafeEqual(given, expected)) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(body)));
    if (payload.exp && Number(payload.exp) < nowSec()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function signedCookieHeader(request, name, value, maxAgeSeconds) {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (cookieSecure(request)) parts.push("Secure");
  return parts.join("; ");
}

export function clearSignedCookieHeader(request, name) {
  return signedCookieHeader(request, name, "", 0);
}
