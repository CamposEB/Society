// POST /api/shop/buy — comprar item da loja (débito no servidor + extrato).
// Body: { item_id } (aceita slug em { slug } como atalho)
//  - cosmetic: posse única no inventário (repetir = 409), equipável no perfil.
//  - game: item do jogo entregue pela equipe — cada compra gera um pedido
//    pendente em shop_orders (visível na moderação até marcar entregue),
//    pode repetir a compra e baixa 1 do estoque (se houver estoque).
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text } from "../../_lib/validate.js";
import { requireUser, requireNickDefined } from "../../_lib/session.js";
import { rateLimitHit } from "../../_lib/ratelimit.js";
import { requireDb, getUserById, nowSec, uuid } from "../../_lib/db.js";
import { debitCoins } from "../../_lib/coins.js";
import { serializeShopItem } from "../../_lib/profile.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);

    const rl = await rateLimitHit(db, `shop-buy:${user.id}`, { limit: 20, windowSec: 3600 });
    if (!rl.ok) return fail("Muitas compras neste período. Aguarde um pouco.", 429);

    const body = await parseJsonBody(context.request);
    const ref = text(body.item_id ?? body.slug, { field: "Item", max: 100, required: true });
    const item = (await db.prepare("SELECT * FROM shop_items WHERE id = ?").bind(ref).first())
      || (await db.prepare("SELECT * FROM shop_items WHERE slug = ?").bind(ref).first());
    if (!item || Number(item.active) !== 1) throw new ApiError("Item não encontrado na loja.", 404);

    const isGame = item.item_type === "game";
    const price = Number(item.price_coins || 0);
    const now = nowSec();

    if (item.stock != null && Number(item.stock) <= 0) {
      return fail("Item esgotado no momento.", 400);
    }

    if (!isGame) {
      const ownedRow = await db.prepare(
        "SELECT item_id FROM user_items WHERE user_id = ? AND item_id = ?",
      ).bind(user.id, item.id).first();
      if (ownedRow) return fail("Você já possui este item.", 409);

      // Entrega primeiro; se o débito falhar, estorna a entrega na mesma requisição.
      const inserted = await db.prepare(
        "INSERT OR IGNORE INTO user_items (user_id, item_id, acquired_at) VALUES (?, ?, ?)",
      ).bind(user.id, item.id, now).run();
      if (Number(inserted?.meta?.changes ?? inserted?.changes ?? 0) === 0) {
        return fail("Você já possui este item.", 409);
      }

      let balance = Number(user.coins || 0);
      if (price > 0) {
        const debit = await debitCoins(db, user.id, price, {
          reason: "shop_buy",
          sourceType: "shop_item",
          sourceId: item.id,
          idempotencyKey: `shop_buy:${user.id}:${item.id}`,
        });
        if (!debit.applied) {
          await db.prepare("DELETE FROM user_items WHERE user_id = ? AND item_id = ?")
            .bind(user.id, item.id).run();
          if (debit.reason === "insufficient") {
            return fail("Saldo insuficiente. Você tem " + debit.balance + " moedas e o item custa " + price + ".", 400);
          }
          return fail("Não foi possível concluir a compra.", 400);
        }
        balance = debit.balance;
      }
      if (item.stock != null) {
        await db.prepare(
          "UPDATE shop_items SET stock = stock - 1 WHERE id = ? AND stock > 0",
        ).bind(item.id).run();
      }

      const fresh = await getUserById(db, user.id);
      return json({
        item: serializeShopItem(item, { owned: true }),
        balance: Number(fresh?.coins ?? balance),
        order: null,
      }, 201);
    }

    // Item do jogo: debita (extrato shop_buy), baixa estoque e cria o pedido.
    const orderId = uuid();
    let balance = Number(user.coins || 0);
    if (price > 0) {
      const debit = await debitCoins(db, user.id, price, {
        reason: "shop_buy",
        sourceType: "shop_item",
        sourceId: orderId,
        idempotencyKey: `shop_buy:${user.id}:${orderId}`,
      });
      if (!debit.applied) {
        if (debit.reason === "insufficient") {
          return fail("Saldo insuficiente. Você tem " + debit.balance + " moedas e o item custa " + price + ".", 400);
        }
        return fail("Não foi possível concluir a compra.", 400);
      }
      balance = debit.balance;
    }
    const stmts = [
      db.prepare(
        `INSERT INTO shop_orders (id, user_id, item_id, item_name, price_coins, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      ).bind(orderId, user.id, item.id, item.name, price, now),
    ];
    if (item.stock != null) {
      stmts.push(db.prepare(
        "UPDATE shop_items SET stock = stock - 1 WHERE id = ? AND stock > 0",
      ).bind(item.id));
    }
    await db.batch(stmts);

    const fresh = await getUserById(db, user.id);
    const freshItem = await db.prepare("SELECT * FROM shop_items WHERE id = ?").bind(item.id).first();
    return json({
      item: serializeShopItem(freshItem || item, { owned: false }),
      balance: Number(fresh?.coins ?? balance),
      order: {
        id: orderId,
        item_name: item.name,
        price_coins: price,
        status: "pending",
        created_at: now,
      },
      order_id: orderId,
    }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
