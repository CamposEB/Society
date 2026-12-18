// GET /api/mod/users?q=&limit= — lista contas com cargo para a central
// de moderação (só mod/admin/dev). Nunca expõe email nem hash de senha.
import { json, errorResponse, ApiError } from "../../_lib/respond.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, effectiveStatus } from "../../_lib/db.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para esta ação.", 403);

    const url = new URL(context.request.url);
    const q = String(url.searchParams.get("q") || "").trim();
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);

    let rows;
    if (q) {
      const like = `%${q.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
      ({ results: rows } = await db.prepare(
        `SELECT id, nick, display_name, role, status, muted_until, created_at
           FROM users
          WHERE lower(nick) LIKE lower(?) ESCAPE '\\' OR lower(display_name) LIKE lower(?) ESCAPE '\\'
          ORDER BY nick COLLATE NOCASE LIMIT ?`,
      ).bind(like, like, limit).all());
    } else {
      ({ results: rows } = await db.prepare(
        `SELECT id, nick, display_name, role, status, muted_until, created_at
           FROM users ORDER BY CASE role WHEN 'dev' THEN 0 WHEN 'admin' THEN 1 WHEN 'mod' THEN 2 ELSE 3 END,
                                  nick COLLATE NOCASE LIMIT ?`,
      ).bind(limit).all());
    }

    return json({
      users: (rows || []).map((r) => ({
        id: r.id,
        nick: r.nick,
        display_name: r.display_name,
        role: r.role,
        status: effectiveStatus(r),
        created_at: Number(r.created_at),
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
