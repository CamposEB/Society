// POST /api/auth/forgot-password — sempre responde a mesma mensagem
// genérica, exista ou não a conta. Nunca revela se o email está cadastrado.
import { json, errorResponse, parseJsonBody, assertSameOrigin, clientIp } from "../../_lib/respond.js";
import { validEmailFormat } from "../../_lib/validate.js";
import { randomToken, sha256Hex } from "../../_lib/password.js";
import { rateLimitHit, hashedKey } from "../../_lib/ratelimit.js";
import { sendPasswordResetEmail, appOrigin } from "../../_lib/email.js";
import { requireDb, getUserByEmail, nowSec } from "../../_lib/db.js";

const GENERIC_MESSAGE = "Se houver uma conta com esse email, enviaremos um link de recuperação.";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const body = await parseJsonBody(context.request).catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();

    // Mesmo caminho de trabalho haja conta ou não (token+hash gerados
    // sempre); o envio roda em waitUntil para não atrasar a resposta.
    const token = randomToken(32);
    const tokenHash = await sha256Hex(token);

    if (validEmailFormat(email)) {
      const ipKey = await hashedKey("forgot-ip", clientIp(context.request));
      const emailKey = await hashedKey("forgot-email", email);
      const byIp = await rateLimitHit(db, ipKey, { limit: 20, windowSec: 3600 });
      const byEmail = await rateLimitHit(db, emailKey, { limit: 3, windowSec: 3600 });

      if (byIp.ok && byEmail.ok) {
        const user = await getUserByEmail(db, email);
        if (user && user.password_hash) {
          const now = nowSec();
          await db.batch([
            db.prepare(
              "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
            ).bind(now, user.id),
            db.prepare(
              "INSERT INTO password_reset_tokens (id, user_id, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)",
            ).bind(tokenHash, user.id, now + 3600, now),
          ]);
          const testMode = String(context.env?.SOCIETY_TEST_MODE || '') === '1';
          const origin = testMode ? new URL(context.request.url).origin : appOrigin(context.request, context.env);
          const emailEnv = testMode
            ? { APP_ORIGIN: origin, SOCIETY_TEST_MODE: '1', RESEND_API_KEY: '', EMAIL_FROM: '' }
            : context.env;
          const resetUrl = `${origin}/redefinir-senha.html?token=${token}`;
          const sending = sendPasswordResetEmail(emailEnv, {
            to: user.email,
            name: user.display_name,
            resetUrl,
          });
          if (testMode) await sending;
          else if (typeof context.waitUntil === "function") context.waitUntil(sending);
          else await sending;
        }
      }
    }

    return json({ message: GENERIC_MESSAGE });
  } catch (e) {
    return errorResponse(e);
  }
}
