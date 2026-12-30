// OAuth 2.0 (Google e Discord) com Authorization Code + PKCE.
// Estado e PKCE verifier vão num cookie HttpOnly assinado (HMAC) de 10 min.
// Segredos só de variáveis de ambiente. Sem credenciais, os endpoints
// redirecionam para /entrar.html?erro=oauth-nao-configurado.
import { ApiError } from "./respond.js";
import { nowSec, getUserById, getUserByEmail, uuid } from "./db.js";
import {
  createSession, parseCookies, signPayload, verifyPayload,
  signedCookieHeader, clearSignedCookieHeader,
} from "./session.js";
import { randomToken, base64UrlEncode } from "./password.js";

export const OAUTH_COOKIE = "society_oauth";
export const LINK_COOKIE = "society_link";

const PROVIDERS = {
  google: {
    label: "Google",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    userinfoUrl: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid email profile",
    idEnv: "GOOGLE_CLIENT_ID",
    secretEnv: "GOOGLE_CLIENT_SECRET",
  },
  discord: {
    label: "Discord",
    authorizeUrl: "https://discord.com/oauth2/authorize",
    tokenUrl: "https://discord.com/api/oauth2/token",
    userinfoUrl: "https://discord.com/api/users/@me",
    scope: "identify email",
    idEnv: "DISCORD_CLIENT_ID",
    secretEnv: "DISCORD_CLIENT_SECRET",
  },
};

const ALLOWED_ORIGINS = new Set([
  "https://society-128.pages.dev",
  "https://preview-rodada2.society-128.pages.dev",
  "https://relancamento-cloudflare.society-128.pages.dev",
  "http://localhost:8788",
  "http://127.0.0.1:8788",
]);

export function providerConfig(provider, env) {
  const cfg = PROVIDERS[provider];
  if (!cfg) return null;
  return {
    ...cfg,
    clientId: String(env?.[cfg.idEnv] || "").trim(),
    clientSecret: String(env?.[cfg.secretEnv] || "").trim(),
  };
}

export function isConfigured(provider, env) {
  const cfg = providerConfig(provider, env);
  return Boolean(cfg && cfg.clientId && cfg.clientSecret);
}

function signingSecret(provider, env) {
  const cfg = providerConfig(provider, env);
  return String(env?.SESSION_SECRET || cfg.clientSecret || "").trim();
}

function normalizeOrigin(value) {
  if (!value) return "";
  try {
    const url = new URL(String(value));
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password) return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function resolveAppOrigin(request, env) {
  const requestOrigin = normalizeOrigin(new URL(request.url).origin);
  if (ALLOWED_ORIGINS.has(requestOrigin)) return requestOrigin;
  const configured = normalizeOrigin(String(env?.APP_ORIGIN || "").trim());
  if (configured && ALLOWED_ORIGINS.has(configured)) return configured;
  return "https://society-128.pages.dev";
}

export function redirectUriFor(request, env, provider, origin = resolveAppOrigin(request, env)) {
  return `${origin}/api/auth/${provider}/callback`;
}

async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

function redirect(location, headers = {}) {
  const h = new Headers(headers);
  h.set("Location", location);
  return new Response(null, { status: 302, headers: h });
}

function entrarComErro(codigo) {
  return redirect(`/entrar.html?erro=${encodeURIComponent(codigo)}`);
}

export async function handleOAuthStart(context, provider) {
  const { request, env } = context;
  const cfg = providerConfig(provider, env);
  if (!cfg || !cfg.clientId || !cfg.clientSecret || !signingSecret(provider, env)) {
    return entrarComErro("oauth-nao-configurado");
  }
  const origin = resolveAppOrigin(request, env);
  const state = randomToken(32);
  const verifier = randomToken(48);
  const payload = {
    purpose: "oauth",
    provider,
    state,
    verifier,
    origin,
    exp: nowSec() + 600,
  };
  const signed = await signPayload(payload, signingSecret(provider, env));
  const challenge = await pkceChallenge(verifier);
  const params = new URLSearchParams({
    response_type: "code",
    client_id: cfg.clientId,
    redirect_uri: redirectUriFor(request, env, provider, origin),
    scope: cfg.scope,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  if (provider === "google") {
    params.set("prompt", "select_account");
    params.set("access_type", "online");
  } else {
    params.set("prompt", "consent");
  }

  const headers = new Headers();
  headers.append("Set-Cookie", signedCookieHeader(request, OAUTH_COOKIE, signed, 600));
  headers.set("Location", `${cfg.authorizeUrl}?${params.toString()}`);
  return new Response(null, { status: 302, headers });
}

async function exchangeCode(provider, env, code, verifier, redirectUri) {
  const cfg = providerConfig(provider, env);
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code_verifier: verifier,
  });
  const res = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const oauthError = String(data?.error || '');
    if (oauthError === 'invalid_client') throw new ApiError('oauth-invalid-client', 502);
    if (oauthError === 'invalid_grant') throw new ApiError('oauth-invalid-grant', 502);
    if (oauthError === 'redirect_uri_mismatch') throw new ApiError('oauth-redirect-mismatch', 502);
    throw new ApiError('oauth-falhou', 502);
  }
  return data.access_token;
}

export async function fetchProfile(provider, accessToken) {
  const cfg = providerConfig(provider, {});
  const res = await fetch(cfg.userinfoUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data) {
    throw new ApiError("Não foi possível concluir o login social.", 502);
  }

  if (provider === "google") {
    const email = data.email && data.email_verified === true
      ? String(data.email).toLowerCase()
      : null;
    return {
      providerUid: String(data.sub || ""),
      email,
      displayName: String(data.name || (email ? email.split("@")[0] : "Jogador(a)")).slice(0, 40),
      avatarUrl: data.picture && String(data.picture).startsWith("https://") ? String(data.picture) : null,
    };
  }
  const avatar = data.avatar
    ? `https://cdn.discordapp.com/avatars/${data.id}/${data.avatar}.${String(data.avatar).startsWith("a_") ? "gif" : "png"}?size=128`
    : null;
  const verified = data.verified === true || data.verified === "true" || data.verified === 1;
  const email = data.email ? String(data.email).toLowerCase() : null;
  return {
    providerUid: String(data.id || ""),
    email: verified ? email : null,
    email_unverified: Boolean(email) && !verified,
    displayName: String(data.global_name || data.username || "Jogador(a)").slice(0, 40),
    avatarUrl: avatar,
  };
}

async function finishLogin(context, user, extraCookies = []) {
  const session = await createSession(context.env.DB, context.request, user.id);
  const headers = new Headers();
  headers.append("Set-Cookie", session.header);
  for (const cookie of extraCookies) headers.append("Set-Cookie", cookie);
  const target = Number(user.needs_nick) === 1 ? "/?primeiro=1" : "/";
  headers.set("Location", target);
  return new Response(null, { status: 302, headers });
}

export async function handleOAuthCallback(context, provider) {
  const { request, env } = context;
  const db = env.DB;
  const clearOauth = clearSignedCookieHeader(request, OAUTH_COOKIE);
  if (!db || !isConfigured(provider, env)) {
    const res = entrarComErro("oauth-nao-configurado");
    res.headers.append("Set-Cookie", clearOauth);
    return res;
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    const res = entrarComErro(oauthError === "access_denied" ? "oauth-cancelado" : "oauth-falhou");
    res.headers.append("Set-Cookie", clearOauth);
    return res;
  }

  const signedCookie = parseCookies(request).get(OAUTH_COOKIE);
  const payload = signedCookie
    ? await verifyPayload(signedCookie, signingSecret(provider, env))
    : null;
  if (!code || !state || !payload || payload.purpose !== "oauth" ||
      payload.provider !== provider || payload.state !== state) {
    const res = entrarComErro("oauth-invalido");
    res.headers.append("Set-Cookie", clearOauth);
    return res;
  }
  const origin = normalizeOrigin(payload.origin);
  if (!origin || !ALLOWED_ORIGINS.has(origin)) {
    const res = entrarComErro("oauth-invalido");
    res.headers.append("Set-Cookie", clearOauth);
    return res;
  }

  let profile;
  try {
    const accessToken = await exchangeCode(
      provider, env, code, payload.verifier, redirectUriFor(request, env, provider, origin),
    );
    profile = await fetchProfile(provider, accessToken);
  } catch (e) {
    const code = e instanceof ApiError ? e.message : "oauth-falhou";
    const mapped = ["oauth-invalid-client","oauth-invalid-grant","oauth-redirect-mismatch","oauth-falhou"].includes(code) ? code : "oauth-falhou";
    const res = entrarComErro(mapped);
    res.headers.append("Set-Cookie", clearOauth);
    return res;
  }
  if (!profile.providerUid) {
    const res = entrarComErro("oauth-falhou");
    res.headers.append("Set-Cookie", clearOauth);
    return res;
  }

  // A partir daqui é tudo banco/sessão: qualquer falha inesperada (D1,
  // constraint) vira redirect amigável em vez de 500 cru do Pages.
  try {
  const identity = await db.prepare(
    "SELECT * FROM auth_identities WHERE provider = ? AND provider_uid = ?",
  ).bind(provider, profile.providerUid).first();

  if (identity) {
    const user = await getUserById(db, identity.user_id);
    if (!user || user.status === "banned") {
      const res = entrarComErro("conta-suspensa");
      res.headers.append("Set-Cookie", clearOauth);
      return res;
    }
    return finishLogin(context, user, [clearOauth]);
  }

  // Sem identidade vinculada: se o email já tem conta, NÃO vincula sozinho.
  if (profile.email) {
    const existing = await getUserByEmail(db, profile.email);
    if (existing) {
      if (existing.status === "banned") {
        const res = entrarComErro("conta-suspensa");
        res.headers.append("Set-Cookie", clearOauth);
        return res;
      }
      if (existing.password_hash) {
        // Pede a senha da conta existente para vincular (POST /api/auth/link-oauth).
        const linkPayload = {
          purpose: "link-oauth",
          provider,
          provider_uid: profile.providerUid,
          email: profile.email,
          display_name: profile.displayName,
          avatar_url: profile.avatarUrl,
          exp: nowSec() + 600,
        };
        const signed = await signPayload(linkPayload, signingSecret(provider, env));
        const headers = new Headers();
        headers.append("Set-Cookie", clearOauth);
        headers.append("Set-Cookie", signedCookieHeader(request, LINK_COOKIE, signed, 600));
        headers.set("Location", `${origin}/entrar.html?vincular=1`);
        return new Response(null, { status: 302, headers });
      }
      // Conta só de outro provedor social: bloqueia com mensagem clara.
      const res = entrarComErro("conta-existente");
      res.headers.append("Set-Cookie", clearOauth);
      return res;
    }
  }

  const now = nowSec();
  const userId = uuid();
  const provisionalNick = `u_${userId.replaceAll("-", "").slice(0, 10)}`;
  await db.batch([
    db.prepare(
      `INSERT INTO users (id, nick, display_name, email, password_hash, avatar_url, role,
                          rank, lane, main_hero, game_id, bio, coins, status, needs_nick, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, 'user', NULL, NULL, NULL, NULL, NULL, 0, 'active', 1, ?)`,
    ).bind(userId, provisionalNick, profile.displayName, profile.email, profile.avatarUrl, now),
    db.prepare(
      "INSERT INTO auth_identities (provider, provider_uid, user_id, email, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(provider, profile.providerUid, userId, profile.email, now),
  ]);
  const user = await getUserById(db, userId);
  return finishLogin(context, user, [clearOauth]);
  } catch (e) {
    const res = entrarComErro("oauth-falhou");
    res.headers.append("Set-Cookie", clearOauth);
    return res;
  }
}

// VERIFICA o cookie de vínculo tentando os segredos possíveis (o provedor
// está dentro do payload assinado, então testamos cada candidato).
export async function verifyLinkPayload(request, env) {
  const raw = parseCookies(request).get(LINK_COOKIE);
  if (!raw) return null;
  const candidates = [
    env?.SESSION_SECRET,
    env?.GOOGLE_CLIENT_SECRET,
    env?.DISCORD_CLIENT_SECRET,
  ].filter(Boolean);
  for (const secret of candidates) {
    const payload = await verifyPayload(raw, String(secret));
    if (payload && payload.purpose === "link-oauth") return payload;
  }
  return null;
}

export function linkCookieClear(request) {
  return clearSignedCookieHeader(request, LINK_COOKIE);
}
