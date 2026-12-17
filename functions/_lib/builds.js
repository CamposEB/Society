// Serialização e regras compartilhadas de builds.
import { ApiError } from "./respond.js";
import { isModOrAbove } from "./session.js";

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

export function serializeBuild(row, { liked = false } = {}) {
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
    likes_count: Number(row.likes_count || 0),
    liked_by_me: Boolean(liked),
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
    author: row.author_nick ? {
      id: row.author_id,
      nick: row.author_nick,
      display_name: row.author_display_name ?? row.author_nick,
      avatar_url: row.author_avatar_url ?? null,
    } : null,
  };
}

export const BUILD_SELECT = `
  SELECT b.*, u.nick AS author_nick, u.display_name AS author_display_name,
         u.avatar_url AS author_avatar_url
    FROM builds b JOIN users u ON u.id = b.author_id`;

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
