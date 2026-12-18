// GET /api/coins — saldo + extrato do usuário logado (paginado).
import { json, errorResponse } from "../_lib/respond.js";
import { pageParam } from "../_lib/validate.js";
import { requireUser } from "../_lib/session.js";
import { requireDb, getUserById } from "../_lib/db.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const page = pageParam(context.request.url);
    const pageSize = 20;
    const { results } = await db.prepare(
      `SELECT cl.id, cl.amount, cl.reason, cl.source_type, cl.source_id, cl.note, cl.created_at,
              actor.nick AS actor_nick
         FROM coin_ledger cl LEFT JOIN users actor ON actor.id = cl.actor_id
        WHERE cl.user_id = ? ORDER BY cl.created_at DESC, cl.id DESC
        LIMIT ? OFFSET ?`,
    ).bind(user.id, pageSize, (page - 1) * pageSize).all();

    const fresh = await getUserById(db, user.id);
    return json({
      balance: Number(fresh?.coins || 0),
      coins: Number(fresh?.coins || 0),
      entries: (results || []).map((r) => ({
        id: r.id,
        amount: Number(r.amount),
        reason: r.reason,
        source_type: r.source_type ?? null,
        source_id: r.source_id ?? null,
        note: r.note ?? null,
        // Quem concedeu/estornou (dev/mod/adm) — null p/ prêmio de torneio e compras.
        actor_nick: r.actor_nick ?? null,
        created_at: Number(r.created_at),
      })),
      page,
      page_size: pageSize,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
