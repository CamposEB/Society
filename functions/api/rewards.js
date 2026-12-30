import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../_lib/respond.js";
import { requireUser, requireNickDefined, requireNotMuted } from "../_lib/session.js";
import { requireDb, nowSec, uuid } from "../_lib/db.js";
import { charge } from "../_lib/coins.js";

const catalog = {
  frame: {price:300, label:"Moldura Eclipse", slot:"equipped_frame"},
  banner: {price:800, label:"Banner Aurora", slot:"equipped_banner"},
  title: {price:500, label:"Título personalizado"},
  boost: {price:150, label:"Build em destaque por 7 dias"},
  ticket: {price:50, label:"Ticket de sorteio"},
};

export async function onRequestGet({env, request}) {
  try {
    const db=requireDb(env);
    const {user}=await requireUser(db,request);
    const {results}=await db.prepare(`SELECT reason,COUNT(*) quantity FROM coin_ledger
      WHERE user_id=? AND amount<0 GROUP BY reason`).bind(user.id).all();
    return json({items:Object.entries(catalog).map(([key,{label,price,slot}])=>({
      key,label,price,quantity:results.find(r=>r.reason===key)?.quantity || 0,
      equipped:!!slot && user[slot]==="society-"+key
    }))});
  } catch(e) { return errorResponse(e); }
}

export async function onRequestPost({env, request}) {
  try {
    assertSameOrigin(request);
    const db=requireDb(env);
    const {user}=await requireUser(db,request);
    requireNickDefined(user);
    requireNotMuted(user);
    const {key,build,requestId,equip}=await parseJsonBody(request);
    if (!Object.hasOwn(catalog,key) || typeof key!=="string") throw new ApiError("Item inválido.");
    const {slot,label,price}=catalog[key];
    if (slot && typeof equip==="boolean") {
      const saved=await db.prepare(`UPDATE users SET ${slot}=? WHERE id=? AND EXISTS(
        SELECT 1 FROM coin_ledger WHERE user_id=? AND reason=? AND amount<0)`)
        .bind(equip?"society-"+key:null,user.id,user.id,key).run();
      if (!saved.meta.changes) throw new ApiError("Adquira o item antes de equipar.",403);
      return json({ok:true});
    }
    if (typeof requestId!=="string" || !/^[a-f0-9-]{36}$/.test(requestId)) throw new ApiError("Pedido inválido.");
    const now=nowSec();
    const repeatable=key==="ticket" || key==="boost";
    const source=key==="boost" ? String(build||"") : key==="ticket" ? uuid() : key;
    const guard=key==="boost" ? `EXISTS(SELECT 1 FROM builds WHERE id=? AND author_id=? AND status='approved')
      AND NOT EXISTS(SELECT 1 FROM coin_ledger WHERE reason='boost' AND source_id=? AND created_at>?)` : "1";
    const purchase=charge(db,user.id,price,key,source,`buy:${user.id}:${key}:${repeatable?requestId:"once"}`,
      label,now,guard,key==="boost"?[source,user.id,source,now-604800]:[]);
    if (slot) purchase.statements.push(db.prepare(`UPDATE users SET ${slot}=? WHERE id=?
      AND EXISTS(SELECT 1 FROM coin_ledger WHERE id=?)`).bind("society-"+key,user.id,purchase.id));
    const [saved]=await db.batch(purchase.statements);
    if (!saved.meta.changes) throw new ApiError(user.coins<price?"Saldo insuficiente.":"Confira a posse, a aprovação e a validade do destaque.",409);
    return json({ok:true},201);
  } catch(e) { return errorResponse(e); }
}
