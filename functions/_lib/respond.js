// Respostas JSON padronizadas e leitura/validação básica de requisições.

export class ApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

export function fail(message, status = 400) {
  return json({ error: message }, status);
}

// Converte qualquer erro lançado por uma rota em resposta JSON.
// Erros inesperados viram 500 genérico e nunca vazam detalhes.
export function errorResponse(err) {
  if (err instanceof ApiError) return fail(err.message, err.status);
  console.error(`[api] erro inesperado: ${err && err.message ? err.message : "desconhecido"}`);
  return fail("Algo deu errado. Tente novamente em alguns instantes.", 500);
}

export async function parseJsonBody(request, maxBytes = 16384) {
  const contentType = String(request.headers.get("Content-Type") || "");
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new ApiError("Envie os dados como JSON.", 400);
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) {
    throw new ApiError("Dados grandes demais.", 413);
  }
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ApiError("Corpo da requisição inválido.", 400);
    }
    return parsed;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("Corpo da requisição inválido.", 400);
  }
}

// Proteção CSRF das rotas de escrita: cookie SameSite=Lax + checagem de
// Origin/Referer quando o navegador os envia (POSTs de navegador sempre
// trazem Origin). Requisições sem Origin/Referer (ex.: ferramentas de
// teste) passam — sem cookie de navegador, não há CSRF a explorar.
export function assertSameOrigin(request) {
  const method = String(request.method || "GET").toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return;
  const expectedHost = new URL(request.url).host;
  const origin = request.headers.get("Origin");
  if (origin) {
    let host = "";
    try { host = new URL(origin).host; } catch { host = ""; }
    if (host !== expectedHost) {
      throw new ApiError("Solicitação bloqueada. Recarregue a página e tente de novo.", 403);
    }
    return;
  }
  const referer = request.headers.get("Referer");
  if (referer) {
    let host = "";
    try { host = new URL(referer).host; } catch { host = ""; }
    if (host && host !== expectedHost) {
      throw new ApiError("Solicitação bloqueada. Recarregue a página e tente de novo.", 403);
    }
  }
}

export function clientIp(request) {
  const cf = request.headers.get("CF-Connecting-IP");
  if (cf) return cf.trim();
  const forwarded = request.headers.get("X-Forwarded-For") || "";
  const first = forwarded.split(",")[0].trim();
  return first || "desconhecido";
}
