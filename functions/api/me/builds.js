// GET /api/me/builds — minhas builds (todos os status) para o perfil.
import { json, errorResponse } from "../../_lib/respond.js";
import { requireUser } from "../../_lib/session.js";
import { requireDb } from "../../_lib/db.js";
import { BUILD_SELECT, serializeBuild, votesFor, attachTitleLabels } from "../../_lib/builds.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const { results } = await db.prepare(
      `${BUILD_SELECT} WHERE b.author_id = ? ORDER BY b.created_at DESC LIMIT 100`,
    ).bind(user.id).all();
    const { votes, supportsNegative } = await votesFor(db, user.id, (results || []).map((r) => r.id));
    await attachTitleLabels(db, results || [], (r) => r.author_id, (r, l) => { r.author_achievement_label = l; });
    return json({
      builds: (results || []).map((row) => serializeBuild(row, { vote: votes.get(row.id), voteSupport: supportsNegative })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
