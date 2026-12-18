// GET /api/shop — catálogo de cosméticos ativos (+ posse, se logado).
import { json, errorResponse } from "../_lib/respond.js";
import { getSessionUser } from "../_lib/session.js";
import { requireDb } from "../_lib/db.js";
import { serializeShopItem } from "../_lib/profile.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { results } = await db.prepare(
      "SELECT * FROM shop_items WHERE active = 1 ORDER BY sort_order ASC, slot ASC, name ASC",
    ).all();

    const session = await getSessionUser(db, context.request);
    const owned = new Set();
    if (session) {
      const { results: mine } = await db.prepare(
        "SELECT item_id FROM user_items WHERE user_id = ?",
      ).bind(session.user.id).all();
      for (const r of mine || []) owned.add(r.item_id);
    }
    const equipped = session ? {
      frame: session.user.equipped_frame || null,
      banner: session.user.equipped_banner || null,
      title: session.user.equipped_title || null,
      badge: session.user.equipped_badge || null,
    } : { frame: null, banner: null, title: null, badge: null };

    return json({
      items: (results || []).map((row) => serializeShopItem(row, {
        owned: owned.has(row.id),
        equipped: equipped[row.slot] === row.id,
      })),
      balance: session ? Number(session.user.coins || 0) : null,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
