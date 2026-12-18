// GET /api/me/shop-orders — meus pedidos (pending|delivered) p/ acompanhar a entrega.
import { json, errorResponse } from "../../_lib/respond.js";
import { requireUser } from "../../_lib/session.js";
import { requireDb } from "../../_lib/db.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const { results } = await db.prepare(
      `SELECT id, item_id, item_name, price_coins, status, delivery_note, delivered_at, created_at
         FROM shop_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
    ).bind(user.id).all();
    return json({
      orders: (results || []).map((r) => ({
        id: r.id,
        item_id: r.item_id ?? null,
        item_name: r.item_name,
        price_coins: Number(r.price_coins || 0),
        status: r.status,
        delivery_note: r.delivery_note ?? null,
        delivered_at: r.delivered_at ? Number(r.delivered_at) : null,
        created_at: Number(r.created_at),
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
