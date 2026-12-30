import { ApiError, assertSameOrigin, errorResponse, json, parseJsonBody } from "../../_lib/respond.js";
import { requireDb } from "../../_lib/db.js";
import { requireUser, requireNickDefined } from "../../_lib/session.js";
import { setCopaConfig } from "../../_lib/copa-config.js";

// POST /api/admin/copa-settings — DEV/ADM atualizam as vagas da Copa.
export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);
    if (!["dev", "admin"].includes(user.role))
      throw new ApiError("Apenas DEV/ADM atualizam as vagas da Copa.", 403);
    const body = await parseJsonBody(context.request);
    const inscritas = Number(body.inscritas);
    const total = Number(body.total);
    if (!Number.isInteger(inscritas) || !Number.isInteger(total) || inscritas < 0 || total < 1 || total > 500 || inscritas > total)
      throw new ApiError("Informe equipes inscritas entre 0 e o total (1 a 500).", 400);
    return json(await setCopaConfig(db, user.id, { inscritas, total }));
  } catch (e) {
    return errorResponse(e);
  }
}
