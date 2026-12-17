// POST /api/auth/login — email/nick + senha. Erro sempre genérico.
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, clientIp } from "../../_lib/respond.js";
import { text } from "../../_lib/validate.js";
import { verifyPassword } from "../../_lib/password.js";
import { createSession, publicUser } from "../../_lib/session.js";
import { blockedFor, rateLimitHit, resetRateLimit, hashedKey } from "../../_lib/ratelimit.js";
import { requireDb, getUserByIdentifier } from "../../_lib/db.js";

// Hash fictício válido (PBKDF2 100k) para igualar o tempo de resposta
// quando a conta não existe ou é só OAuth.
const DUMMY_HASH = "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
const GENERIC = "Usuário ou senha incorretos.";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const body = await parseJsonBody(context.request);

    const identifier = text(body.identifier ?? body.email ?? body.nick, { field: "Usuário ou email", max: 254, required: true });
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length > 200) return fail(GENERIC, 401);

    const ip = clientIp(context.request);
    const idKey = await hashedKey("login-id", `${ip}|${identifier.toLowerCase()}`);
    const ipKey = await hashedKey("login-ip", ip);
    if (await blockedFor(db, idKey) > 0 || await blockedFor(db, ipKey) > 0) {
      return fail("Muitas tentativas de entrada. Aguarde alguns minutos e tente de novo.", 429);
    }

    const user = await getUserByIdentifier(db, identifier);
    const passwordOk = user?.password_hash
      ? await verifyPassword(password, user.password_hash)
      : await verifyPassword(password, DUMMY_HASH).then(() => false);

    if (!user || !passwordOk || user.status === "banned") {
      await rateLimitHit(db, idKey, { limit: 5, windowSec: 900, blockSec: 900 });
      await rateLimitHit(db, ipKey, { limit: 20, windowSec: 900, blockSec: 900 });
      return fail(GENERIC, 401);
    }

    await resetRateLimit(db, idKey);
    await resetRateLimit(db, ipKey);
    const session = await createSession(db, context.request, user.id);
    return json({ user: publicUser(user) }, 200, { "Set-Cookie": session.header });
  } catch (e) {
    return errorResponse(e);
  }
}
