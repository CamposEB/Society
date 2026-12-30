import { ApiError, assertSameOrigin, errorResponse, json, parseJsonBody } from "../../_lib/respond.js";
import { requireDb } from "../../_lib/db.js";
import { requireUser, requireNickDefined } from "../../_lib/session.js";
import { TITLE_LABELS } from "../../_lib/titles.js";

// Equipar título: "none" (nenhum), "custom" (volta ao personalizado antigo)
// ou uma chave de conquista já desbloqueada. Sem moeda, sem compra.
export async function onRequestPost({ request, env }) {
  try {
    assertSameOrigin(request);
    const db = requireDb(env);
    const { user } = await requireUser(db, request);
    requireNickDefined(user);
    const { title_key } = await parseJsonBody(request);
    const key = String(title_key || "");
    let value;
    if (key === "none") {
      value = "none";
    } else if (key === "custom") {
      if (!String(user.profile_title || "").trim()) throw new ApiError("Você não tem título personalizado salvo.", 400);
      value = null;
    } else if (TITLE_LABELS[key]) {
      const granted = await db.prepare("SELECT 1 AS ok FROM user_titles WHERE user_id=? AND title_key=?")
        .bind(user.id, key).first().catch(() => null);
      if (!granted) throw new ApiError("Título ainda não desbloqueado.", 403);
      value = key;
    } else {
      throw new ApiError("Título inválido.", 400);
    }
    try {
      await db.prepare("UPDATE users SET equipped_achievement=? WHERE id=?").bind(value, user.id).run();
    } catch {
      throw new ApiError("Títulos disponíveis em breve.", 503);
    }
    return json({ equipped_achievement: value });
  } catch (e) {
    return errorResponse(e);
  }
}
