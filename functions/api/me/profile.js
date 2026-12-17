// POST /api/me/profile — cria o nick no 1º acesso / edita o perfil.
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { validateNick, validateProfileFields } from "../../_lib/validate.js";
import { requireUser, publicUser } from "../../_lib/session.js";
import { requireDb, getUserByNick } from "../../_lib/db.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const body = await parseJsonBody(context.request);

    const sets = [];
    const values = [];

    if ("nick" in body) {
      const nick = validateNick(body.nick);
      const conflict = await getUserByNick(db, nick);
      if (conflict && conflict.id !== user.id) {
        return fail("Este nick já está em uso. Escolha outro.", 409);
      }
      sets.push("nick = ?");
      values.push(nick);
      sets.push("needs_nick = 0");
    }

    const fields = validateProfileFields(body);
    for (const [key, value] of Object.entries(fields)) {
      sets.push(`${key} = ?`);
      values.push(value);
    }

    if (!sets.length) throw new ApiError("Envie ao menos um campo para atualizar.");

    try {
      await db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`)
        .bind(...values, user.id)
        .run();
    } catch (e) {
      if (String(e?.message || "").includes("UNIQUE")) {
        return fail("Este nick já está em uso. Escolha outro.", 409);
      }
      throw e;
    }

    const updated = await db.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first();
    return json({ user: publicUser(updated) });
  } catch (e) {
    return errorResponse(e);
  }
}
