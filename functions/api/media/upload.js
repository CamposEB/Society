// POST /api/media/upload — faz upload de imagem para o R2 (bucket privado).
// Requer sessão. Recebe multipart/form-data: campo 'file' + campo 'type' (avatar|banner).
// Retorna { url, key, content_type, size } servido por /api/media/<chave>.
import { json, fail, errorResponse, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { getSessionUser, requireUser } from "../../_lib/session.js";
import { requireDb } from "../../_lib/db.js";

const MAX_AVATAR_BYTES = 8 * 1024 * 1024;   // 8 MB
const MAX_BANNER_BYTES = 8 * 1024 * 1024;   // 8 MB
const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

function extFor(contentType) {
  switch (contentType) {
    case "image/jpeg": case "image/jpg": return ".jpg";
    case "image/png": return ".png";
    case "image/webp": return ".webp";
    case "image/gif": return ".gif";
    default: return ".bin";
  }
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);

    const images = context.env.IMAGES;
    if (!images) {
      return fail("Storage de imagens não configurado.", 503);
    }

    const formData = await context.request.formData();
    const file = formData.get("file");
    const type = String(formData.get("type") || "avatar");

    if (!(file instanceof File)) {
      return fail("Nenhum arquivo enviado.", 400);
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return fail("Tipo de arquivo não permitido. Use JPEG, PNG, WebP ou GIF.", 400);
    }

    const maxBytes = type === "banner" ? MAX_BANNER_BYTES : MAX_AVATAR_BYTES;
    if (file.size > maxBytes) {
      return fail(`Arquivo grande demais (máx. ${Math.round(maxBytes / 1024 / 1024)} MB).`, 400);
    }

    const key = `uploads/${user.id}/${type}/${crypto.randomUUID()}${extFor(file.type)}`;

    await images.put(key, file.stream(), {
      httpMetadata: { contentType: file.type },
    });

    return json({
      url: `/api/media/${encodeURIComponent(key)}`,
      key,
      content_type: file.type,
      size: file.size,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
