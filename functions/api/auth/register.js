// POST /api/auth/register — cadastro por email e/ou nick + senha.
// Body: { nick?, email?, password, display_name? }
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, clientIp, ApiError } from "../../_lib/respond.js";
import { text, validateNick, normalizeEmail, validatePassword } from "../../_lib/validate.js";
import { hashPassword } from "../../_lib/password.js";
import { createSession, publicUser } from "../../_lib/session.js";
import { rateLimitHit, hashedKey } from "../../_lib/ratelimit.js";
import { requireDb, getUserByNick, getUserByEmail, nowSec, uuid } from "../../_lib/db.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const body = await parseJsonBody(context.request);

    const ipKey = await hashedKey("register-ip", clientIp(context.request));
    const rl = await rateLimitHit(db, ipKey, { limit: 30, windowSec: 3600 });
    if (!rl.ok) return fail("Muitas tentativas de cadastro. Aguarde um pouco e tente de novo.", 429);

    const password = validatePassword(body.password);
    const nick = body.nick ? validateNick(body.nick) : null;
    const email = body.email ? normalizeEmail(body.email) : null;
    if (!nick && !email) {
      throw new ApiError("Cadastre um nick ou um email. Recomendamos informar os dois: sem email, não há como recuperar a senha.");
    }
    const displayName = body.display_name
      ? text(body.display_name, { field: "Nome de exibição", max: 40 })
      : nick || email.split("@")[0];

    if (nick && await getUserByNick(db, nick)) {
      return fail("Este nick já está em uso. Escolha outro.", 409);
    }
    if (email && await getUserByEmail(db, email)) {
      return fail("Este email já está cadastrado. Tente entrar.", 409);
    }

    const passwordHash = await hashPassword(password);
    const finalNick = nick || `u_${uuid().replaceAll("-", "").slice(0, 10)}`;
    const id = uuid();
    const now = nowSec();

    try {
      await db.prepare(
        `INSERT INTO users (id, nick, display_name, email, password_hash, avatar_url, role,
                            rank, lane, main_hero, game_id, bio, coins, status, needs_nick, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, 'user', NULL, NULL, NULL, NULL, NULL, 0, 'active', ?, ?)`,
      ).bind(id, finalNick, displayName, email, passwordHash, nick ? 0 : 1, now).run();
    } catch (e) {
      if (String(e?.message || "").includes("UNIQUE")) {
        return fail("Nick ou email já cadastrados. Tente entrar ou escolha outro nick.", 409);
      }
      throw e;
    }

    const session = await createSession(db, context.request, id);
    const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
    return json({ user: publicUser(user) }, 201, { "Set-Cookie": session.header });
  } catch (e) {
    return errorResponse(e);
  }
}
