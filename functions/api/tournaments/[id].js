// GET   /api/tournaments/:id — detalhe com inscritos e chave
// PATCH /api/tournaments/:id — gerenciar (mod/admin): campos, abrir,
//                               gerar chave, cancelar.
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text, optionalText } from "../../_lib/validate.js";
import { getSessionUser, requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, nowSec, uuid } from "../../_lib/db.js";
import {
  serializeTournament, getTournament, entriesWithUsers, matchesWithUsers, generateBracket,
} from "../../_lib/tournaments.js";

function canSee(viewer, tournament) {
  if (!tournament) return false;
  if (tournament.status !== "draft") return true;
  return Boolean(viewer && (viewer.id === tournament.created_by || isModOrAbove(viewer)));
}

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const tournament = await getTournament(db, context.params.id);
    const session = await getSessionUser(db, context.request);
    if (!canSee(session?.user || null, tournament)) {
      throw new ApiError("Torneio não encontrado.", 404);
    }
    const [entries, matches] = await Promise.all([
      entriesWithUsers(db, tournament.id),
      matchesWithUsers(db, tournament.id),
    ]);
    const championEntry = entries.find((e) => e.user_id === tournament.champion_id);
    return json({
      tournament: serializeTournament(tournament, {
        entriesCount: entries.filter((e) => e.status === "registered" || e.status === "champion" || e.status === "eliminated").length,
        champion: championEntry
          ? { id: championEntry.user_id, nick: championEntry.nick, display_name: championEntry.display_name }
          : (tournament.champion_id ? { id: tournament.champion_id, nick: null, display_name: null } : null),
      }),
      entries,
      matches,
    });
  } catch (e) {
    return errorResponse(e);
  }
}

async function logAction(db, actorId, action, tournamentId) {
  await db.prepare(
    `INSERT INTO moderation_actions (id, actor_id, action, target_type, target_id, note, created_at)
     VALUES (?, ?, ?, 'tournament', ?, NULL, ?)`,
  ).bind(uuid(), actorId, action, tournamentId, nowSec()).run();
}

export async function onRequestPatch(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Só a moderação gerencia torneios.", 403);
    const tournament = await getTournament(db, context.params.id);
    if (!tournament) throw new ApiError("Torneio não encontrado.", 404);
    const body = await parseJsonBody(context.request);
    const action = body.action ? text(body.action, { field: "Ação", max: 30 }) : null;

    if (action && !["open", "generate", "cancel"].includes(action)) {
      throw new ApiError("Ação inválida. Use open, generate ou cancel.");
    }

    if (action === "open") {
      if (tournament.status !== "draft") throw new ApiError("Só torneios em rascunho podem ser abertos.");
      await db.prepare("UPDATE tournaments SET status = 'open', updated_at = ? WHERE id = ?")
        .bind(nowSec(), tournament.id).run();
      await logAction(db, user.id, "tournament_open", tournament.id);
    } else if (action === "generate") {
      if (tournament.status !== "open") throw new ApiError("Só torneios com inscrições abertas podem gerar a chave.");
      await generateBracket(db, tournament);
      await logAction(db, user.id, "tournament_generate", tournament.id);
    } else if (action === "cancel") {
      if (["finished", "cancelled"].includes(tournament.status)) {
        throw new ApiError("Este torneio não pode ser cancelado.");
      }
      await db.prepare("UPDATE tournaments SET status = 'cancelled', updated_at = ? WHERE id = ?")
        .bind(nowSec(), tournament.id).run();
      await logAction(db, user.id, "tournament_cancel", tournament.id);
    } else {
      if (!["draft", "open"].includes(tournament.status)) {
        throw new ApiError("Só é possível editar torneio em rascunho ou com inscrições abertas.");
      }
      const sets = [];
      const values = [];
      if ("title" in body) {
        const title = text(body.title, { field: "Título", max: 120, required: true });
        if (title.length < 3) throw new ApiError("O título precisa de pelo menos 3 caracteres.");
        sets.push("title = ?"); values.push(title);
      }
      if ("description" in body) { sets.push("description = ?"); values.push(optionalText(body.description, { field: "Descrição", max: 2000 })); }
      if ("max_entries" in body) {
        const maxEntries = Number(body.max_entries);
        if (!Number.isInteger(maxEntries) || maxEntries < 2 || maxEntries > 64) {
          throw new ApiError("O número de vagas deve estar entre 2 e 64.");
        }
        const count = await db.prepare(
          "SELECT COUNT(*) AS n FROM tournament_entries WHERE tournament_id = ? AND status = 'registered'",
        ).bind(tournament.id).first();
        if (maxEntries < Number(count?.n || 0)) throw new ApiError("As vagas não podem ser menores que os inscritos atuais.");
        sets.push("max_entries = ?"); values.push(maxEntries);
      }
      if ("prize_coins" in body) {
        const prize = Number(body.prize_coins);
        if (!Number.isInteger(prize) || prize < 0 || prize > 1000) throw new ApiError("O prêmio deve ser de 0 a 1.000 moedas.");
        sets.push("prize_coins = ?"); values.push(prize);
      }
      for (const field of ["registration_deadline", "starts_at"]) {
        if (field in body) {
          const value = body[field] == null || body[field] === "" ? null : Number(body[field]);
          if (value !== null && (!Number.isInteger(value) || value <= 0)) throw new ApiError(field + " inválido.");
          sets.push(`${field} = ?`); values.push(value);
        }
      }
      if (!sets.length) throw new ApiError("Envie ao menos um campo para atualizar.");
      sets.push("updated_at = ?");
      values.push(nowSec(), tournament.id);
      await db.prepare(`UPDATE tournaments SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
      await logAction(db, user.id, "tournament_update", tournament.id);
    }

    const updated = await getTournament(db, tournament.id);
    const entries = await entriesWithUsers(db, tournament.id);
    return json({
      tournament: serializeTournament(updated, {
        entriesCount: entries.filter((e) => e.status !== "withdrawn").length,
      }),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
