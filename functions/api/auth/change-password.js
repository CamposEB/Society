// POST /api/auth/change-password — troca a senha exigindo a atual.
// Body: { current_password, new_password }
// Contas só sociais (sem password_hash) recebem erro claro: elas entram
// pelo provedor. Após a troca, as outras sessões são derrubadas.
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, clientIp } from "../../_lib/respond.js";
import { validatePassword } from "../../_lib/validate.js";
import { hashPassword, verifyPassword } from "../../_lib/password.js";
import { requireUser, createSession } from "../../_lib/session.js";
import { rateLimitHit, hashedKey } from "../../_lib/ratelimit.js";
import { requireDb, nowSec } from "../../_lib/db.js";

const DUMMY_HASH = "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const body = await parseJsonBody(context.request);

    const current = typeof body.current_password === "string" ? body.current_password : "";
    const next = validatePassword(body.new_password);

    const ipKey = await hashedKey("change-password-ip", clientIp(context.request));
    const idKey = await hashedKey("change-password-user", user.id);
    const hit = await rateLimitHit(db, idKey, { limit: 5, windowSec: 900, blockSec: 900 });
    if (!hit.ok) return fail("Muitas tentativas. Aguarde alguns minutos e tente de novo.", 429);

    if (!user.password_hash) {
      return fail("Sua conta entra com Discord e ainda não tem senha. Use a opção abaixo para criar uma senha pela recuperação por email, se houver email cadastrado.", 400);
    }
    const ok = await verifyPassword(current, user.password_hash);
    if (!ok) {
      await verifyPassword(current, DUMMY_HASH).catch(() => false);
      return fail("A senha atual está incorreta.", 401);
    }

    const hash = await hashPassword(next);
    const now = nowSec();
    await db.batch([
      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(hash, user.id),
      // Derruba TODAS as sessões (inclusive a atual) e emite uma nova abaixo:
      // o cookie antigo deixa de funcionar em qualquer aparelho.
      db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
      db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL")
        .bind(now, user.id),
    ]);
    const rotated = await createSession(db, context.request, user.id);
    return json({ ok: true, message: "Senha alterada com sucesso." }, 200, { "Set-Cookie": rotated.header });
  } catch (e) {
    return errorResponse(e);
  }
}
