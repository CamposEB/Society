// Torneios mata-mata simples: chave por ordem de inscrição (seeds),
// bye automático, resultado lançado por um jogador e confirmado pelo outro.
import { ApiError } from "./respond.js";
import { nowSec, uuid } from "./db.js";
import { creditCoins } from "./coins.js";
import { mediaUrlForKey } from "./session.js";

export function serializeTournament(row, { entriesCount = 0, champion = null } = {}) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    format: row.format,
    status: row.status,
    max_entries: Number(row.max_entries),
    entries_count: Number(entriesCount || 0),
    prize_coins: Number(row.prize_coins || 0),
    registration_deadline: row.registration_deadline ?? null,
    starts_at: row.starts_at ?? null,
    created_by: row.created_by,
    champion,
    champion_id: row.champion_id ?? null,
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
  };
}

export async function getTournament(db, id) {
  if (!id) return null;
  return db.prepare("SELECT * FROM tournaments WHERE id = ?").bind(String(id)).first();
}

export async function entriesWithUsers(db, tournamentId) {
  const { results } = await db.prepare(
    `SELECT e.*, u.nick AS nick, u.display_name AS display_name, u.avatar_url AS avatar_url, u.avatar_r2_key AS avatar_r2_key
       FROM tournament_entries e JOIN users u ON u.id = e.user_id
      WHERE e.tournament_id = ?
      ORDER BY CASE WHEN e.seed IS NULL THEN 1 ELSE 0 END, e.seed ASC, e.created_at ASC, e.rowid ASC`,
  ).bind(tournamentId).all();
  return (results || []).map((r) => ({
    user_id: r.user_id,
    nick: r.nick,
    display_name: r.display_name,
    avatar_url: mediaUrlForKey(r.avatar_r2_key) || r.avatar_url || null,
    seed: r.seed == null ? null : Number(r.seed),
    status: r.status,
    created_at: Number(r.created_at),
  }));
}

function playerOf(row, idKey, nickPrefix) {
  if (!row[idKey]) return null;
  return {
    id: row[idKey],
    nick: row[`${nickPrefix}_nick`] ?? null,
    display_name: row[`${nickPrefix}_display_name`] ?? null,
    avatar_url: mediaUrlForKey(row[`${nickPrefix}_avatar_r2_key`]) || row[`${nickPrefix}_avatar_url`] || null,
  };
}

export async function matchesWithUsers(db, tournamentId) {
  const { results } = await db.prepare(
    `SELECT m.*,
            p1.nick AS p1_nick, p1.display_name AS p1_display_name, p1.avatar_url AS p1_avatar_url, p1.avatar_r2_key AS p1_avatar_r2_key,
            p2.nick AS p2_nick, p2.display_name AS p2_display_name, p2.avatar_url AS p2_avatar_url, p2.avatar_r2_key AS p2_avatar_r2_key,
            w.nick AS w_nick, w.display_name AS w_display_name, w.avatar_url AS w_avatar_url, w.avatar_r2_key AS w_avatar_r2_key
       FROM tournament_matches m
       LEFT JOIN users p1 ON p1.id = m.player1_id
       LEFT JOIN users p2 ON p2.id = m.player2_id
       LEFT JOIN users w ON w.id = m.winner_id
      WHERE m.tournament_id = ?
      ORDER BY m.round ASC, m.position ASC`,
  ).bind(tournamentId).all();
  return (results || []).map((r) => ({
    id: r.id,
    round: Number(r.round),
    position: Number(r.position),
    player1: playerOf(r, "player1_id", "p1"),
    player2: playerOf(r, "player2_id", "p2"),
    winner: playerOf(r, "winner_id", "w"),
    winner_id: r.winner_id ?? null,
    score: r.score ?? null,
    status: r.status,
    reported_by: r.reported_by ?? null,
  }));
}

async function totalRounds(db, tournamentId) {
  const row = await db.prepare(
    "SELECT MAX(round) AS rounds FROM tournament_matches WHERE tournament_id = ?",
  ).bind(tournamentId).first();
  return Number(row?.rounds || 0);
}

async function nextMatch(db, tournamentId, round, position) {
  return db.prepare(
    "SELECT * FROM tournament_matches WHERE tournament_id = ? AND round = ? AND position = ?",
  ).bind(tournamentId, round, position).first();
}

// Gera a chave completa. Seeds pela ordem de inscrição; cabeças de chave
// enfrentam os últimos (1 vs N, 2 vs N-1...); bye avança automaticamente.
export async function generateBracket(db, tournament) {
  const existing = await db.prepare(
    "SELECT COUNT(*) AS n FROM tournament_matches WHERE tournament_id = ?",
  ).bind(tournament.id).first();
  if (Number(existing?.n || 0) > 0) throw new ApiError("A chave deste torneio já foi gerada.");

  const { results: entries } = await db.prepare(
    `SELECT * FROM tournament_entries
      WHERE tournament_id = ? AND status = 'registered'
      ORDER BY created_at ASC, rowid ASC`,
  ).bind(tournament.id).all();
  const list = entries || [];
  if (list.length < 2) throw new ApiError("É preciso pelo menos 2 inscritos para gerar a chave.");

  let size = 2;
  while (size < list.length) size *= 2;
  const rounds = Math.log2(size);
  const bySeed = new Map(list.map((entry, i) => [i + 1, entry]));
  const now = nowSec();
  const statements = [];

  list.forEach((entry, i) => {
    statements.push(db.prepare(
      "UPDATE tournament_entries SET seed = ? WHERE tournament_id = ? AND user_id = ?",
    ).bind(i + 1, tournament.id, entry.user_id));
  });

  // Cria todas as partidas das rodadas.
  const matches = new Map(); // "round:pos" -> id
  for (let round = 1; round <= rounds; round += 1) {
    const count = size / (2 ** round);
    for (let position = 1; position <= count; position += 1) {
      let player1 = null;
      let player2 = null;
      let winner = null;
      let status = "pending";
      if (round === 1) {
        const head = bySeed.get(position);
        const tail = bySeed.get(size + 1 - position);
        player1 = head?.user_id || null;
        player2 = tail?.user_id || null;
        if (!player2 && player1) { status = "bye"; winner = player1; }
      }
      const id = uuid();
      matches.set(`${round}:${position}`, { id, player1, player2, winner, status });
      statements.push(db.prepare(
        `INSERT INTO tournament_matches (id, tournament_id, round, position, player1_id, player2_id,
                                         winner_id, score, status, reported_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?)`,
      ).bind(id, tournament.id, round, position, player1, player2, winner, status, now, now));
    }
  }

  // Avança automaticamente os vencedores de bye.
  if (rounds > 1) {
    for (let position = 1; position <= size / 2; position += 1) {
      const match = matches.get(`1:${position}`);
      if (match?.status === "bye" && match.winner) {
        const next = matches.get(`2:${Math.ceil(position / 2)}`);
        if (next) {
          if (position % 2 === 1) next.player1 = match.winner;
          else next.player2 = match.winner;
        }
      }
    }
    // Reescreve as partidas da rodada 2 já com os jogadores de bye.
    for (let position = 1; position <= size / 4; position += 1) {
      const match = matches.get(`2:${position}`);
      if (match) {
        statements.push(db.prepare(
          "UPDATE tournament_matches SET player1_id = ?, player2_id = ? WHERE id = ?",
        ).bind(match.player1, match.player2, match.id));
      }
    }
  }

  statements.push(db.prepare(
    "UPDATE tournaments SET status = 'ongoing', updated_at = ? WHERE id = ?",
  ).bind(now, tournament.id));
  await db.batch(statements);
}

export function parseScore(scoreRaw) {
  const text = String(scoreRaw || "").trim();
  const match = text.match(/^(\d{1,3})\s*(?:x|X|:|-)\s*(\d{1,3})$/);
  if (!match) throw new ApiError("Placar inválido. Use algo como 2x1.");
  const side1 = Number(match[1]);
  const side2 = Number(match[2]);
  if (side1 === side2) throw new ApiError("Placar empatado não decide mata-mata.");
  return { score: `${side1}x${side2}`, winnerSide: side1 > side2 ? 1 : 2 };
}

async function advanceWinner(db, tournamentId, match, winnerId) {
  const rounds = await totalRounds(db, tournamentId);
  if (match.round >= rounds) return false;
  const next = await nextMatch(db, tournamentId, match.round + 1, Math.ceil(match.position / 2));
  if (!next) return false;
  const column = match.position % 2 === 1 ? "player1_id" : "player2_id";
  await db.prepare(
    `UPDATE tournament_matches SET ${column} = ?, updated_at = ? WHERE id = ?`,
  ).bind(winnerId, nowSec(), next.id).run();
  return true;
}

// Confirma o vencedor de uma partida: elimina o perdedor, avança na chave
// e, na final, encerra o torneio e credita o prêmio (1x, com idempotência).
export async function confirmMatchWinner(db, tournament, match, winnerId, score) {
  const loserId = winnerId === match.player1_id ? match.player2_id : match.player1_id;
  const rounds = await totalRounds(db, tournament.id);
  const isFinal = Number(match.round) === rounds;
  const now = nowSec();
  const statements = [
    db.prepare(
      "UPDATE tournament_matches SET status = 'confirmed', winner_id = ?, score = ?, updated_at = ? WHERE id = ?",
    ).bind(winnerId, score, now, match.id),
  ];
  if (loserId) {
    statements.push(db.prepare(
      "UPDATE tournament_entries SET status = 'eliminated' WHERE tournament_id = ? AND user_id = ?",
    ).bind(tournament.id, loserId));
  }
  if (isFinal) {
    statements.push(db.prepare(
      "UPDATE tournament_entries SET status = 'champion' WHERE tournament_id = ? AND user_id = ?",
    ).bind(tournament.id, winnerId));
    statements.push(db.prepare(
      "UPDATE tournaments SET status = 'finished', champion_id = ?, updated_at = ? WHERE id = ?",
    ).bind(winnerId, now, tournament.id));
  }
  await db.batch(statements);

  if (!isFinal) await advanceWinner(db, tournament.id, match, winnerId);

  let prize = null;
  if (isFinal && Number(tournament.prize_coins || 0) > 0) {
    prize = await creditCoins(db, winnerId, Number(tournament.prize_coins), {
      reason: "tournament",
      sourceType: "tournament",
      sourceId: tournament.id,
      idempotencyKey: `tournament:${tournament.id}:champion`,
      applyDailyCap: false,
    });
  }
  return { isFinal, prize };
}
