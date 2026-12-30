// Detecção de live por plataforma, com cache curto em memória por isolate.
// Twitch exige TWITCH_CLIENT_ID/SECRET configurados; YouTube usa a sonda
// pública da página /live; Kick usa o endpoint público do canal.
// Sem sinal confiável, retorna null e vale o botão manual do perfil.

const cache = new Map();
const TTL_MS = 60000;

export function platformForStreamUrl(raw) {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (host.endsWith("twitch.tv")) return "twitch";
    if (host.endsWith("youtube.com") || host === "youtu.be") return "youtube";
    if (host.endsWith("kick.com")) return "kick";
    if (host.endsWith("tiktok.com")) return "tiktok";
  } catch { /* url inválida */ }
  return null;
}

export function liveDetectionConfigured(env = {}) {
  return {
    twitch: Boolean(String(env.TWITCH_CLIENT_ID || "").trim() && String(env.TWITCH_CLIENT_SECRET || "").trim()),
    youtube: true,
    kick: true,
  };
}

async function fetchTimeout(url, opts = {}) {
  try {
    const signal = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(3500) : undefined;
    return await fetch(url, { ...opts, signal });
  } catch {
    return null;
  }
}

let twitchTokenCache = null;
async function twitchToken(env) {
  const id = String(env.TWITCH_CLIENT_ID || "").trim();
  const secret = String(env.TWITCH_CLIENT_SECRET || "").trim();
  if (!id || !secret) return null;
  if (twitchTokenCache && twitchTokenCache.expiresAt > Date.now()) return twitchTokenCache.token;
  const res = await fetchTimeout("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials" }).toString(),
  });
  if (!res?.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data?.access_token) return null;
  twitchTokenCache = { token: data.access_token, expiresAt: Date.now() + Math.max(0, (Number(data.expires_in || 3600) - 120) * 1000) };
  return twitchTokenCache.token;
}

async function checkTwitch(env, channelUrl) {
  const id = String(env.TWITCH_CLIENT_ID || "").trim();
  const login = (() => { try { return new URL(channelUrl).pathname.split("/").filter(Boolean)[0]?.toLowerCase() || null; } catch { return null; } })();
  if (!id || !login) return null;
  const token = await twitchToken(env);
  if (!token) return null;
  const res = await fetchTimeout(`https://api.twitch.tv/helix/streams?user_login=${encodeURIComponent(login)}`, {
    headers: { Authorization: `Bearer ${token}`, "Client-Id": id },
  });
  if (!res?.ok) return null;
  const data = await res.json().catch(() => null);
  const stream = data?.data?.[0] || null;
  if (!stream) return { live: false };
  return {
    live: true,
    url: `https://twitch.tv/${login}`,
    title: typeof stream.title === "string" ? stream.title : null,
    viewers: Number.isFinite(stream.viewer_count) ? stream.viewer_count : null,
    thumbnail: typeof stream.thumbnail_url === "string" ? stream.thumbnail_url.replace("{width}x{height}", "640x360") : null,
  };
}

async function checkYouTube(channelUrl) {
  let livePage;
  try {
    const u = new URL(channelUrl);
    livePage = u.pathname.endsWith("/live") ? u.toString() : `${u.origin}${u.pathname.replace(/\/$/, "")}/live`;
  } catch { return null; }
  const res = await fetchTimeout(livePage, { headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "pt-BR" } });
  if (!res?.ok) return null;
  const html = await res.text().catch(() => null);
  if (!html) return null;
  return html.includes('"isLiveNow":true') ? { live: true, url: livePage } : { live: false };
}

async function checkKick(channelUrl) {
  const slug = (() => { try { return new URL(channelUrl).pathname.split("/").filter(Boolean)[0] || null; } catch { return null; } })();
  if (!slug) return null;
  const res = await fetchTimeout(`https://kick.com/api/v1/channels/${encodeURIComponent(slug)}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res?.ok) return null;
  const data = await res.json().catch(() => null);
  const stream = data?.livestream || null;
  if (!stream) return { live: false };
  return {
    live: true,
    url: channelUrl,
    title: typeof stream.name === "string" ? stream.name : null,
    viewers: Number.isFinite(stream.viewer_count) ? stream.viewer_count : null,
    thumbnail: null,
  };
}

// Retorna {live,url,title?,viewers?,thumbnail?}, {live:false} fora do ar ou null sem sinal.
export async function detectLive(env, row) {
  const url = row.channel_url || row.stream_url || "";
  const platform = platformForStreamUrl(url);
  if (!platform || platform === "tiktok") return null;
  const key = `${platform}:${url}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  let value = null;
  try {
    if (platform === "twitch") value = await checkTwitch(env, url);
    else if (platform === "youtube") value = await checkYouTube(url);
    else if (platform === "kick") value = await checkKick(url);
  } catch { value = null; }
  if (value) cache.set(key, { at: Date.now(), value });
  return value;
}
