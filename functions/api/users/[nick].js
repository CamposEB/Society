// GET /api/users/:nick ? perfil p?blico completo + builds aprovadas.
// Nunca exp?e email nem saldo de moedas.
import { json, errorResponse, ApiError } from "../../_lib/respond.js";
import { getSessionUser } from "../../_lib/session.js";
import { requireDb, getUserByNick } from "../../_lib/db.js";
import { BUILD_SELECT, serializeBuild, votesFor } from "../../_lib/builds.js";
import { userStats, cosmeticsForUser, publicProfile } from "../../_lib/profile.js";
import { isApprovedStreamer } from "../../_lib/streamers.js";
import { evaluateTitles, attachTitleLabels } from "../../_lib/titles.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const nick = String(context.params.nick || "");
    const user = await getUserByNick(db, nick);
    // Conta banida ou ainda sem nick definitivo n?o tem perfil p?blico.
    if (!user || user.status === "banned" || Number(user.needs_nick) === 1) {
      throw new ApiError("Jogador n?o encontrado.", 404);
    }

    user.is_streamer = await isApprovedStreamer(db, user.id);

    const { results } = await db.prepare(
      `${BUILD_SELECT} WHERE b.author_id = ? AND b.status = 'approved' ORDER BY b.likes_count DESC, b.created_at DESC LIMIT 20`,
    ).bind(user.id).all();

    const session = await getSessionUser(db, context.request);
    const { votes, supportsNegative } = await votesFor(db, session?.user?.id, (results || []).map((r) => r.id));
    const [stats, cosmetics, titlesInfo] = await Promise.all([
      userStats(db, user.id),
      cosmeticsForUser(db, user),
      evaluateTitles(db, user.id, { grant: false }).catch(() => null),
    ]);
    await attachTitleLabels(db, results || [], (r) => r.author_id, (r, l) => { r.author_achievement_label = l; });

    return json({
      profile: publicProfile(user, stats, cosmetics, session?.user || null, titlesInfo),
      builds: (results || []).map((row) => serializeBuild(row, { vote: votes.get(row.id), voteSupport: supportsNegative })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
