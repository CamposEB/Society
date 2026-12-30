// POST /api/tournaments/:id/join — inscrever ou sair (body { action: "join"|"leave" })
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../../_lib/respond.js";
import { requireUser, requireNickDefined, requireNotMuted } from "../../../_lib/session.js";
import { rateLimitHit } from "../../../_lib/ratelimit.js";
import { requireDb, nowSec } from "../../../_lib/db.js";
import { charge } from "../../../_lib/coins.js";
import { getTournament, entriesWithUsers } from "../../../_lib/tournaments.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);
    const body = await parseJsonBody(context.request).catch(() => ({}));
    const action = String(body.action || "join");
    if (!["join", "leave"].includes(action)) throw new ApiError("Ação inválida. Use join ou leave.");

    const rl = await rateLimitHit(db, `tournament-join:${user.id}`, { limit: 30, windowSec: 3600 });
    if (!rl.ok) throw new ApiError("Muitas ações em torneios neste período. Aguarde um pouco.", 429);

    const tournament = await getTournament(db, context.params.id);
    if (!tournament) throw new ApiError("Torneio não encontrado.", 404);
    if (tournament.status !== "open") {
      throw new ApiError(action === "join"
        ? "As inscrições deste torneio não estão abertas."
        : "Não é possível sair deste torneio agora.", 400);
    }

    const existing = await db.prepare(
      "SELECT * FROM tournament_entries WHERE tournament_id = ? AND user_id = ?",
    ).bind(tournament.id, user.id).first();

    if (action === "leave") {
      if (!existing || existing.status === "withdrawn") {
        throw new ApiError("Você não está inscrito neste torneio.", 400);
      }
      await db.prepare(
        "UPDATE tournament_entries SET status = 'withdrawn' WHERE tournament_id = ? AND user_id = ?",
      ).bind(tournament.id, user.id).run();
      return json({ joined: false, entries: await entriesWithUsers(db, tournament.id) });
    }

    requireNotMuted(user);
    if (existing && existing.status !== "withdrawn") {
      throw new ApiError("Você já está inscrito neste torneio.", 409);
    }
    if (tournament.registration_deadline && nowSec() > Number(tournament.registration_deadline)) {
      throw new ApiError("O prazo de inscrição deste torneio terminou.", 400);
    }
    const count = await db.prepare(
      "SELECT COUNT(*) AS n FROM tournament_entries WHERE tournament_id = ? AND status = 'registered'",
    ).bind(tournament.id).first();
    if (Number(count?.n || 0) >= Number(tournament.max_entries)) {
      throw new ApiError("Este torneio já está cheio.", 400);
    }

    // Uma inscrição paga dá direito a voltar até o encerramento das inscrições.
    const key = `entry:${tournament.id}:${user.id}`;
    const now = nowSec();
    const available = `EXISTS(SELECT 1 FROM tournaments t WHERE id=? AND status='open'
      AND (registration_deadline IS NULL OR registration_deadline>=?)
      AND (SELECT COUNT(*) FROM tournament_entries WHERE tournament_id=t.id AND status='registered')<max_entries)`;
    const fee = charge(db,user.id,100,"entry",tournament.id,key,tournament.title,now,available,[tournament.id,now]);
    const [, , registration] = await db.batch([...fee.statements,
      db.prepare(`INSERT INTO tournament_entries(tournament_id,user_id,status,created_at)
        SELECT ?,?,'registered',? WHERE ${available}
          AND EXISTS(SELECT 1 FROM coin_ledger WHERE idempotency_key=? AND user_id=? AND reason='entry')
        ON CONFLICT(tournament_id,user_id) DO UPDATE SET status='registered',created_at=excluded.created_at
        WHERE tournament_entries.status='withdrawn'`)
        .bind(tournament.id,user.id,now,tournament.id,now,key,user.id)
    ]);
    if (!registration.meta.changes) throw new ApiError("Verifique a vaga e o saldo de 100 moedas.",409);
    return json({ joined: true, entries: await entriesWithUsers(db, tournament.id) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
