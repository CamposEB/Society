// Pedidos da loja para a equipe entregar no jogo.
// GET  /api/mod/shop-orders — fila (dev/mod/adm visualizam e entregam).
// POST /api/mod/shop-orders { action: "deliver", order_id, note? }
// O comprador já pagou (débito + extrato na compra); aqui só muda o status.
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text, optionalText } from "../../_lib/validate.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, nowSec, uuid } from "../../_lib/db.js";

async function serializeOrder(db, row) {
  const deliverer = row.delivered_by
    ? await db.prepare("SELECT nick FROM users WHERE id = ?").bind(row.delivered_by).first()
    : null;
  return {
    id: row.id,
    item_id: row.item_id ?? null,
    item_name: row.item_name,
    price_coins: Number(row.price_coins || 0),
    status: row.status,
    user_id: row.user_id,
    buyer_nick: row.buyer_nick,
    buyer_display_name: row.buyer_display_name,
    delivery_note: row.delivery_note ?? null,
    delivered_by_nick: deliverer?.nick ?? null,
    delivered_at: row.delivered_at ? Number(row.delivered_at) : null,
    created_at: Number(row.created_at),
  };
}

const ORDER_SELECT = `
  SELECT o.*, u.nick AS buyer_nick, u.display_name AS buyer_display_name
    FROM shop_orders o JOIN users u ON u.id = o.user_id`;

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para ver os pedidos.", 403);
    const { results } = await db.prepare(
      `${ORDER_SELECT}
        ORDER BY CASE o.status WHEN 'pending' THEN 0 ELSE 1 END, o.created_at DESC
        LIMIT 200`,
    ).all();
    const orders = [];
    for (const row of results || []) orders.push(await serializeOrder(db, row));
    return json({ orders });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para entregar pedidos.", 403);
    const body = await parseJsonBody(context.request);
    const action = text(body.action, { field: "Ação", max: 20, required: true });
    if (action !== "deliver") throw new ApiError("Ação inválida. Use deliver.");
    const orderId = text(body.order_id, { field: "Pedido", max: 100, required: true });
    const note = optionalText(body.note, { field: "Nota da entrega", max: 300 });

    const order = await db.prepare("SELECT * FROM shop_orders WHERE id = ?").bind(orderId).first();
    if (!order) throw new ApiError("Pedido não encontrado.", 404);
    if (order.status !== "pending") throw new ApiError("Este pedido já foi entregue.", 409);

    const now = nowSec();
    await db.prepare(
      "UPDATE shop_orders SET status = 'delivered', delivery_note = ?, delivered_by = ?, delivered_at = ? WHERE id = ? AND status = 'pending'",
    ).bind(note, user.id, now, order.id).run();
    await db.prepare(
      `INSERT INTO moderation_actions (id, actor_id, action, target_type, target_id, note, created_at)
       VALUES (?, ?, 'shop_order_deliver', 'shop_order', ?, ?, ?)`,
    ).bind(uuid(), user.id, order.id, note, now).run();

    const fresh = await db.prepare(
      `${ORDER_SELECT} WHERE o.id = ?`,
    ).bind(order.id).first();
    return json({ order: await serializeOrder(db, fresh) });
  } catch (e) {
    return errorResponse(e);
  }
}
