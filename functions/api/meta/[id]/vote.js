// POST /api/meta/:id/vote — { vote: "useful"|"disagree"|null }
// 1 voto por pessoa; pode trocar ou remover. Autor não vota na própria.
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../../_lib/respond.js";
import { requireUser, requireNickDefined } from "../../../_lib/session.js";
import { rateLimitHit } from "../../../_lib/ratelimit.js";
import { requireDb, nowSec } from "../../../_lib/db.js";
import { getMetaEntry, serializeMetaEntry } from "../../../_lib/meta.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);

    const rl = await rateLimitHit(db, `meta-vote:${user.id}`, { limit: 120, windowSec: 3600 });
    if (!rl.ok) throw new ApiError("Muitos votos neste período. Aguarde um pouco.", 429);

    const body = await parseJsonBody(context.request);
    if (!("vote" in body)) throw new ApiError("Envie { vote: 'useful', 'disagree' ou null }.");
    const vote = body.vote === null ? null : String(body.vote);
    if (vote !== null && !["useful", "disagree"].includes(vote)) {
      throw new ApiError("Voto inválido. Use useful, disagree ou null.");
    }

    const entry = await getMetaEntry(db, context.params.id);
    if (!entry || entry.status !== "approved") throw new ApiError("Indicação não encontrada.", 404);
    if (entry.author_id === user.id) {
      throw new ApiError("Você não pode votar na sua própria sugestão.", 400);
    }

    const prev = await db.prepare(
      "SELECT vote FROM meta_votes WHERE entry_id = ? AND user_id = ?",
    ).bind(entry.id, user.id).first();
    const prevVote = prev?.vote || null;

    let useful = Number(entry.useful_count || 0);
    let disagree = Number(entry.disagree_count || 0);
    if (prevVote === "useful") useful = Math.max(0, useful - 1);
    if (prevVote === "disagree") disagree = Math.max(0, disagree - 1);
    if (vote === "useful") useful += 1;
    if (vote === "disagree") disagree += 1;

    const statements = [];
    if (vote === null) {
      statements.push(db.prepare("DELETE FROM meta_votes WHERE entry_id = ? AND user_id = ?")
        .bind(entry.id, user.id));
    } else if (prevVote) {
      statements.push(db.prepare("UPDATE meta_votes SET vote = ? WHERE entry_id = ? AND user_id = ?")
        .bind(vote, entry.id, user.id));
    } else {
      statements.push(db.prepare(
        "INSERT INTO meta_votes (entry_id, user_id, vote, created_at) VALUES (?, ?, ?, ?)",
      ).bind(entry.id, user.id, vote, nowSec()));
    }
    statements.push(db.prepare(
      "UPDATE meta_entries SET useful_count = ?, disagree_count = ? WHERE id = ?",
    ).bind(useful, disagree, entry.id));
    await db.batch(statements);

    const updated = await getMetaEntry(db, entry.id);
    return json({ entry: serializeMetaEntry(updated, { myVote: vote }) });
  } catch (e) {
    return errorResponse(e);
  }
}
