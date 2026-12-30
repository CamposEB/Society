// GET/PATCH/DELETE /api/builds/:id
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { validateBuildFields } from "../../_lib/validate.js";
import {
  getSessionUser, requireUser, requireNickDefined, requireNotMuted, isModOrAbove,
} from "../../_lib/session.js";
import { requireDb, nowSec } from "../../_lib/db.js";
import {
  serializeBuild, requireBuild, canViewBuild, votesFor, parseItems, itemsEqual, attachTitleLabels,
} from "../../_lib/builds.js";

function assertCanEdit(user, row) {
  if (user.id !== row.author_id && !isModOrAbove(user)) {
    throw new ApiError("Você só pode editar as suas próprias builds.", 403);
  }
}

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const row = await requireBuild(db, context.params.id);
    const session = await getSessionUser(db, context.request);
    const viewer = session?.user || null;
    if (!canViewBuild(viewer, row)) throw new ApiError("Build não encontrada.", 404);
    const { votes, supportsNegative } = await votesFor(db, viewer?.id, [row.id]);
    await attachTitleLabels(db, [row], (r) => r.author_id, (r, l) => { r.author_achievement_label = l; });
    return json({ build: serializeBuild(row, { vote: votes.get(row.id), voteSupport: supportsNegative }) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPatch(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);
    const row = await requireBuild(db, context.params.id);
    assertCanEdit(user, row);
    if (user.id === row.author_id) requireNotMuted(user);

    const body = await parseJsonBody(context.request);
    const fields = validateBuildFields(body, { partial: true });
    if (!Object.keys(fields).length) throw new ApiError("Envie ao menos um campo para atualizar.");

    const sets = [];
    const values = [];
    for (const key of ["hero", "lane", "emblem", "spell", "patch", "notes"]) {
      if (key in fields) {
        sets.push(`${key} = ?`);
        values.push(fields[key]);
      }
    }
    if ("items" in fields) {
      sets.push("items_json = ?");
      values.push(JSON.stringify(fields.items));
    }

    const heroChanged = "hero" in fields && fields.hero !== row.hero;
    const itemsChanged = "items" in fields && !itemsEqual(fields.items, parseItems(row));
    let nextStatus = row.status;
    if (row.status === "approved" && (heroChanged || itemsChanged)) nextStatus = "pending";
    if (row.status === "rejected") nextStatus = "pending";
    if (nextStatus !== row.status) {
      sets.push("status = ?");
      values.push(nextStatus);
    }

    const now = nowSec();
    sets.push("updated_at = ?");
    values.push(now);
    values.push(row.id);
    await db.prepare(`UPDATE builds SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();

    const updated = await requireBuild(db, row.id);
    if (updated) await attachTitleLabels(db, [updated], (r) => r.author_id, (r, l) => { r.author_achievement_label = l; });
    return json({ build: serializeBuild(updated) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestDelete(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);
    const row = await requireBuild(db, context.params.id);
    assertCanEdit(user, row);
    await db.batch([
      db.prepare("DELETE FROM build_likes WHERE build_id = ?").bind(row.id),
      db.prepare("DELETE FROM builds WHERE id = ?").bind(row.id),
    ]);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
