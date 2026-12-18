// POST/PATCH /api/mod/shop-items — cadastro de cosméticos (mod/admin).
// POST: { slug, name, description?, slot, price_coins, css_class?, sort_order? }
// PATCH: { item_id, ...campos }
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text, optionalText } from "../../_lib/validate.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, nowSec, uuid } from "../../_lib/db.js";
import { serializeShopItem, COSMETIC_SLOTS } from "../../_lib/profile.js";

function validaSlug(v) {
  const slug = text(v, { field: "Identificador", max: 60, required: true });
  if (!/^[a-z0-9][a-z0-9\-]{1,58}[a-z0-9]$|^[a-z0-9]{2,60}$/.test(slug)) {
    throw new ApiError("O slug deve usar só minúsculas, números e hífens.");
  }
  return slug;
}

function validaSlot(v) {
  const slot = text(v, { field: "Slot", max: 20, required: true });
  if (!COSMETIC_SLOTS.includes(slot)) throw new ApiError("Slot inválido. Use frame, banner, title ou badge.");
  return slot;
}

function validaPreco(v) {
  const preco = Number(v);
  if (!Number.isInteger(preco) || preco < 0 || preco > 1000000) throw new ApiError("Preço em moedas inválido.");
  return preco;
}

function validaCss(v) {
  const css = optionalText(v, { field: "Classe CSS", max: 60 });
  if (css && !/^[a-zA-Z0-9\-_ ]+$/.test(css)) throw new ApiError("Classe CSS inválida.");
  return css;
}

async function logMod(db, actorId, action, itemId, note) {
  await db.prepare(
    `INSERT INTO moderation_actions (id, actor_id, action, target_type, target_id, note, created_at)
     VALUES (?, ?, ?, 'shop_item', ?, ?, ?)`,
  ).bind(uuid(), actorId, action, itemId, note || null, nowSec()).run();
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para cadastrar itens.", 403);
    const body = await parseJsonBody(context.request);

    const slug = validaSlug(body.slug);
    const name = text(body.name, { field: "Nome", max: 80, required: true });
    const slot = validaSlot(body.slot);
    const price = validaPreco(body.price_coins);
    const css = validaCss(body.css_class);
    const sortOrder = Number.isInteger(Number(body.sort_order)) ? Number(body.sort_order) : 0;

    const existing = await db.prepare("SELECT id FROM shop_items WHERE slug = ?").bind(slug).first();
    if (existing) throw new ApiError("Já existe um item com este slug.", 409);

    const id = uuid();
    await db.prepare(
      `INSERT INTO shop_items (id, slug, name, description, slot, price_coins, css_class, active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).bind(
      id, slug, name,
      optionalText(body.description, { field: "Descrição", max: 300 }),
      slot, price, css, sortOrder, nowSec(),
    ).run();
    await logMod(db, user.id, "shop_item_create", id, null);
    const row = await db.prepare("SELECT * FROM shop_items WHERE id = ?").bind(id).first();
    return json({ item: serializeShopItem(row) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPatch(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para editar itens.", 403);
    const body = await parseJsonBody(context.request);
    const itemId = text(body.item_id, { field: "Item", max: 100, required: true });
    const item = await db.prepare("SELECT * FROM shop_items WHERE id = ?").bind(itemId).first();
    if (!item) throw new ApiError("Item não encontrado.", 404);

    const sets = [];
    const values = [];
    if ("name" in body) { sets.push("name = ?"); values.push(text(body.name, { field: "Nome", max: 80, required: true })); }
    if ("description" in body) { sets.push("description = ?"); values.push(optionalText(body.description, { field: "Descrição", max: 300 })); }
    if ("slot" in body) { sets.push("slot = ?"); values.push(validaSlot(body.slot)); }
    if ("price_coins" in body) { sets.push("price_coins = ?"); values.push(validaPreco(body.price_coins)); }
    if ("css_class" in body) { sets.push("css_class = ?"); values.push(validaCss(body.css_class)); }
    if ("active" in body) {
      if (![0, 1, true, false].includes(body.active)) throw new ApiError("Valor de ativo inválido.");
      sets.push("active = ?");
      values.push(body.active ? 1 : 0);
    }
    if ("sort_order" in body && Number.isInteger(Number(body.sort_order))) {
      sets.push("sort_order = ?");
      values.push(Number(body.sort_order));
    }
    if (!sets.length) throw new ApiError("Envie ao menos um campo para atualizar.");
    values.push(item.id);
    await db.prepare(`UPDATE shop_items SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
    await logMod(db, user.id, "shop_item_update", item.id, null);
    const row = await db.prepare("SELECT * FROM shop_items WHERE id = ?").bind(item.id).first();
    return json({ item: serializeShopItem(row) });
  } catch (e) {
    return errorResponse(e);
  }
}
