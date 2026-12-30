// GET /api/ranking?type=builds|quiz|tournaments&period=day|week|all
// Rankings públicos (sem saldo de moedas). type padrão: builds.
import { json, errorResponse, ApiError } from "../_lib/respond.js";
import { requireDb } from "../_lib/db.js";
import { quizRanking } from "../_lib/quiz.js";
import { mediaUrlForKey } from "../_lib/session.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const url = new URL(context.request.url);
    const type = url.searchParams.get("type") || "builds";
    if (!["builds", "quiz", "tournaments"].includes(type)) {
      throw new ApiError("Tipo de ranking inválido. Use builds, quiz ou tournaments.");
    }

    if (type === "quiz") {
      const period = url.searchParams.get("period") || "day";
      if (!["day", "week", "all"].includes(period)) {
        throw new ApiError("Período inválido. Use day, week ou all.");
      }
      return json({ type, period, ranking: await quizRanking(db, period) });
    }

    if (type === "builds") {
      const { results } = await db.prepare(
        `SELECT b.id AS build_id, b.hero, b.lane, b.patch, b.likes_count,
                u.nick AS nick, u.display_name AS display_name, u.avatar_url AS avatar_url, u.avatar_r2_key AS avatar_r2_key
           FROM builds b JOIN users u ON u.id = b.author_id
          WHERE b.status = 'approved'
          ORDER BY b.likes_count DESC, b.created_at DESC LIMIT 20`,
      ).all();
      return json({
        type,
        ranking: (results || []).map((r) => ({
          build_id: r.build_id,
          hero: r.hero,
          lane: r.lane ?? null,
          patch: r.patch ?? null,
          likes_count: Number(r.likes_count || 0),
          author: { nick: r.nick, display_name: r.display_name, avatar_url: mediaUrlForKey(r.avatar_r2_key) || r.avatar_url || null },
        })),
      });
    }

    const { results } = await db.prepare(
      `SELECT u.nick AS nick, u.display_name AS display_name, u.avatar_url AS avatar_url, u.avatar_r2_key AS avatar_r2_key,
              COUNT(*) AS titles
         FROM tournaments t JOIN users u ON u.id = t.champion_id
        WHERE t.status = 'finished' AND t.champion_id IS NOT NULL
        GROUP BY t.champion_id
        ORDER BY titles DESC, u.nick ASC LIMIT 20`,
    ).all();
    return json({
      type,
      ranking: (results || []).map((r) => ({
        nick: r.nick,
        display_name: r.display_name,
        avatar_url: mediaUrlForKey(r.avatar_r2_key) || r.avatar_url || null,
        titles: Number(r.titles || 0),
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
