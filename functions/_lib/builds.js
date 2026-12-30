// Serialização e regras compartilhadas de builds.
import { ApiError } from "./respond.js";
import { isModOrAbove, mediaUrlForKey } from "./session.js";
import { attachTitleLabels } from "./titles.js";

export { attachTitleLabels };

// Regra de publicação automática: autor com 3+ builds aprovadas (ou
// mod/admin/dev) publica direto; os demais nascem em pending.
export const AUTO_APPROVE_THRESHOLD = 3;

export function parseItems(row) {
  try {
    const parsed = JSON.parse(row.items_json || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function serializeBuild(row, { vote = 0, voteSupport = true } = {}) {
  if (!row) return null;
  return {
    id: row.id,
    hero: row.hero,
    lane: row.lane ?? null,
    items: parseItems(row),
    emblem: row.emblem ?? null,
    spell: row.spell ?? null,
    patch: row.patch ?? null,
    notes: row.notes ?? null,
    status: row.status,
    featured_until: row.featured_until || null,
    likes_count: Number(row.likes_count || 0),
    dislikes_count: Number(row.dislikes_count || 0),
    my_vote: Number(vote || 0),
    liked_by_me: Number(vote || 0) === 1,
    vote_supports_negative: Boolean(voteSupport),
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
    author: row.author_nick ? {
      id: row.author_id,
      nick: row.author_nick,
      display_name: row.author_display_name ?? row.author_nick,
      // Cargo do banco (user|mod|admin|dev): sustenta o badge DEV/ADM/MOD nas builds.
      role: row.author_role ?? null,
      is_streamer: Boolean(Number(row.author_is_streamer || 0)),
      name_color: row.author_name_color ?? "default",
      achievement_title: row.author_achievement_label || null,
      avatar_url: mediaUrlForKey(row.author_avatar_r2_key) || row.author_avatar_url || null,
      avatar_focal_x: row.author_avatar_focal_x == null ? null : Number(row.author_avatar_focal_x),
      avatar_focal_y: row.author_avatar_focal_y == null ? null : Number(row.author_avatar_focal_y),
      avatar_zoom: row.author_avatar_zoom == null ? null : Number(row.author_avatar_zoom),
      equipped: {
        frame: row.frame_name ? { id: row.author_frame_id, name: row.frame_name, css_class: row.frame_css ?? null } : null,
        banner: row.banner_name ? { id: row.author_banner_id, name: row.banner_name, css_class: row.banner_css ?? null } : null,
        title: row.title_name ? { id: row.author_title_id, name: row.title_name, css_class: row.title_css ?? null } : null,
        badge: row.badge_name ? { id: row.author_badge_id, name: row.badge_name, css_class: row.badge_css ?? null } : null,
      },
    } : null,
  };
}

export const BUILD_SELECT = `
  SELECT b.*, (SELECT MAX(cl.created_at)+604800 FROM coin_ledger cl
      WHERE cl.user_id=b.author_id AND cl.reason='boost' AND cl.source_id=b.id
        AND cl.created_at>unixepoch()-604800) AS featured_until, u.nick AS author_nick, u.display_name AS author_display_name,
         u.avatar_url AS author_avatar_url, u.avatar_r2_key AS author_avatar_r2_key,
        u.avatar_focal_x AS author_avatar_focal_x, u.avatar_focal_y AS author_avatar_focal_y,
         u.avatar_zoom AS author_avatar_zoom, u.role AS author_role,
         CASE WHEN EXISTS (SELECT 1 FROM streamer_applications sa WHERE sa.user_id = u.id AND sa.status = 'approved') THEN 1 ELSE 0 END AS author_is_streamer,
         u.name_color AS author_name_color,
         u.equipped_frame AS author_frame_id, u.equipped_banner AS author_banner_id,
         u.equipped_title AS author_title_id, u.equipped_badge AS author_badge_id,
         sf.name AS frame_name, sf.css_class AS frame_css,
         sb.name AS banner_name, sb.css_class AS banner_css,
         st.name AS title_name, st.css_class AS title_css,
         sd.name AS badge_name, sd.css_class AS badge_css
    FROM builds b JOIN users u ON u.id = b.author_id
    LEFT JOIN shop_items sf ON sf.id = u.equipped_frame
    LEFT JOIN shop_items sb ON sb.id = u.equipped_banner
    LEFT JOIN shop_items st ON st.id = u.equipped_title
    LEFT JOIN shop_items sd ON sd.id = u.equipped_badge`;

export async function getBuildRow(db, id) {
  if (!id) return null;
  return db.prepare(`${BUILD_SELECT} WHERE b.id = ?`).bind(String(id)).first();
}

export async function requireBuild(db, id) {
  const row = await getBuildRow(db, id);
  if (!row) throw new ApiError("Build não encontrada.", 404);
  return row;
}

export function canViewBuild(viewer, row) {
  if (!row) return false;
  if (row.status === "approved") return true;
  if (!viewer) return false;
  return viewer.id === row.author_id || isModOrAbove(viewer);
}

export async function likedSetFor(db, userId, buildIds) {
  const out = new Set();
  if (!userId || !buildIds.length) return out;
  const placeholders = buildIds.map(() => "?").join(", ");
  const { results } = await db.prepare(
    `SELECT build_id FROM build_likes WHERE user_id = ? AND build_id IN (${placeholders})`,
  ).bind(userId, ...buildIds).all();
  for (const r of results || []) out.add(r.build_id);
  return out;
}

export async function votesFor(db, userId, buildIds) {
  const votes = new Map();
  let supportsNegative = true;
  try {
    if (userId && buildIds.length) {
      const placeholders = buildIds.map(() => "?").join(", ");
      const { results } = await db.prepare(
        `SELECT build_id, vote_value FROM build_likes WHERE user_id = ? AND build_id IN (${placeholders})`,
      ).bind(userId, ...buildIds).all();
      for (const row of results || []) votes.set(row.build_id, Number(row.vote_value) || 0);
    } else {
      await db.prepare("SELECT vote_value FROM build_likes LIMIT 0").all();
    }
  } catch (error) {
    if (!/no such column:\s*vote_value|has no column named\s*vote_value/i.test(String(error?.message || error))) throw error;
    supportsNegative = false;
    const oldLikes = await likedSetFor(db, userId, buildIds);
    for (const id of oldLikes) votes.set(id, 1);
  }
  return { votes, supportsNegative };
}

export async function countApprovedBuilds(db, authorId) {
  const row = await db.prepare(
    "SELECT COUNT(*) AS n FROM builds WHERE author_id = ? AND status = 'approved'",
  ).bind(authorId).first();
  return Number(row?.n || 0);
}

export async function shouldAutoApprove(db, user) {
  if (isModOrAbove(user)) return true;
  return (await countApprovedBuilds(db, user.id)) >= AUTO_APPROVE_THRESHOLD;
}

export function itemsEqual(a, b) {
  if (a.length !== b.length) return false;
  return a.every((item, i) => item === b[i]);
}
