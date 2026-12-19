// GET /api/media/<chave> — serve imagem privada do R2 com Content-Type e
// Cache-Control longo. Bucket não é público; esta rota é a única janela de leitura.
export async function onRequestGet(context) {
  const images = context.env.IMAGES;
  if (!images) {
    return new Response("Storage de imagens não configurado.", { status: 503 });
  }

  // A chave tem barras (uploads/<id>/<tipo>/<uuid>.ext) e chega %2F na URL;
  // o runtime mantém o encoding no parâmetro, então decodifica de volta.
  let key = context.params.key || "";
  try { key = decodeURIComponent(key); } catch { /* mantém a chave original */ }
  if (!key) {
    return new Response("Chave não informada.", { status: 400 });
  }

  const object = await images.get(key);
  if (!object) {
    return new Response("Imagem não encontrada.", { status: 404 });
  }

  const headers = {
    "Content-Type": object.httpMetadata?.contentType || "application/octet-stream",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  return new Response(object.body, { headers });
}
