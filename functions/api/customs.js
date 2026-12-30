import { ApiError, assertSameOrigin, errorResponse, json, parseJsonBody } from "../_lib/respond.js";
import { requireDb, nowSec, uuid } from "../_lib/db.js";
import { getSessionUser, requireUser, requireNickDefined, requireNotMuted, isModOrAbove } from "../_lib/session.js";
import { LANES, RANKS, draft, band } from "../_lib/draft.js";
import { reward } from "../_lib/coins.js";

const ACTIVE = "SELECT * FROM custom_matches WHERE state IN ('playing','reported')";
const QUEUE = `SELECT q.user_id id,u.nick,q.game_rank rank,q.main_lane main,q.alt_lane alt,
  q.checked_at checked,s.rating FROM custom_queue q JOIN users u ON u.id=q.user_id
  LEFT JOIN custom_standings s ON s.user_id=u.id WHERE u.status!='banned'`;
function requireCondition(ok, message, code=409) {
  if (!ok) throw new ApiError(message,code);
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
      db.prepare(`SELECT nick,rating,games,wins,mvps FROM custom_standings JOIN users ON users.id=user_id
        WHERE users.status!='banned' ORDER BY ${order},nick LIMIT 100`)
    ]);
    return json({
      ranks:RANKS, lanes:LANES, me:viewer?.id||null, staff:isModOrAbove(viewer||{}),
      queue:queue.results.map(({rating,...p})=>({...p,checked:Boolean(p.checked),band:band(rating)})),
      match:showMatch(current.results[0],viewer),
      ranking:ranking.results.map(({rating,...p})=>({...p,band:band(rating)})),
      history:history.results.slice(0,10).map(m=>showMatch(m,viewer)), more:history.results.length>10
    });
  } catch(e) { return errorResponse(e); }
}

async function start(db,user,now) {
  const {results} = await db.prepare(QUEUE+" AND checked_at IS NOT NULL ORDER BY checked_at,q.rowid LIMIT 10").all();
  requireCondition(results.length===10,"São necessários dez check-ins.");
  const roster = draft(results.map(p=>({...p,strength:p.rating ?? 800+RANKS.indexOf(p.rank)*40})));
  const id = uuid();
  // Confere novamente a fila no mesmo batch que retira os dez inscritos.
  const ready = results.map(() => "(q.user_id=? AND q.checked_at=? AND q.main_lane=? AND q.alt_lane=? AND q.game_rank=?)").join(" OR ");
  const [saved] = await db.batch([
    db.prepare(`INSERT INTO custom_matches(id,state,roster,created_by,created_at)
      SELECT ?,'playing',?,?,? WHERE NOT EXISTS(${ACTIVE}) AND
      (SELECT count(*) FROM custom_queue q JOIN users u ON u.id=q.user_id WHERE u.status!='banned' AND (${ready}))=10`)
      .bind(id,JSON.stringify(roster),user.id,now,...results.flatMap(p=>[p.id,p.checked,p.main,p.alt,p.rank])),
    db.prepare(`DELETE FROM custom_queue WHERE user_id IN (SELECT json_extract(value,'$.id')
      FROM custom_matches m,json_each(m.roster) WHERE m.id=?)`).bind(id)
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
    const staff = isModOrAbove(user);
    let saved;
    if (action==="join") {
      requireCondition(RANKS.includes(body.rank) && LANES.includes(body.main) && LANES.includes(body.alt)
        && body.main!==body.alt,"Informe o elo e duas rotas diferentes.",400);
      saved = await db.prepare(`INSERT OR IGNORE INTO custom_queue(user_id,game_rank,main_lane,alt_lane,joined_at)
        SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM custom_matches m,json_each(m.roster) p
          WHERE state IN ('playing','reported') AND json_extract(p.value,'$.id')=?)`)
        .bind(user.id,body.rank,body.main,body.alt,now,user.id).run();
    } else if (action==="leave") {
      saved = await db.prepare("DELETE FROM custom_queue WHERE user_id=?").bind(user.id).run();
    } else if (action==="check") {
      saved = await db.prepare("UPDATE custom_queue SET checked_at=? WHERE user_id=? AND checked_at IS NULL").bind(now,user.id).run();
    } else if (action==="draft") {
      requireCondition(staff,"Apenas a moderação pode abrir uma partida.",403);
      saved = await start(db,user,now);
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