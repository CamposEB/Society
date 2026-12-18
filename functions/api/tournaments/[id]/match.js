// POST /api/tournaments/:id/match
// Body: { match_id, action: "report"|"confirm"|"override", score?, winner_id? }
// report: jogador da partida lança o placar (reported).
// confirm: adversário (ou mod/admin) confirma o placar lançado.
// override: mod/admin corrige placar/vencedor (com registro).
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../../_lib/respond.js";
import { text } from "../../../_lib/validate.js";
import { requireUser, isModOrAbove } from "../../../_lib/session.js";
import { rateLimitHit } from "../../../_lib/ratelimit.js";
import { requireDb, nowSec, uuid } from "../../../_lib/db.js";
import {
  getTournament, parseScore, confirmMatchWinner, matchesWithUsers,
} from "../../../_lib/tournaments.js";

async function getMatch(db, tournamentId, matchId) {
  return db.prepare(
    "SELECT * FROM tournament_matches WHERE tournament_id = ? AND id = ?",
  ).bind(tournamentId, matchId).first();
}

async function nextMatchOf(db, tournamentId, match) {
  return db.prepare(
    "SELECT * FROM tournament_matches WHERE tournament_id = ? AND round = ? AND position = ?",
  ).bind(tournamentId, match.round + 1, Math.ceil(match.position / 2)).first();
}

// Mod/admin corrigindo partida já confirmada (só rodadas intermediárias):
// desfaz o avanço anterior e confirma o novo vencedor.
async function overrideConfirmed(db, tournament, match, winnerId, score) {
  const next = await nextMatchOf(db, tournament.id, match);
  if (next) {
    if (["confirmed", "bye"].includes(next.status)) {
      throw new ApiError("A próxima partida já foi decidida; não é possível corrigir esta agora.", 400);
    }
    const column = match.position % 2 === 1 ? "player1_id" : "player2_id";
    const statements = [
      db.prepare(`UPDATE tournament_matches SET ${column} = NULL, updated_at = ? WHERE id = ?`)
        .bind(nowSec(), next.id),
    ];
    if (next.status === "reported") {
      statements.push(db.prepare(
        "UPDATE tournament_matches SET status = 'pending', score = NULL, reported_by = NULL, winner_id = NULL, updated_at = ? WHERE id = ?",
      ).bind(nowSec(), next.id));
    }
    await db.batch(statements);
  }

  const loserId = winnerId === match.player1_id ? match.player2_id : match.player1_id;
  const now = nowSec();
  await db.batch([
    db.prepare(
      "UPDATE tournament_matches SET status = 'confirmed', winner_id = ?, score = ?, reported_by = ?, updated_at = ? WHERE id = ?",
    ).bind(winnerId, score, null, now, match.id),
    db.prepare("UPDATE tournament_entries SET status = 'eliminated' WHERE tournament_id = ? AND user_id = ?")
      .bind(tournament.id, loserId),
    db.prepare("UPDATE tournament_entries SET status = 'registered' WHERE tournament_id = ? AND user_id = ?")
      .bind(tournament.id, winnerId),
  ]);
  // Avança o novo vencedor (sem tratar como final: override de final
  // encerrada é bloqueado na rota).
  if (next) {
    const column = match.position % 2 === 1 ? "player1_id" : "player2_id";
    await db.prepare(`UPDATE tournament_matches SET ${column} = ?, updated_at = ? WHERE id = ?`)
      .bind(winnerId, now, next.id).run();
  }
  return { isFinal: false, prize: null };
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const isMod = isModOrAbove(user);

    const rl = await rateLimitHit(db, `tournament-match:${user.id}`, { limit: 60, windowSec: 3600 });
    if (!rl.ok) throw new ApiError("Muitas ações em partidas neste período. Aguarde um pouco.", 429);

    const body = await parseJsonBody(context.request);
    const matchId = text(body.match_id, { field: "Partida", max: 100, required: true });
    const action = text(body.action, { field: "Ação", max: 20, required: true });
    if (!["report", "confirm", "override"].includes(action)) {
      throw new ApiError("Ação inválida. Use report, confirm ou override.");
    }

    const tournament = await getTournament(db, context.params.id);
    if (!tournament) throw new ApiError("Torneio não encontrado.", 404);
    if (tournament.status !== "ongoing") throw new ApiError("Este torneio não está em andamento.", 400);

    const match = await getMatch(db, tournament.id, matchId);
    if (!match) throw new ApiError("Partida não encontrada.", 404);
    if (match.status === "bye") throw new ApiError("Esta partida foi decidida por bye.");
    if (!match.player1_id || !match.player2_id) {
      throw new ApiError("Esta partida ainda não tem os dois jogadores.");
    }
    const isPlayer = user.id === match.player1_id || user.id === match.player2_id;

    if (action === "report") {
      if (!isPlayer) throw new ApiError("Só quem joga esta partida pode lançar o placar.", 403);
      if (match.status !== "pending") throw new ApiError("Esta partida já tem um placar lançado.");
      const { score } = parseScore(body.score);
      await db.prepare(
        "UPDATE tournament_matches SET status = 'reported', score = ?, reported_by = ?, updated_at = ? WHERE id = ?",
      ).bind(score, user.id, nowSec(), match.id).run();
    } else if (action === "confirm") {
      if (match.status !== "reported") throw new ApiError("Não há placar lançado para confirmar.");
      const isOpponent = user.id !== match.reported_by && isPlayer;
      if (!isOpponent && !isMod) {
        throw new ApiError("Quem lançou o placar não confirma. Peça a confirmação do adversário ou da moderação.", 403);
      }
      const { winnerSide } = parseScore(match.score);
      const winnerId = winnerSide === 1 ? match.player1_id : match.player2_id;
      await confirmMatchWinner(db, tournament, match, winnerId, match.score);
    } else {
      // override (mod/admin)
      if (!isMod) throw new ApiError("Só a moderação pode corrigir um resultado.", 403);
      const { score, winnerSide } = parseScore(body.score);
      let winnerId;
      if (body.winner_id) {
        winnerId = String(body.winner_id);
        const expected = winnerSide === 1 ? match.player1_id : match.player2_id;
        if (winnerId !== match.player1_id && winnerId !== match.player2_id) {
          throw new ApiError("O vencedor informado não joga esta partida.");
        }
        if (winnerId !== expected) {
          throw new ApiError("O vencedor não combina com o placar informado.");
        }
      } else {
        winnerId = winnerSide === 1 ? match.player1_id : match.player2_id;
      }

      if (match.status === "confirmed") {
        if (tournament.status === "finished") {
          throw new ApiError("Torneio encerrado: a final confirmada não pode ser alterada.", 400);
        }
        await overrideConfirmed(db, tournament, match, winnerId, score);
      } else {
        await confirmMatchWinner(db, tournament, match, winnerId, score);
      }
      await db.prepare(
        `INSERT INTO moderation_actions (id, actor_id, action, target_type, target_id, note, created_at)
         VALUES (?, ?, 'tournament_match_override', 'tournament_match', ?, ?, ?)`,
      ).bind(uuid(), user.id, match.id, `placar ${score}`, nowSec()).run();
    }

    const freshTournament = await getTournament(db, tournament.id);
    return json({
      tournament_status: freshTournament.status,
      champion_id: freshTournament.champion_id ?? null,
      matches: await matchesWithUsers(db, tournament.id),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
