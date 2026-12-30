// POST /api/me/profile — cria o nick no 1º acesso / edita o perfil.
// Suporta chaves R2 (avatar_r2_key, banner_r2_key), ponto focal e zoom.
// Apaga a foto antiga do R2 ao trocar.
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { validateNick, validateProfileFields } from "../../_lib/validate.js";
import { requireUser, publicUser } from "../../_lib/session.js";
import { requireDb, getUserByNick } from "../../_lib/db.js";

const FOCAL_RE = /^(0(\.\d+)?|1(\.0+)?)$/;          // 0..1
const ZOOM_RE = /^(0(\.\d+)?|1(\.0+)?|[2-9](\.\d+)?|1[0-9](\.\d+)?)$/; // 0..10

function parseFocal(value, field) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1) throw new ApiError(`${field} inválido (0 a 1).`);
  return n;
}

function parseZoom(value, field) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0.1 || n > 10) throw new ApiError(`${field} inválido (0.1 a 10).`);
  return n;
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const images = context.env.IMAGES;
    const { user } = await requireUser(db, context.request);
    const body = await parseJsonBody(context.request);

    const sets = [];
    const values = [];

    if ("nick" in body) {
      const nick = validateNick(body.nick);
      const conflict = await getUserByNick(db, nick);
      if (conflict && conflict.id !== user.id) {
        return fail("Este nick já está em uso. Escolha outro.", 409);
      }
      sets.push("nick = ?");
      values.push(nick);
      sets.push("needs_nick = 0");
    }

    const profileFields = validateProfileFields(body);
    if (profileFields.profile_title && profileFields.profile_title !== user.profile_title) {
      const unlocked = await db.prepare("SELECT 1 FROM coin_ledger WHERE user_id=? AND reason='title' AND amount=-500")
        .bind(user.id).first();
      if (!unlocked) throw new ApiError("Desbloqueie o título personalizado no extrato do perfil por 500 moedas.",403);
    }
    for (const [key, value] of Object.entries(profileFields)) {
      sets.push(`${key} = ?`);
      values.push(value);
    }

    // Novos campos R2 e enquadramento (ponto focal + zoom).
    const r2Fields = {};
    if ("avatar_r2_key" in body) r2Fields.avatar_r2_key = body.avatar_r2_key == null ? null : String(body.avatar_r2_key);
    if ("banner_r2_key" in body) r2Fields.banner_r2_key = body.banner_r2_key == null ? null : String(body.banner_r2_key);

    const focalFields = {};
    if ("avatar_focal_x" in body) focalFields.avatar_focal_x = parseFocal(body.avatar_focal_x, "Focal X do avatar");
    if ("avatar_focal_y" in body) focalFields.avatar_focal_y = parseFocal(body.avatar_focal_y, "Focal Y do avatar");
    if ("avatar_zoom" in body) focalFields.avatar_zoom = parseZoom(body.avatar_zoom, "Zoom do avatar");
    if ("banner_focal_x" in body) focalFields.banner_focal_x = parseFocal(body.banner_focal_x, "Focal X do banner");
    if ("banner_focal_y" in body) focalFields.banner_focal_y = parseFocal(body.banner_focal_y, "Focal Y do banner");
    if ("banner_zoom" in body) focalFields.banner_zoom = parseZoom(body.banner_zoom, "Zoom do banner");

    for (const [key, value] of Object.entries({ ...r2Fields, ...focalFields })) {
      sets.push(`${key} = ?`);
      values.push(value);
    }

    if (!sets.length) throw new ApiError("Envie ao menos um campo para atualizar.");

    // Busca os valores atuais para apagar arquivos antigos no R2 ao trocar.
    const current = await db.prepare("SELECT avatar_r2_key, banner_r2_key FROM users WHERE id = ?").bind(user.id).first();

    let oldAvatarKey = null;
    let oldBannerKey = null;
    if (current) {
      oldAvatarKey = current.avatar_r2_key || null;
      oldBannerKey = current.banner_r2_key || null;
    }

    try {
      await db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`)
        .bind(...values, user.id)
        .run();
    } catch (e) {
      if (String(e?.message || "").includes("UNIQUE")) {
        return fail("Este nick já está em uso. Escolha outro.", 409);
      }
      throw e;
    }

    // Apaga arquivos antigos do R2 quando a chave mudou (não apaga se não houve upload novo).
    const newAvatarKey = "avatar_r2_key" in body ? r2Fields.avatar_r2_key : (current ? current.avatar_r2_key : null);
    const newBannerKey = "banner_r2_key" in body ? r2Fields.banner_r2_key : (current ? current.banner_r2_key : null);

    if (images && oldAvatarKey && newAvatarKey !== oldAvatarKey) {
      try { await images.delete(oldAvatarKey); } catch { /* ignora falha de exclusão */ }
    }
    if (images && oldBannerKey && newBannerKey !== oldBannerKey) {
      try { await images.delete(oldBannerKey); } catch { /* ignora falha de exclusão */ }
    }

    const updated = await db.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first();
    return json({ user: publicUser(updated) });
  } catch (e) {
    return errorResponse(e);
  }
}
