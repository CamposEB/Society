// GET  /api/tournaments — lista pública (rascunho só de quem criou/moderação)
// POST /api/tournaments — criar (mod/admin)
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../_lib/respond.js";
import { text, optionalText } from "../_lib/validate.js";
import { getSessionUser, requireUser, isModOrAbove } from "../_lib/session.js";
import { requireDb, nowSec, uuid } from "../_lib/db.js";
import { serializeTournament } from "../_lib/tournaments.js";

function validaTimestamp(value, field) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(field + " inválido.");
  return n;
}

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const session = await getSessionUser(db, context.request);
    const viewer = session?.user || null;
    const canSeeDrafts = viewer && isModOrAbove(viewer);

    const listSql = `
      SELECT t.*, u.nick AS champion_nick,
              (SELECT COUNT(*) FROM tournament_entries e
                WHERE e.tournament_id = t.id AND e.status = 'registered') AS entries_count
         FROM tournaments t LEFT JOIN users u ON u.id = t.champion_id`;
    let results;
    if (canSeeDrafts) {
      ({ results } = await db.prepare(`${listSql} ORDER BY t.created_at DESC LIMIT 50`).all());
    } else if (viewer) {
      ({ results } = await db.prepare(
        `${listSql} WHERE t.status != 'draft' OR t.created_by = ? ORDER BY t.created_at DESC LIMIT 50`,
      ).bind(viewer.id).all());
    } else {
      ({ results } = await db.prepare(
        `${listSql} WHERE t.status != 'draft' ORDER BY t.created_at DESC LIMIT 50`,
      ).all());
    }

    return json({
      tournaments: (results || []).map((row) => serializeTournament(row, {
        entriesCount: row.entries_count,
        champion: row.champion_id ? { id: row.champion_id, nick: row.champion_nick } : null,
      })),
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
    if (!isModOrAbove(user)) throw new ApiError("Só moderação pode criar torneios.", 403);
    const body = await parseJsonBody(context.request);

    const title = text(body.title, { field: "Título", max: 120, required: true });
    if (title.length < 3) throw new ApiError("O título precisa de pelo menos 3 caracteres.");
    const description = optionalText(body.description, { field: "Descrição", max: 2000 });
    const maxEntries = Number(body.max_entries ?? 16);
    if (!Number.isInteger(maxEntries) || maxEntries < 2 || maxEntries > 64) {
      throw new ApiError("O número de vagas deve estar entre 2 e 64.");
    }
    const prize = Number(body.prize_coins ?? 0);
    if (!Number.isInteger(prize) || prize < 0 || prize > 1000) {
      throw new ApiError("O prêmio deve ser de 0 a 1.000 moedas.");
    }
    const deadline = validaTimestamp(body.registration_deadline, "Prazo de inscrição");
    const startsAt = validaTimestamp(body.starts_at, "Data de início");

    const id = uuid();
    const now = nowSec();
    await db.prepare(
      `INSERT INTO tournaments (id, title, description, format, status, max_entries, prize_coins,
                                registration_deadline, starts_at, created_by, champion_id, created_at, updated_at)
       VALUES (?, ?, ?, 'single_elimination', 'draft', ?, ?, ?, ?, ?, NULL, ?, ?)`,
    ).bind(id, title, description, maxEntries, prize, deadline, startsAt, user.id, now, now).run();

    await db.prepare(
      `INSERT INTO moderation_actions (id, actor_id, action, target_type, target_id, note, created_at)
       VALUES (?, ?, 'tournament_create', 'tournament', ?, NULL, ?)`,
    ).bind(uuid(), user.id, id, now).run();

    const row = await db.prepare("SELECT * FROM tournaments WHERE id = ?").bind(id).first();
    return json({ tournament: serializeTournament(row) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
