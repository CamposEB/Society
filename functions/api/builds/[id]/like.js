// POST /api/builds/:id/like — alterna entre positivo, negativo e sem voto.
import { json, errorResponse, assertSameOrigin, parseJsonBody, ApiError } from "../../../_lib/respond.js";
import { requireUser, requireNickDefined } from "../../../_lib/session.js";
import { rateLimitHit } from "../../../_lib/ratelimit.js";
import { requireDb, nowSec } from "../../../_lib/db.js";
import { requireBuild } from "../../../_lib/builds.js";

function missingVoteColumn(error) {
  return /no such column:\s*vote_value|has no column named\s*vote_value/i.test(String(error?.message || error));
}

async function legacyPositiveToggle(db, buildId, userId) {
  const existing = await db.prepare(
    "SELECT build_id FROM build_likes WHERE build_id = ? AND user_id = ?",
  ).bind(buildId, userId).first();
  if (existing) {
    await db.batch([
      db.prepare("DELETE FROM build_likes WHERE build_id = ? AND user_id = ?").bind(buildId, userId),
      db.prepare("UPDATE builds SET likes_count = CASE WHEN likes_count > 0 THEN likes_count - 1 ELSE 0 END WHERE id = ?").bind(buildId),
    ]);
  } else {
    await db.batch([
      db.prepare("INSERT INTO build_likes (build_id, user_id, created_at) VALUES (?, ?, ?)").bind(buildId, userId, nowSec()),
      db.prepare("UPDATE builds SET likes_count = likes_count + 1 WHERE id = ?").bind(buildId),
    ]);
  }
  const count = await db.prepare("SELECT likes_count FROM builds WHERE id = ?").bind(buildId).first();
  return { vote: existing ? 0 : 1, liked: !existing, disliked: false, likes_count: Number(count?.likes_count || 0), dislikes_count: 0, vote_supports_negative: false };
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);

    const rl = await rateLimitHit(db, `like:${user.id}`, { limit: 120, windowSec: 3600 });
    if (!rl.ok) throw new ApiError("Muitos votos neste período. Aguarde um pouco.", 429);

    const row = await requireBuild(db, context.params.id);
    if (row.status !== "approved") throw new ApiError("Build não encontrada.", 404);
    if (row.author_id === user.id) throw new ApiError("Você não pode avaliar a sua própria build.", 400);

    const body = context.request.headers.get("content-type")?.includes("application/json")
      ? await parseJsonBody(context.request) : {};
    const requested = body.vote == null ? 1 : Number(body.vote);
    if (requested !== 1 && requested !== -1) throw new ApiError("Voto inválido.");

    try {
      // D1 executa o batch em transação; o upsert alterna o mesmo voto para
      // zero quando repetido, depois remove-o e recalcula os contadores.
      await db.batch([
        db.prepare(
          `INSERT INTO build_likes (build_id, user_id, created_at, vote_value) VALUES (?, ?, ?, ?)
           ON CONFLICT(build_id, user_id) DO UPDATE SET
             vote_value = CASE WHEN build_likes.vote_value = excluded.vote_value THEN 0 ELSE excluded.vote_value END,
             created_at = excluded.created_at`,
        ).bind(row.id, user.id, nowSec(), requested),
        db.prepare("DELETE FROM build_likes WHERE build_id = ? AND user_id = ? AND vote_value = 0").bind(row.id, user.id),
        db.prepare(
          `UPDATE builds SET
             likes_count = (SELECT COUNT(*) FROM build_likes WHERE build_id = ? AND vote_value = 1),
             dislikes_count = (SELECT COUNT(*) FROM build_likes WHERE build_id = ? AND vote_value = -1)
           WHERE id = ?`,
        ).bind(row.id, row.id, row.id),
      ]);
    } catch (error) {
      if (!missingVoteColumn(error)) throw error;
      if (requested === -1) throw new ApiError("Voto negativo aguarda a migration de votos do preview.", 503);
      return json(await legacyPositiveToggle(db, row.id, user.id));
    }

    const current = await db.prepare("SELECT vote_value FROM build_likes WHERE build_id = ? AND user_id = ?")
      .bind(row.id, user.id).first();
    const updated = await db.prepare("SELECT likes_count, dislikes_count FROM builds WHERE id = ?")
      .bind(row.id).first();
    const vote = current ? Number(current.vote_value) : 0;
    // Build votes never grant coins; coins still come only from tournament rewards or manual grants.
    return json({ vote, liked: vote === 1, disliked: vote === -1,
      likes_count: Number(updated?.likes_count || 0), dislikes_count: Number(updated?.dislikes_count || 0),
      vote_supports_negative: true });
  } catch (e) {
    return errorResponse(e);
  }
}
