// Itens da loja — GET (mod/admin/dev visualizam) e POST/PATCH/DELETE
// (só dev/adm cadastram; mod só visualiza).
// POST:   { slug?, name, description?, slot, item_type?, price_coins,
//           css_class?, image_url?, icon?, stock?, active?, sort_order? }
// PATCH:  { item_id, ...campos }   DELETE: ?id=<item_id>
// Tipos: cosmetic (equipável, slots frame/banner/title/badge) e
// game (entrega manual: membership/pass/skin/diamonds — compra gera pedido).
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text, optionalText } from "../../_lib/validate.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, nowSec, uuid } from "../../_lib/db.js";
import { serializeShopItem, COSMETIC_SLOTS, GAME_SLOTS, SHOP_ITEM_TYPES } from "../../_lib/profile.js";

function requireShopManager(user) {
  if (!["admin", "dev"].includes(user.role)) {
    throw new ApiError("Só dev ou adm pode cadastrar itens da loja. A moderação (mod) visualiza, mas não cadastra.", 403);
  }
}

function validaSlug(v) {
  const slug = text(v, { field: "Identificador", max: 60, required: true });
  if (!/^[a-z0-9][a-z0-9\-]{1,58}[a-z0-9]$|^[a-z0-9]{2,60}$/.test(slug)) {
    throw new ApiError("O slug deve usar só minúsculas, números e hífens.");
  }
  return slug;
}

function slugifyName(name) {
  const slug = String(name || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // remove acentos (U+0300–U+036F)
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug.length >= 2 ? slug : "item";
}

function validaTipoSlot(itemTypeRaw, slotRaw, { tipoPadrao } = {}) {
  const slot = text(slotRaw, { field: "Categoria", max: 20, required: true });
  let tipo = itemTypeRaw == null || itemTypeRaw === "" ? (tipoPadrao || null) : String(itemTypeRaw).trim().toLowerCase();
  if (!tipo) tipo = GAME_SLOTS.includes(slot) ? "game" : "cosmetic";
  if (!SHOP_ITEM_TYPES.includes(tipo)) throw new ApiError("Tipo do item inválido. Use cosmetic ou game.");
  if (tipo === "cosmetic" && !COSMETIC_SLOTS.includes(slot)) {
    throw new ApiError("Item cosmético usa frame, banner, title ou badge.");
  }
  if (tipo === "game" && !GAME_SLOTS.includes(slot)) {
    throw new ApiError("Item do jogo usa membership, pass, skin ou diamonds.");
  }
  return { tipo, slot };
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

function validaEstoque(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1000000) throw new ApiError("Estoque inválido (inteiro ≥ 0, ou vazio para ilimitado).");
  return n;
}

function validaIcone(v) {
  const icon = optionalText(v, { field: "Ícone", max: 16 });
  if (icon && /[<>"']/.test(icon)) throw new ApiError("Ícone inválido.");
  return icon;
}

function validaImagem(v) {
  const url = optionalText(v, { field: "URL da imagem", max: 500 });
  if (url && !/^(https?:\/\/|\/)[^\s"'<>]+$/.test(url)) {
    throw new ApiError("Imagem inválida: use uma URL completa (https://…) ou um caminho começando com /.");
  }
  return url;
}

function validaAtivo(v, padrao = 1) {
  if (v === undefined) return padrao ? 1 : 0;
  if (![0, 1, true, false].includes(v)) throw new ApiError("Valor de ativo inválido.");
  return v ? 1 : 0;
}

async function logMod(db, actorId, action, itemId, note) {
  await db.prepare(
    `INSERT INTO moderation_actions (id, actor_id, action, target_type, target_id, note, created_at)
     VALUES (?, ?, ?, 'shop_item', ?, ?, ?)`,
  ).bind(uuid(), actorId, action, itemId, note || null, nowSec()).run();
}

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para ver os itens da loja.", 403);
    const { results } = await db.prepare(
      "SELECT * FROM shop_items ORDER BY sort_order ASC, name ASC",
    ).all();
    return json({ items: (results || []).map((r) => serializeShopItem(r)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireShopManager(user);
    const body = await parseJsonBody(context.request);

    const name = text(body.name, { field: "Nome", max: 80, required: true });
    const slug = validaSlug(body.slug ? body.slug : slugifyName(name));
    const { tipo, slot } = validaTipoSlot(body.item_type, body.slot);
    const price = validaPreco(body.price_coins);
    const css = validaCss(body.css_class);
    const sortOrder = Number.isInteger(Number(body.sort_order)) ? Number(body.sort_order) : 0;

    const existing = await db.prepare("SELECT id FROM shop_items WHERE slug = ?").bind(slug).first();
    if (existing) throw new ApiError("Já existe um item com este slug.", 409);

    const id = uuid();
    await db.prepare(
      `INSERT INTO shop_items (id, slug, name, description, slot, item_type, price_coins, css_class,
                               image_url, icon, stock, active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id, slug, name,
      optionalText(body.description, { field: "Descrição", max: 300 }),
      slot, tipo, price, css,
      validaImagem(body.image_url),
      validaIcone(body.icon),
      validaEstoque(body.stock),
      validaAtivo(body.active, 1), sortOrder, nowSec(),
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
    requireShopManager(user);
    const body = await parseJsonBody(context.request);
    const itemId = text(body.item_id, { field: "Item", max: 100, required: true });
    const item = await db.prepare("SELECT * FROM shop_items WHERE id = ?").bind(itemId).first();
    if (!item) throw new ApiError("Item não encontrado.", 404);

    const sets = [];
    const values = [];
    if ("item_type" in body || "slot" in body) {
      const { tipo, slot } = validaTipoSlot(
        "item_type" in body ? body.item_type : item.item_type,
        "slot" in body ? body.slot : item.slot,
      );
      sets.push("item_type = ?"); values.push(tipo);
      sets.push("slot = ?"); values.push(slot);
    }
    if ("slug" in body) {
      const slug = validaSlug(body.slug);
      const locked = await db.prepare("SELECT id FROM shop_items WHERE slug = ? AND id != ?").bind(slug, item.id).first();
      if (locked) throw new ApiError("Já existe um item com este slug.", 409);
      sets.push("slug = ?"); values.push(slug);
    }
    if ("name" in body) { sets.push("name = ?"); values.push(text(body.name, { field: "Nome", max: 80, required: true })); }
    if ("description" in body) { sets.push("description = ?"); values.push(optionalText(body.description, { field: "Descrição", max: 300 })); }
    if ("price_coins" in body) { sets.push("price_coins = ?"); values.push(validaPreco(body.price_coins)); }
    if ("css_class" in body) { sets.push("css_class = ?"); values.push(validaCss(body.css_class)); }
    if ("image_url" in body) { sets.push("image_url = ?"); values.push(validaImagem(body.image_url)); }
    if ("icon" in body) { sets.push("icon = ?"); values.push(validaIcone(body.icon)); }
    if ("stock" in body) { sets.push("stock = ?"); values.push(validaEstoque(body.stock)); }
    if ("active" in body) { sets.push("active = ?"); values.push(validaAtivo(body.active)); }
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

export async function onRequestDelete(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireShopManager(user);
    const url = new URL(context.request.url);
    let itemId = url.searchParams.get("id") || "";
    if (!itemId) {
      try {
        const body = await parseJsonBody(context.request);
        itemId = body.item_id || body.id || "";
      } catch { /* sem corpo: o erro abaixo orienta */ }
    }
    if (!itemId) throw new ApiError("Informe o item a excluir (?id= ou item_id).");
    const item = await db.prepare("SELECT id, name FROM shop_items WHERE id = ?").bind(String(itemId)).first();
    if (!item) throw new ApiError("Item não encontrado.", 404);
    // Pedidos mantêm nome/preço (snapshot) e perdem o vínculo com o item;
    // posse/equipamentos somem junto do item.
    await db.batch([
      db.prepare("UPDATE users SET equipped_frame = NULL WHERE equipped_frame = ?").bind(item.id),
      db.prepare("UPDATE users SET equipped_banner = NULL WHERE equipped_banner = ?").bind(item.id),
      db.prepare("UPDATE users SET equipped_title = NULL WHERE equipped_title = ?").bind(item.id),
      db.prepare("UPDATE users SET equipped_badge = NULL WHERE equipped_badge = ?").bind(item.id),
      db.prepare("DELETE FROM user_items WHERE item_id = ?").bind(item.id),
      db.prepare("UPDATE shop_orders SET item_id = NULL WHERE item_id = ?").bind(item.id),
      db.prepare("DELETE FROM shop_items WHERE id = ?").bind(item.id),
    ]);
    await logMod(db, user.id, "shop_item_delete", item.id, item.name);
    return json({ ok: true, deleted: item.id, name: item.name });
  } catch (e) {
    return errorResponse(e);
  }
}
