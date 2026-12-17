// GET /api/me/builds — minhas builds (todos os status) para o perfil.
import { json, errorResponse } from "../../_lib/respond.js";
import { requireUser } from "../../_lib/session.js";
import { requireDb } from "../../_lib/db.js";
import { BUILD_SELECT, serializeBuild, likedSetFor } from "../../_lib/builds.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const { results } = await db.prepare(
      `${BUILD_SELECT} WHERE b.author_id = ? ORDER BY b.created_at DESC LIMIT 100`,
    ).bind(user.id).all();
    const liked = await likedSetFor(db, user.id, (results || []).map((r) => r.id));
    return json({
      builds: (results || []).map((row) => serializeBuild(row, { liked: liked.has(row.id) })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
