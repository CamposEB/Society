// GET  /api/me/items — inventário + equipados
// POST /api/me/items — equipar/desequipar por slot (só item possuído)
// Body POST: { slot: "frame|banner|title|badge", item_id: string|null }
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text } from "../../_lib/validate.js";
import { requireUser, requireNickDefined } from "../../_lib/session.js";
import { requireDb, getUserById } from "../../_lib/db.js";
import { serializeShopItem, COSMETIC_SLOTS } from "../../_lib/profile.js";

async function inventario(db, userId) {
  const { results } = await db.prepare(
    `SELECT s.*, ui.acquired_at AS acquired_at
       FROM user_items ui JOIN shop_items s ON s.id = ui.item_id
      WHERE ui.user_id = ? ORDER BY ui.acquired_at DESC`,
  ).bind(userId).all();
  const user = await getUserById(db, userId);
  const equipped = {
    frame: user?.equipped_frame || null,
    banner: user?.equipped_banner || null,
    title: user?.equipped_title || null,
    badge: user?.equipped_badge || null,
  };
  return {
    items: (results || []).map((row) => serializeShopItem(row, {
      owned: true,
      equipped: equipped[row.slot] === row.id,
    })),
    equipped,
    balance: Number(user?.coins || 0),
  };
}

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    return json(await inventario(db, user.id));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);
    const body = await parseJsonBody(context.request);

    const slot = text(body.slot, { field: "Slot", max: 20, required: true });
    if (!COSMETIC_SLOTS.includes(slot)) {
      throw new ApiError("Slot inválido. Use frame, banner, title ou badge.");
    }
    const column = `equipped_${slot}`;
    const itemId = body.item_id == null || body.item_id === ""
      ? null
      : text(body.item_id, { field: "Item", max: 100, required: true });

    if (itemId) {
      const item = await db.prepare("SELECT * FROM shop_items WHERE id = ?").bind(itemId).first();
      if (!item) throw new ApiError("Item não encontrado.", 404);
      if (item.slot !== slot) throw new ApiError("Este item não pertence ao slot " + slot + ".");
      const owned = await db.prepare(
        "SELECT item_id FROM user_items WHERE user_id = ? AND item_id = ?",
      ).bind(user.id, item.id).first();
      if (!owned) throw new ApiError("Você não possui este item. Compre na loja primeiro.");
      const updated = await db.prepare(
        `UPDATE users SET ${column} = ? WHERE id = ?
           AND EXISTS (SELECT 1 FROM user_items WHERE user_id = ? AND item_id = ?)`,
      ).bind(item.id, user.id, user.id, item.id).run();
      if (Number(updated?.meta?.changes ?? 0) === 0) {
        throw new ApiError("Você não possui este item. Compre na loja primeiro.");
      }
    } else {
      await db.prepare(`UPDATE users SET ${column} = NULL WHERE id = ?`).bind(user.id).run();
    }

    return json(await inventario(db, user.id));
  } catch (e) {
    return errorResponse(e);
  }
}
