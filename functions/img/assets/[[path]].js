const CACHE_CONTROL = "public, max-age=31536000, s-maxage=31536000, immutable";

function validKey(path) {
  if (!path || path.length > 180 || path.startsWith("/") || path.includes("\\")) return false;
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[^a-z0-9.-]/i.test(part))) return false;
  const key = parts.join("/");
  return /^dori\/(?:hero|skills|skins)\/[a-z0-9-]+\.webp$/.test(key)
    || /^emblems\/(?:common|tank|assassin|mage|fighter|support|marksman)\.webp$/.test(key)
    || /^spells\/[a-z0-9-]+\.webp$/.test(key)
    || /^shop\/(?:diamonds|weekly-pass|monthly-pass|skin|starlight)\.webp$/.test(key);
}

function notFound() {
  return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

export async function onRequest({ request, env, params }) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
  }
  const raw = Array.isArray(params.path) ? params.path.join("/") : String(params.path || "");
  let key;
  try { key = decodeURIComponent(raw); } catch { return notFound(); }
  if (!validKey(key) || !env.IMAGES) return notFound();
  const object = await env.IMAGES.get(`assets/${key}`);
  if (!object) return notFound();
  const headers = new Headers({ "Content-Type": object.httpMetadata?.contentType || "image/webp", "Cache-Control": CACHE_CONTROL, "X-Content-Type-Options": "nosniff" });
  if (object.httpEtag) headers.set("ETag", object.httpEtag);
  if (object.size != null) headers.set("Content-Length", String(object.size));
  return new Response(request.method === "HEAD" ? null : object.body, { status: 200, headers });
}
