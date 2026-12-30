// POST /api/mod/password-reset-link — gera link de uso único para entrega manual.
import { json, errorResponse, ApiError, parseJsonBody, assertSameOrigin } from "../../_lib/respond.js";
import { requireUser } from "../../_lib/session.js";
import { requireDb, nowSec } from "../../_lib/db.js";
import { randomToken, sha256Hex } from "../../_lib/password.js";
import { appOrigin } from "../../_lib/email.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user: actor } = await requireUser(db, context.request);
    if (!["dev", "admin"].includes(String(actor.role || "").toLowerCase())) {
      throw new ApiError("Somente DEV e ADM podem gerar links manuais.", 403);
    }
    const body = await parseJsonBody(context.request);
    const nick = String(body.nick || "").trim();
    if (!nick || nick.length > 40) throw new ApiError("Informe um nick válido.", 400);
    const target = await db.prepare("SELECT id, nick FROM users WHERE lower(nick) = lower(?)").bind(nick).first();
    if (!target) throw new ApiError("Usuário não encontrado.", 404);
    const token = randomToken(32);
    const now = nowSec();
    await db.batch([
      db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL").bind(now, target.id),
      db.prepare("INSERT INTO password_reset_tokens (id, user_id, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)").bind(await sha256Hex(token), target.id, now + 3600, now),
    ]);
    const origin = appOrigin(context.request, context.env);
    return json({ url: `${origin}/redefinir-senha.html?token=${token}`, expires_in: 3600, nick: target.nick });
  } catch (e) { return errorResponse(e); }
}
