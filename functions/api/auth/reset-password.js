// POST /api/auth/reset-password — token de uso único (1h) + nova senha.
// Sucesso invalida os demais tokens e apaga todas as sessões do usuário.
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, clientIp } from "../../_lib/respond.js";
import { validatePassword } from "../../_lib/validate.js";
import { hashPassword, sha256Hex } from "../../_lib/password.js";
import { clearCookieHeader } from "../../_lib/session.js";
import { rateLimitHit, hashedKey } from "../../_lib/ratelimit.js";
import { requireDb, nowSec } from "../../_lib/db.js";

const GENERIC = "Link inválido ou expirado. Peça um novo link de recuperação.";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const body = await parseJsonBody(context.request, 4096).catch(() => ({}));
    const token = String(body.token || "");
    const newPassword = body.new_password ?? body.newPassword;

    if (!token || token.length > 300) return fail(GENERIC, 400);

    const tokenHash = await sha256Hex(token);
    const now = nowSec();
    const row = await db.prepare(
      "SELECT * FROM password_reset_tokens WHERE id = ?",
    ).bind(tokenHash).first();

    if (!row || row.used_at != null || Number(row.expires_at) <= now) {
      const ipKey = await hashedKey("reset-ip", clientIp(context.request));
      const tokenKey = await hashedKey("reset-token", token);
      await rateLimitHit(db, ipKey, { limit: 20, windowSec: 3600 });
      await rateLimitHit(db, tokenKey, { limit: 5, windowSec: 3600 });
      return fail(GENERIC, 400);
    }

    // Senha fraca não consome o token: a pessoa pode corrigir e tentar de novo.
    const validated = validatePassword(newPassword);
    const passwordHash = await hashPassword(validated);

    await db.batch([
      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(passwordHash, row.user_id),
      db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?").bind(now, row.id),
      db.prepare(
        "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
      ).bind(now, row.user_id),
      db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id),
    ]);

    return json(
      { ok: true, message: "Senha alterada com sucesso. Entre com a nova senha." },
      200,
      { "Set-Cookie": clearCookieHeader(context.request) },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
