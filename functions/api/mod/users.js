// GET /api/mod/users?q=&role=&status=&sort=&limit=&offset= — lista contas
// da central de moderação (só dev/mod/adm). Nunca expõe email nem hash.
// Retorna avatar, moedas e status efetivo (mute expirado = ativo) para a
// tabela de usuários; google_linked vem de auth_identities.
import { json, errorResponse, ApiError } from "../../_lib/respond.js";
import { requireUser, isModOrAbove, mediaUrlForKey } from "../../_lib/session.js";
import { requireDb, effectiveStatus, nowSec } from "../../_lib/db.js";
import { attachStreamerFlags } from "../../_lib/streamers.js";

const ROLES = ["user", "mod", "admin", "dev"];
const STATUSES = ["active", "muted", "banned"];
const SORTS = {
  role: "CASE role WHEN 'dev' THEN 0 WHEN 'admin' THEN 1 WHEN 'mod' THEN 2 ELSE 3 END, nick COLLATE NOCASE",
  nick: "nick COLLATE NOCASE",
  coins_desc: "coins DESC, nick COLLATE NOCASE",
  coins_asc: "coins ASC, nick COLLATE NOCASE",
  created_desc: "created_at DESC, nick COLLATE NOCASE",
  created_asc: "created_at ASC, nick COLLATE NOCASE",
  status: "CASE WHEN status = 'banned' THEN 0 WHEN status = 'muted' AND muted_until IS NOT NULL AND muted_until > ? THEN 1 ELSE 2 END, nick COLLATE NOCASE",
};

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para esta ação.", 403);

    const url = new URL(context.request.url);
    const q = String(url.searchParams.get("q") || "").trim();
    const role = String(url.searchParams.get("role") || "").trim().toLowerCase();
    const status = String(url.searchParams.get("status") || "").trim().toLowerCase();
    const sort = String(url.searchParams.get("sort") || "role").trim().toLowerCase();
    if (role && !ROLES.includes(role)) throw new ApiError("Cargo inválido.");
    if (status && !STATUSES.includes(status)) throw new ApiError("Status inválido.");
    if (!SORTS[sort]) throw new ApiError("Ordenação inválida.");
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100) || 100, 1), 200);
    const offset = Math.max(Number(url.searchParams.get("offset") || 0) || 0, 0);

    const now = nowSec();
    const where = [];
    const binds = [];
    if (q) {
      const like = `%${q.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
      where.push("(lower(nick) LIKE lower(?) ESCAPE '\\' OR lower(display_name) LIKE lower(?) ESCAPE '\\')");
      binds.push(like, like);
    }
    if (role) { where.push("role = ?"); binds.push(role); }
    if (status) {
      where.push(`(CASE WHEN status = 'banned' THEN 'banned'
                         WHEN status = 'muted' AND muted_until IS NOT NULL AND muted_until > ? THEN 'muted'
                         ELSE 'active' END) = ?`);
      binds.push(now, status);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const countRow = await db.prepare(
      `SELECT COUNT(*) AS total FROM users ${whereSql}`,
    ).bind(...binds).first();
    const total = Number(countRow?.total || 0);

    const orderBinds = sort === "status" ? [now] : [];
    const { results: rows } = await db.prepare(
      `SELECT id, nick, display_name, role, status, muted_until, created_at,
              coins, avatar_url, avatar_r2_key, avatar_focal_x, avatar_focal_y, avatar_zoom,
              avatar_shape, profile_frame, profile_accent, name_color,
              (EXISTS (SELECT 1 FROM auth_identities ai WHERE ai.user_id = users.id AND ai.provider = 'google')) AS google_linked
         FROM users ${whereSql}
        ORDER BY ${SORTS[sort]} LIMIT ? OFFSET ?`,
    ).bind(...binds, ...orderBinds, limit, offset).all();

    return json({
      total,
      limit,
      offset,
      users: await attachStreamerFlags(db, (rows || []).map((r) => {
        const eff = effectiveStatus(r, now);
        return {
          id: r.id,
          nick: r.nick,
          display_name: r.display_name,
          role: r.role,
          status: eff,
          muted_until: eff === "muted" ? Number(r.muted_until) : null,
          coins: Number(r.coins || 0),
          avatar_url: mediaUrlForKey(r.avatar_r2_key) || r.avatar_url || null,
          avatar_focal_x: r.avatar_focal_x == null ? null : Number(r.avatar_focal_x),
          avatar_focal_y: r.avatar_focal_y == null ? null : Number(r.avatar_focal_y),
          avatar_zoom: r.avatar_zoom == null ? null : Number(r.avatar_zoom),
          avatar_shape: r.avatar_shape ?? null,
          profile_frame: r.profile_frame ?? null,
          profile_accent: r.profile_accent ?? null,
          name_color: r.name_color ?? null,
          google_linked: Boolean(Number(r.google_linked || 0)),
          created_at: Number(r.created_at),
        };
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
