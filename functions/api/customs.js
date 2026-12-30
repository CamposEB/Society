import { ApiError, assertSameOrigin, errorResponse, json, parseJsonBody } from "../_lib/respond.js";
import { requireDb, nowSec, uuid } from "../_lib/db.js";
import { getSessionUser, requireUser, requireNickDefined, requireNotMuted, isModOrAbove, mediaUrlForKey } from "../_lib/session.js";
import { LANES, RANKS, draft, band } from "../_lib/draft.js";
import { displayTitleLabel, attachTitleLabels } from "../_lib/titles.js";
import { reward } from "../_lib/coins.js";

const ACTIVE = "SELECT * FROM custom_matches WHERE state IN ('playing','reported')";
const QUEUE = `SELECT q.user_id id,u.nick,u.avatar_url,u.avatar_r2_key,q.game_rank rank,q.main_lane main,q.alt_lane alt,
  s.rating FROM custom_queue q JOIN users u ON u.id=q.user_id
  LEFT JOIN custom_standings s ON s.user_id=u.id WHERE u.status!='banned'`;
// Foto enviada mora em avatar_r2_key; avatar_url legado pode vir nulo.
const avatarOf = u => mediaUrlForKey(u?.avatar_r2_key) || u?.avatar_url || null;
function requireCondition(ok, message, code=409) {
  if (!ok) throw new ApiError(message,code);
}
// A lista de inscritos só aceita entradas enquanto a moderação a mantém aberta.
// Antes da migration 0009 cair no banco, o estado é tratado como fechado.
async function isOpen(db) {
  try {
    const row = await db.prepare("SELECT is_open FROM custom_open WHERE id=1").first();
    return Boolean(row?.is_open);
  } catch { return false; }
}

function showMatch(row, viewer) {
  if (!row) return null;
  const result = JSON.parse(row.result);
  const roster = JSON.parse(row.roster).map(({strength,...player})=>({...player,band:band(strength)}));
  return {
    id:row.id, state:row.state, created:row.created_at, reviewed:row.reviewed_at, roster,
    result: result && { winner:result.winner, mvp:result.mvp, left:result.left, revision:result.revision },
    canReport: row.state==="playing" && roster.some(p=>p.id===viewer?.id && p.captain),
    canValidate: row.state==="reported" && isModOrAbove(viewer || {}) &&
      !roster.some(p=>p.id===viewer.id) && viewer.id!==row.reported_by,
  };
}

// Anexa a foto atual de quem tem conta ao roster exibido (convidado: null).
async function withAvatars(db,matches) {
  const ids = new Set();
  for (const m of matches) for (const p of m?.roster || [])
    if (!p.guest && p.id && !String(p.id).startsWith("guest-")) ids.add(p.id);
  if (!ids.size) return;
  const marks = [...ids].map(() => "?").join(",");
  let found;
  try {
    found = await db.prepare(`SELECT id,avatar_url,avatar_r2_key,equipped_achievement,profile_title FROM users WHERE id IN (${marks})`).bind(...ids).all();
  } catch {
    found = await db.prepare(`SELECT id,avatar_url,avatar_r2_key FROM users WHERE id IN (${marks})`).bind(...ids).all();
  }
  const byId = new Map(found.results.map(u => [u.id, { avatar: avatarOf(u), title: displayTitleLabel(u) }]));
  for (const m of matches) for (const p of m?.roster || []) {
    if (p.guest) { p.title_label = null; continue; }
    const info = byId.get(p.id);
    p.avatar_url = info?.avatar || null;
    p.title_label = info?.title || null;
  }
}

export async function onRequestGet({request,env}) {
  try {
    const db = requireDb(env);
    const viewer = (await getSessionUser(db,request))?.user;
    const params = new URL(request.url).searchParams;
    const page = Math.min(10000,Math.max(1,parseInt(params.get("page"),10)||1));
    const order = new Map([["wins","wins DESC,rating DESC"],["mvps","mvps DESC,rating DESC"]])
      .get(params.get("sort")) || "rating DESC,wins DESC,mvps DESC";
    const [queue,current,history,ranking] = await db.batch([
      db.prepare(QUEUE+" ORDER BY q.joined_at,q.rowid"),
      db.prepare(ACTIVE),
      db.prepare("SELECT * FROM custom_matches WHERE state='validated' ORDER BY reviewed_at DESC LIMIT 11 OFFSET ?").bind((page-1)*10),
      db.prepare(`SELECT users.id AS user_id,nick,rating,games,wins,mvps FROM custom_standings JOIN users ON users.id=user_id
        WHERE users.status!='banned' ORDER BY ${order},nick LIMIT 100`)
    ]);
    const match = showMatch(current.results[0],viewer);
    const shown = history.results.slice(0,10).map(m=>showMatch(m,viewer));
    await withAvatars(db,[match,...shown]);
    await attachTitleLabels(db, queue.results, p => p.id);
    await attachTitleLabels(db, ranking.results, p => p.user_id);
    return json({
      ranks:RANKS, lanes:LANES, me:viewer?.id||null, staff:isModOrAbove(viewer||{}), open:await isOpen(db),
      queue:queue.results.map(({rating,avatar_r2_key,...p})=>({...p,avatar_url:mediaUrlForKey(avatar_r2_key)||p.avatar_url||null,band:band(rating)})),
      match,
      ranking:ranking.results.map(({rating,...p})=>({...p,band:band(rating)})),
      history:shown, more:history.results.length>10
    });
  } catch(e) { return errorResponse(e); }
}

// Capitão sorteado pode ser convidado; capitão precisa ter conta para
// registrar o resultado. Se um time ficar só com convidados, troca um
// convidado dele pelo real mais forte do outro time (trocando a rota junto).
function fixCaptains(roster) {
  for (const team of ["A","B"]) {
    const side = roster.filter(p => p.team === team);
    if (!side.some(p => p.captain && !p.guest)) {
      side.forEach(p => { p.captain = false; });
      const real = side.find(p => !p.guest);
      if (real) real.captain = true;
    }
    if (side.some(p => !p.guest)) continue;
    const otherTeam = team === "A" ? "B" : "A";
    const rivals = roster.filter(p => p.team === otherTeam && !p.guest)
      .sort((a, b) => b.strength - a.strength);
    const guest = side.filter(p => p.guest).sort((a, b) => a.strength - b.strength)[0];
    const moved = rivals.find(p => !p.captain) || rivals[0];
    if (!moved || !guest) continue;
    const wasCaptain = moved.captain;
    [moved.team, guest.team] = [guest.team, moved.team];
    [moved.lane, guest.lane] = [guest.lane, moved.lane];
    guest.captain = false;
    moved.captain = true;
    if (wasCaptain) {
      const repl = roster.find(p => p.team === otherTeam && !p.guest);
      if (repl) repl.captain = true;
    }
  }
  return roster;
}

async function start(db,user,now,guests=[]) {
  const {results} = await db.prepare(QUEUE+" ORDER BY q.joined_at,q.rowid LIMIT 11").all();
  requireCondition(results.length>=2,"É preciso pelo menos 2 jogadores com conta.",400);
  requireCondition(results.length<=10,"Lista cheia: remova inscritos antes de montar os times.",400);
  const convidados = guests.map(g => {
    const name = String(g?.name || "").trim().slice(0,30);
    requireCondition(Boolean(name) && RANKS.includes(g?.rank),"Convidado precisa de nome e elo.",400);
    return { id:`guest-${uuid()}`, nick:name, rank:g.rank, main:null, alt:null,
      strength:800+RANKS.indexOf(g.rank)*40, guest:true };
  });
  requireCondition(results.length+convidados.length===10,
    "Inscritos + convidados precisam somar 10.",400);
  const entries = [
    ...results.map(p => ({ id:p.id, nick:p.nick, rank:p.rank, main:p.main, alt:p.alt,
      strength:p.rating ?? 800+RANKS.indexOf(p.rank)*40 })),
    ...convidados,
  ];
  const roster = fixCaptains(draft(entries));
  for (const p of roster) if (p.guest) { p.main = p.lane; p.alt = p.lane; }
  const id = uuid();
  // Confere novamente a fila no mesmo batch que consome a lista e a fecha.
  const [saved] = await db.batch([
    db.prepare(`INSERT INTO custom_matches(id,state,roster,created_by,created_at)
      SELECT ?,'playing',?,?,? WHERE NOT EXISTS(${ACTIVE})
        AND (SELECT is_open FROM custom_open WHERE id=1)=1
        AND (SELECT count(*) FROM custom_queue)=?`)
      .bind(id,JSON.stringify(roster),user.id,now,results.length),
    db.prepare(`DELETE FROM custom_queue WHERE user_id IN (SELECT json_extract(value,'$.id')
      FROM custom_matches m,json_each(m.roster) WHERE m.id=?)`).bind(id),
    db.prepare(`UPDATE custom_open SET is_open=0,updated_by=?,updated_at=? WHERE id=1
      AND EXISTS(SELECT 1 FROM custom_matches WHERE id=? AND state='playing')`).bind(user.id,now,id)
  ]);
  return saved;
}

async function validate(db,match,user,now) {
  requireCondition(showMatch(match,user).canValidate,"A validação exige um moderador fora da partida.",403);
  const result = JSON.parse(match.result);
  const receipt = JSON.stringify({...result,validation:uuid()});
  const guard = "EXISTS(SELECT 1 FROM custom_matches WHERE id=? AND state='validated' AND result=?)";
  const args = [match.id,receipt];
  const statements = [db.prepare(`UPDATE custom_matches SET state='validated',reviewed_by=?,reviewed_at=?,result=?
    WHERE id=? AND state='reported' AND result=?`).bind(user.id,now,receipt,match.id,match.result)];
  for (const p of JSON.parse(match.roster)) {
    if (p.guest) continue; // convidado não tem conta: sem MMR nem moedas
    const complete = !result.left.includes(p.id);
    const won = p.team===result.winner && complete;
    const mvp = result.mvp===p.id;
    const delta = (won ? 25 : -25) + (mvp ? 10 : 0);
    statements.push(db.prepare(`INSERT INTO custom_standings(user_id,rating,games,wins,mvps)
      SELECT ?,?,1,?,? WHERE ${guard} ON CONFLICT(user_id) DO UPDATE SET
      rating=excluded.rating,games=games+1,wins=wins+excluded.wins,mvps=mvps+excluded.mvps`)
      .bind(p.id,p.strength+delta,+won,+mvp,...args));
    if (complete) statements.push(...reward(db,p.id,won?"custom_win":"custom_loss",match.id,now,guard,args));
    if (mvp) statements.push(...reward(db,p.id,"custom_mvp",match.id,now,guard,args));
  }
  return (await db.batch(statements))[0];
}


export async function onRequestPost({request,env}) {
  try {
    assertSameOrigin(request);
    const db = requireDb(env);
    const {user} = await requireUser(db,request);
    requireNickDefined(user);
    const body = await parseJsonBody(request);
    const {action,id} = body;
    const now = nowSec();
    if (action!=="leave") requireNotMuted(user);
    if (!["join","leave","open","close","draft","report","validate","reject","cancel"].includes(action))
      throw new ApiError("Ação inválida.",400);
    const staff = isModOrAbove(user);
    let saved;
    if (action==="join") {
      // Um toque: usa elo/rotas do perfil; o que vier no corpo é salvo no perfil.
      requireCondition(await isOpen(db),"Nenhuma personalizada aberta agora.");
      const given = k => body[k]!==undefined && body[k]!==null && String(body[k]).trim()!=="";
      const canon = v => LANES.includes(v) ? v : ({ "Gold lane":"Gold", "EXP lane":"EXP" })[v] || null;
      const rank = given("rank") ? body.rank : user.rank;
      const main = given("main") ? body.main : canon(user.lane);
      const alt = given("alt") ? body.alt : canon(user.alt_lane);
      requireCondition(RANKS.includes(rank) && LANES.includes(main) && LANES.includes(alt)
        && main!==alt,"Informe seu elo e suas duas rotas.",400);
      const statements = [db.prepare(`INSERT INTO custom_queue(user_id,game_rank,main_lane,alt_lane,joined_at,checked_at)
        SELECT ?,?,?,?, ?,?
        WHERE (SELECT is_open FROM custom_open WHERE id=1)=1
          AND NOT EXISTS(${ACTIVE})
          AND ((SELECT count(*) FROM custom_queue)<10 OR EXISTS(SELECT 1 FROM custom_queue WHERE user_id=?))
        ON CONFLICT(user_id) DO UPDATE SET game_rank=excluded.game_rank,main_lane=excluded.main_lane,
          alt_lane=excluded.alt_lane,checked_at=excluded.checked_at`)
        .bind(user.id,rank,main,alt,now,now,user.id)];
      if (given("rank") || given("main") || given("alt")) {
        const sets = [], vals = [];
        if (given("rank")) { sets.push("rank=?"); vals.push(rank); }
        if (given("main")) { sets.push("lane=?"); vals.push(main); }
        if (given("alt")) { sets.push("alt_lane=?"); vals.push(alt); }
        statements.push(db.prepare(`UPDATE users SET ${sets.join(",")} WHERE id=?`).bind(...vals,user.id));
      }
      saved = (await db.batch(statements))[0];
    } else if (action==="leave") {
      const target = String(body.user_id || user.id);
      if (target!==user.id) requireCondition(staff,"Apenas a moderação pode remover inscritos.",403);
      saved = await db.prepare("DELETE FROM custom_queue WHERE user_id=?").bind(target).run();
    } else if (action==="open" || action==="close") {
      requireCondition(staff,"Apenas a moderação pode abrir ou fechar a lista.",403);
      const activa = await db.prepare("SELECT 1 AS x FROM custom_matches WHERE state IN ('playing','reported')").first();
      requireCondition(!activa,"Há uma partida em andamento.");
      const statements = [db.prepare("UPDATE custom_open SET is_open=?,updated_by=?,updated_at=? WHERE id=1")
        .bind(action==="open" ? 1 : 0,user.id,now)];
      if (action==="close" || !(await isOpen(db))) statements.push(db.prepare("DELETE FROM custom_queue"));
      saved = (await db.batch(statements))[0];
    } else if (action==="draft") {
      requireCondition(staff,"Apenas a moderação pode montar os times.",403);
      saved = await start(db,user,now,Array.isArray(body.guests) ? body.guests : []);
    } else {
      const match = await db.prepare(ACTIVE+" AND id=?").bind(String(id||"")).first();
      requireCondition(match,"Partida encerrada ou inexistente.");
      if (action==="report") {
        const {winner,mvp,left=[]} = body;
        requireCondition(showMatch(match,user).canReport,"Somente os capitães podem registrar o resultado.",403);
        const ids = JSON.parse(match.roster).map(p=>p.id);
        requireCondition(["A","B"].includes(winner) && ids.includes(mvp) && Array.isArray(left)
          && left.length<=9 && left.every(x=>ids.includes(x)) && !left.includes(mvp)
          && JSON.parse(match.roster).some(p=>p.team===winner && !left.includes(p.id)),
          "Confira o vencedor, o MVP e os abandonos.",400);
        saved = await db.prepare(`UPDATE custom_matches SET state='reported',reported_by=?,result=?
          WHERE id=? AND state='playing'`).bind(user.id,JSON.stringify({winner,mvp,left,revision:uuid()}),id).run();
      } else {
        requireCondition(staff,"Somente a moderação pode revisar partidas.",403);
        if (action==="validate" || action==="reject") {
          requireCondition(match.state==="reported" && body.revision &&
            JSON.parse(match.result).revision===body.revision,"O resultado mudou. Atualize antes de revisar.");
        }
        if (action==="validate") saved = await validate(db,match,user,now);
        else if (action==="reject") {
          saved = await db.prepare(`UPDATE custom_matches SET state='playing',result=NULL,reported_by=NULL
            WHERE id=? AND state='reported' AND result=?`).bind(id,match.result).run();
        } else if (action==="cancel") {
          saved = await db.prepare(`UPDATE custom_matches SET state='cancelled',reviewed_by=?,reviewed_at=?
            WHERE id=? AND state IN ('playing','reported')`).bind(user.id,now,id).run();
        } else throw new ApiError("Ação inválida.");
      }
    }
    requireCondition(saved.meta.changes,"A fila ou a partida mudou. Atualize e confira.");
    return json({ok:true});
  } catch(e) { return errorResponse(e); }
}