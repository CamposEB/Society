// POST /api/auth/logout — apaga a sessão no banco e limpa o cookie.
import { json, errorResponse, assertSameOrigin } from "../../_lib/respond.js";
import { deleteCurrentSession, clearSessionCookieHeaders } from "../../_lib/session.js";
import { requireDb } from "../../_lib/db.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    await deleteCurrentSession(db, context.request);
    const res = json({ ok: true });
    for (const header of clearSessionCookieHeaders(context.request)) res.headers.append("Set-Cookie", header);
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
