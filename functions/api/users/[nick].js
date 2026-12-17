// GET /api/users/:nick — perfil público + builds aprovadas
import { json, errorResponse, ApiError } from "../../_lib/respond.js";
import { getSessionUser } from "../../_lib/session.js";
import { requireDb, getUserByNick, effectiveStatus } from "../../_lib/db.js";
import { BUILD_SELECT, serializeBuild, likedSetFor } from "../../_lib/builds.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const nick = String(context.params.nick || "");
    const user = await getUserByNick(db, nick);
    // Conta banida ou ainda sem nick definitivo não tem perfil público.
    if (!user || user.status === "banned" || Number(user.needs_nick) === 1) {
      throw new ApiError("Jogador não encontrado.", 404);
    }

    const { results } = await db.prepare(
      `${BUILD_SELECT} WHERE b.author_id = ? AND b.status = 'approved' ORDER BY b.likes_count DESC, b.created_at DESC LIMIT 20`,
    ).bind(user.id).all();

    const session = await getSessionUser(db, context.request);
    const liked = await likedSetFor(db, session?.user?.id, (results || []).map((r) => r.id));

    return json({
      profile: {
        id: user.id,
        nick: user.nick,
        display_name: user.display_name,
        avatar_url: user.avatar_url ?? null,
        role: user.role,
        rank: user.rank ?? null,
        lane: user.lane ?? null,
        main_hero: user.main_hero ?? null,
        game_id: user.game_id ?? null,
        bio: user.bio ?? null,
        status: effectiveStatus(user),
        created_at: user.created_at,
      },
      builds: (results || []).map((row) => serializeBuild(row, { liked: liked.has(row.id) })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
