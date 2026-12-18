// POST /api/shop/buy — comprar cosmético: valida saldo e posse no servidor.
// Body: { item_id } (aceita slug em { slug } como atalho)
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text } from "../../_lib/validate.js";
import { requireUser, requireNickDefined } from "../../_lib/session.js";
import { rateLimitHit } from "../../_lib/ratelimit.js";
import { requireDb, getUserById, nowSec } from "../../_lib/db.js";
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

    const ownedRow = await db.prepare(
      "SELECT item_id FROM user_items WHERE user_id = ? AND item_id = ?",
    ).bind(user.id, item.id).first();
    if (ownedRow) return fail("Você já possui este item.", 409);

    const price = Number(item.price_coins || 0);
    const now = nowSec();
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

    const fresh = await getUserById(db, user.id);
    return json({
      item: serializeShopItem(item, { owned: true }),
      balance: Number(fresh?.coins ?? balance),
    }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
