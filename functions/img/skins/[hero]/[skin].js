const CACHE_CONTROL = "public, max-age=31536000, s-maxage=31536000, immutable";
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function missing() {
  return new Response("Not Found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function onRequest({ request, env, params }) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
  }
  const hero = String(params.hero || "").toLowerCase();
  const skin = String(params.skin || "").toLowerCase();
  if (!SLUG.test(hero) || !/^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(skin) || !env.IMAGES) return missing();
  const object = await env.IMAGES.get(`skins/${hero}/${skin}`);
  if (!object) return missing();
  const headers = new Headers({
    "Content-Type": object.httpMetadata?.contentType || "image/webp",
    "Cache-Control": CACHE_CONTROL,
    "X-Content-Type-Options": "nosniff",
  });
  if (object.httpEtag) headers.set("ETag", object.httpEtag);
  if (object.size != null) headers.set("Content-Length", String(object.size));
  return new Response(request.method === "HEAD" ? null : object.body, { status: 200, headers });
}
