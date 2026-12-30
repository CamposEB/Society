import { ApiError } from "./respond.js";
import { text, optionalText, validateLane } from "./validate.js";
import { canonicalHeroName } from "./catalog.js";
import { mediaUrlForKey } from "./session.js";

export const STREAMER_PLATFORMS = ["twitch", "youtube", "tiktok"];

const HOSTS = {
  twitch: ["twitch.tv", "m.twitch.tv"],
  youtube: ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"],
  tiktok: ["tiktok.com", "www.tiktok.com", "m.tiktok.com"],
};

export function normalizeStreamerPlatform(value) {
  const p = text(value, { field: "Plataforma", max: 20, required: true }).toLowerCase();
  if (!STREAMER_PLATFORMS.includes(p)) throw new ApiError("Plataforma inválida. Use Twitch, YouTube ou TikTok.");
  return p;
}

export function validateStreamerUrl(value, platform) {
  const raw = text(value, { field: "Link do canal", max: 200, required: true });
  let url;
  try { url = new URL(raw); } catch { throw new ApiError("Link do canal inválido."); }
  if (url.protocol !== "https:") throw new ApiError("O link do canal precisa começar com https://.");
  const host = url.hostname.toLowerCase();
  const allowed = HOSTS[platform] || [];
  const ok = allowed.some((h) => host === h || host.endsWith("." + h));
  if (!ok) throw new ApiError("O link precisa ser de um domínio válido da plataforma selecionada.");
  return url.toString();
}

export function validateStreamerApplication(body) {
  const platform = normalizeStreamerPlatform(body.platform);
  const channel_name = text(body.channel_name, { field: "Nome do canal", max: 40, required: true });
  const channel_url = validateStreamerUrl(body.channel_url, platform);
  const lane = body.lane ? validateLane(body.lane) : null;
  let main_hero = optionalText(body.main_hero, { field: "Herói principal", max: 60 });
  if (main_hero) {
    const canonical = canonicalHeroName(main_hero);
    if (!canonical) throw new ApiError("Herói principal não encontrado no catálogo do site.");
    main_hero = canonical;
  }
  const schedule = optionalText(body.schedule, { field: "Horários de live", max: 120 });
  return { platform, channel_name, channel_url, lane, main_hero, schedule };
}

export function serializeStreamer(row, liveInfo = null) {
  if (!row) return null;
  const live = liveInfo ? Boolean(liveInfo.live) : Boolean(row.stream_live);
  return {
    id: row.id,
    user_id: row.user_id,
    nick: row.nick ?? null,
    display_name: row.display_name ?? row.nick ?? null,
    avatar_url: mediaUrlForKey(row.avatar_r2_key) || row.avatar_url || null,
    avatar_r2_key: row.avatar_r2_key ?? null,
    avatar_focal_x: row.avatar_focal_x == null ? null : Number(row.avatar_focal_x),
    avatar_focal_y: row.avatar_focal_y == null ? null : Number(row.avatar_focal_y),
    avatar_zoom: row.avatar_zoom == null ? null : Number(row.avatar_zoom),
    platform: row.platform,
    channel_name: row.channel_name,
    channel_url: row.channel_url,
    lane: row.lane ?? null,
    main_hero: row.main_hero ?? null,
    schedule: row.schedule && !/^(teste|test)$/i.test(String(row.schedule).trim()) ? row.schedule : null,
    live,
    live_source: liveInfo?.source ?? (live ? "manual" : null),
    live_url: liveInfo?.url ?? (live ? (row.stream_live_url || row.channel_url) : null),
    live_title: liveInfo?.title || null,
    live_viewers: liveInfo?.viewers ?? null,
    live_thumbnail: liveInfo?.thumbnail || null,
    status: row.status,
    featured_priority: Number(row.featured_priority || 0),
    note: row.note ?? null,
    created_at: Number(row.created_at),
    reviewed_at: row.reviewed_at == null ? null : Number(row.reviewed_at),
    reviewed_by: row.reviewed_by ?? null,
  };
}

export async function isApprovedStreamer(db, userId) {
  if (!db || !userId) return false;
  const row = await db.prepare(
    "SELECT 1 AS ok FROM streamer_applications WHERE user_id = ? AND status = 'approved' LIMIT 1"
  ).bind(userId).first();
  return Boolean(row);
}

export async function attachStreamerFlags(db, users) {
  const list = Array.isArray(users) ? users.filter(Boolean) : [];
  if (!list.length) return list;
  const ids = [...new Set(list.map((u) => u.id).filter(Boolean))];
  if (!ids.length) return list;
  const placeholders = ids.map(() => "?").join(",");
  const { results } = await db.prepare(
    `SELECT DISTINCT user_id FROM streamer_applications WHERE status = 'approved' AND user_id IN (${placeholders})`
  ).bind(...ids).all();
  const approved = new Set((results || []).map((r) => r.user_id));
  for (const u of list) u.is_streamer = approved.has(u.id);
  return list;
}
