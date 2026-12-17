// POST /api/auth/logout — apaga a sessão no banco e limpa o cookie.
import { json, errorResponse, assertSameOrigin } from "../../_lib/respond.js";
import { deleteCurrentSession, clearCookieHeader } from "../../_lib/session.js";
import { requireDb } from "../../_lib/db.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    await deleteCurrentSession(db, context.request);
    return json({ ok: true }, 200, { "Set-Cookie": clearCookieHeader(context.request) });
  } catch (e) {
    return errorResponse(e);
  }
}
