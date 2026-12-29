const CDN_HOSTS = new Set([
  "akmweb.youngjoygame.com",
  "esportpedia.b-cdn.net",
  "static.wikia.nocookie.net",
  "cdn.mobilelegends.com",
]);

const PREFIX = "/img/cdn/";
const CACHE_CONTROL = "public, max-age=2592000, s-maxage=2592000, immutable";

function errorResponse(status, message, extraHeaders = {}) {
  return new Response(message, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function parseImagePath(pathname) {
  if (!pathname.startsWith(PREFIX)) return null;

  const parts = pathname.slice(PREFIX.length).split("/");
  if (parts.length < 2 || parts.some((part) => !part)) return null;

  const host = decodeSegment(parts.shift());
  const pathParts = parts.map(decodeSegment);
  if (!host || !CDN_HOSTS.has(host.toLowerCase()) || pathParts.some((part) => part == null)) {
    return null;
  }

  for (const part of pathParts) {
    if (
      !part ||
      part === "." ||
      part === ".." ||
      /[\\/\u0000-\u001f\u007f]/.test(part) ||
      /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(part) ||
      /[?#]/.test(part)
    ) {
      return null;
    }
  }

  return {
    host: host.toLowerCase(),
    path: pathParts.map((part) => encodeURIComponent(part)).join("/"),
  };
}

export async function onRequest({ request }) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return errorResponse(405, "Method Not Allowed", { Allow: "GET, HEAD" });
  }

  const parsed = parseImagePath(new URL(request.url).pathname);
  if (!parsed) return errorResponse(404, "Not Found");

  try {
    const upstream = await fetch(`https://${parsed.host}/${parsed.path}`, {
      method: request.method,
      redirect: "manual",
      headers: { Accept: request.headers.get("Accept") || "image/avif,image/webp,image/*,*/*;q=0.8" },
    });

    if (!upstream.ok) return errorResponse(404, "Not Found");

    const headers = new Headers({
      "Cache-Control": CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
    });
    const contentType = upstream.headers.get("Content-Type");
    if (contentType) headers.set("Content-Type", contentType);

    return new Response(request.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch {
    return errorResponse(404, "Not Found");
  }
}
