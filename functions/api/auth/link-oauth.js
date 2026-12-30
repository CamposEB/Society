// POST /api/auth/link-oauth — vincula Google/Discord a uma conta com senha
// existente, depois que o usuário confirma a senha dessa conta.
// Body: { identifier, password }  (o vínculo pendente está no cookie society_link)
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, clientIp } from "../../_lib/respond.js";
import { text } from "../../_lib/validate.js";
import { verifyPassword } from "../../_lib/password.js";
import { createSession, publicUser } from "../../_lib/session.js";
import { verifyLinkPayload, linkCookieClear } from "../../_lib/oauth.js";
import { rateLimitHit, resetRateLimit, hashedKey } from "../../_lib/ratelimit.js";
import { requireDb, getUserByIdentifier, nowSec } from "../../_lib/db.js";

const GENERIC = "Usuário ou senha incorretos.";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const body = await parseJsonBody(context.request);
    const identifier = text(body.identifier, { field: "Usuário ou email", max: 254, required: true });
    const password = typeof body.password === "string" ? body.password : "";

    const pending = await verifyLinkPayload(context.request, context.env);
    if (!pending) return fail("Vínculo expirado. Entre com Google/Discord de novo para tentar outra vez.", 400);

    const ip = clientIp(context.request);
    const idKey = await hashedKey("link-id", `${ip}|${identifier.toLowerCase()}`);
    const hit = await rateLimitHit(db, idKey, { limit: 5, windowSec: 900, blockSec: 900 });
    if (!hit.ok) return fail("Muitas tentativas. Aguarde alguns minutos e tente de novo.", 429);

    const user = await getUserByIdentifier(db, identifier);
    const ok = user?.password_hash ? await verifyPassword(password, user.password_hash) : false;
    if (!user || !ok || user.status === "banned" || !user.email ||
        user.email.toLowerCase() !== String(pending.email || "").toLowerCase()) {
      return fail(GENERIC, 401);
    }

    const identity = await db.prepare(
      "SELECT * FROM auth_identities WHERE provider = ? AND provider_uid = ?",
    ).bind(pending.provider, pending.provider_uid).first();
    if (identity && identity.user_id !== user.id) {
      return fail("Esta conta social já está vinculada a outra conta.", 409);
    }

    await resetRateLimit(db, idKey);
    if (!identity) {
      const now = nowSec();
      await db.prepare(
        "INSERT INTO auth_identities (provider, provider_uid, user_id, email, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(pending.provider, pending.provider_uid, user.id, pending.email, now).run();
      if (!user.avatar_url && !user.avatar_r2_key && pending.avatar_url) {
        // Recheck in SQL too: a profile upload racing with OAuth linking must win.
        const copied = await db.prepare(
          "UPDATE users SET avatar_url = ? WHERE id = ? AND avatar_url IS NULL AND avatar_r2_key IS NULL",
        ).bind(pending.avatar_url, user.id).run();
        if (Number(copied.meta?.changes || 0) > 0) user.avatar_url = pending.avatar_url;
      }
    }

    const session = await createSession(db, context.request, user.id);
    const res = json({ user: publicUser(user) });
    res.headers.append("Set-Cookie", session.header);
    res.headers.append("Set-Cookie", linkCookieClear(context.request));
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
