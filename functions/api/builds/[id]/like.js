// POST /api/builds/:id/like — toggle (1 por pessoa; autor não curte a própria)
import { json, errorResponse, assertSameOrigin, ApiError } from "../../../_lib/respond.js";
import { requireUser, requireNickDefined } from "../../../_lib/session.js";
import { rateLimitHit } from "../../../_lib/ratelimit.js";
import { requireDb, nowSec } from "../../../_lib/db.js";
import { requireBuild } from "../../../_lib/builds.js";
import { creditCoins, COIN_REWARDS } from "../../../_lib/coins.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);

    const rl = await rateLimitHit(db, `like:${user.id}`, { limit: 120, windowSec: 3600 });
    if (!rl.ok) throw new ApiError("Muitas curtidas neste período. Aguarde um pouco.", 429);

    const row = await requireBuild(db, context.params.id);
    if (row.status !== "approved") throw new ApiError("Build não encontrada.", 404);
    if (row.author_id === user.id) {
      throw new ApiError("Você não pode curtir a sua própria build.", 400);
    }

    const existing = await db.prepare(
      "SELECT build_id FROM build_likes WHERE build_id = ? AND user_id = ?",
    ).bind(row.id, user.id).first();

    let liked;
    if (existing) {
      await db.batch([
        db.prepare("DELETE FROM build_likes WHERE build_id = ? AND user_id = ?").bind(row.id, user.id),
        db.prepare(
          "UPDATE builds SET likes_count = CASE WHEN likes_count > 0 THEN likes_count - 1 ELSE 0 END WHERE id = ?",
        ).bind(row.id),
      ]);
      liked = false;
    } else {
      await db.batch([
        db.prepare(
          "INSERT INTO build_likes (build_id, user_id, created_at) VALUES (?, ?, ?)",
        ).bind(row.id, user.id, nowSec()),
        db.prepare("UPDATE builds SET likes_count = likes_count + 1 WHERE id = ?").bind(row.id),
      ]);
      liked = true;
    }

    const updated = await db.prepare("SELECT likes_count FROM builds WHERE id = ?")
      .bind(row.id).first();
    const likesCount = Number(updated?.likes_count || 0);
    // Marco de curtidas: recompensa única por marco (idempotente), ao autor.
    if (liked && COIN_REWARDS.buildLikeMilestones[likesCount]) {
      await creditCoins(db, row.author_id, COIN_REWARDS.buildLikeMilestones[likesCount], {
        reason: "build_likes", sourceType: "build", sourceId: row.id,
        idempotencyKey: `build_likes:${row.id}:${likesCount}`,
      });
    }
    return json({ liked, likes_count: likesCount });
  } catch (e) {
    return errorResponse(e);
  }
}
