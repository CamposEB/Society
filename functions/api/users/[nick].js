// GET /api/users/:nick — perfil público completo + builds aprovadas.
// Nunca expõe email nem saldo de moedas.
import { json, errorResponse, ApiError } from "../../_lib/respond.js";
import { getSessionUser } from "../../_lib/session.js";
import { requireDb, getUserByNick } from "../../_lib/db.js";
import { BUILD_SELECT, serializeBuild, likedSetFor } from "../../_lib/builds.js";
import { userStats, cosmeticsForUser, publicProfile } from "../../_lib/profile.js";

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
    const [stats, cosmetics] = await Promise.all([
      userStats(db, user.id),
      cosmeticsForUser(db, user),
    ]);

    return json({
      profile: publicProfile(user, stats, cosmetics, session?.user || null),
      builds: (results || []).map((row) => serializeBuild(row, { liked: liked.has(row.id) })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
