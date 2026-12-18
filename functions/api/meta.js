// GET  /api/meta?lane= — indicações aprovadas (com meu voto se logado)
// POST /api/meta — sugerir indicação (pending; mod/admin nasce approved)
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../_lib/respond.js";
import { validateLane } from "../_lib/validate.js";
import { getSessionUser, requireUser, requireNickDefined, requireNotMuted, isModOrAbove } from "../_lib/session.js";
import { rateLimitHit } from "../_lib/ratelimit.js";
import { requireDb, nowSec, uuid } from "../_lib/db.js";
import { META_SELECT, serializeMetaEntry, getMetaEntry, validateMetaFields } from "../_lib/meta.js";

async function votesMap(db, userId, rows) {
  const map = new Map();
  if (!userId || !rows.length) return map;
  const placeholders = rows.map(() => "?").join(", ");
  const { results } = await db.prepare(
    `SELECT entry_id, vote FROM meta_votes WHERE user_id = ? AND entry_id IN (${placeholders})`,
  ).bind(userId, ...rows.map((r) => r.id)).all();
  for (const r of results || []) map.set(r.entry_id, r.vote);
  return map;
}

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const url = new URL(context.request.url);
    const laneRaw = url.searchParams.get("lane") || "";
    const lane = laneRaw ? validateLane(laneRaw) : null;

    const where = ["m.status = 'approved'"];
    const binds = [];
    if (lane) { where.push("m.lane = ?"); binds.push(lane); }
    const { results } = await db.prepare(
      `${META_SELECT} WHERE ${where.join(" AND ")}
        ORDER BY m.useful_count DESC, m.disagree_count ASC, m.created_at DESC LIMIT 100`,
    ).bind(...binds).all();

    const session = await getSessionUser(db, context.request);
    const votes = await votesMap(db, session?.user?.id, results || []);
    return json({
      lane,
      entries: (results || []).map((row) => serializeMetaEntry(row, { myVote: votes.get(row.id) || null })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);
    requireNotMuted(user);

    const rl = await rateLimitHit(db, `meta-suggest:${user.id}`, { limit: 10, windowSec: 86400 });
    if (!rl.ok) return fail("Você sugeriu muitas indicações neste período. Aguarde um pouco.", 429);

    const body = await parseJsonBody(context.request);
    const fields = validateMetaFields(body);

    const duplicate = await db.prepare(
      `SELECT id FROM meta_entries
        WHERE author_id = ? AND hero = ? AND lane = ? AND status IN ('pending', 'approved')`,
    ).bind(user.id, fields.hero, fields.lane).first();
    if (duplicate) return fail("Você já sugeriu este herói nesta rota.", 409);

    const id = uuid();
    const now = nowSec();
    // Mod/admin cria direto como aprovada (sem recompensa de sugestão);
    // usuário comum nasce pending e ganha moedas quando aprovado.
    const status = isModOrAbove(user) ? "approved" : "pending";
    await db.prepare(
      `INSERT INTO meta_entries (id, hero, lane, tier, note, author_id, status,
                                 useful_count, disagree_count, patch, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`,
    ).bind(id, fields.hero, fields.lane, fields.tier, fields.note, user.id, status, fields.patch, now, now).run();

    const row = await getMetaEntry(db, id);
    return json({ entry: serializeMetaEntry(row) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
