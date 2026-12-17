// GET /api/me — usuário da sessão ou 401.
import { json, fail, errorResponse } from "../_lib/respond.js";
import { getSessionUser, publicUser } from "../_lib/session.js";
import { requireDb } from "../_lib/db.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const session = await getSessionUser(db, context.request);
    if (!session) return fail("Você precisa entrar para continuar.", 401);
    return json({ user: publicUser(session.user) });
  } catch (e) {
    return errorResponse(e);
  }
}
