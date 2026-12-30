// POST /api/mod/action — aprovar/rejeitar/ocultar builds e meta, silenciar/
// banir/desbanir usuários, resolver denúncias, mudar papel (só admin/dev) e
// conceder/estornar moedas (dev/mod/adm, com motivo — registrado no ledger).
// Body: { action, target_type, target_id, note?, hours?|minutes?, role? }
// Toda ação é registrada em moderation_actions.
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text, optionalText } from "../../_lib/validate.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, getUserById, getUserByNick, nowSec, uuid } from "../../_lib/db.js";
import { requireBuild } from "../../_lib/builds.js";
import { reward, creditCoins, debitCoins, clawbackCoins } from "../../_lib/coins.js";
import { getMetaEntry, validateMetaEdit } from "../../_lib/meta.js";

const ROLE_RANK = { user: 0, mod: 1, admin: 2, dev: 3 };
const BUILD_ACTIONS = {
  approve: "approved",
  reject: "rejected",
  hide: "hidden",
};
const ALL_ACTIONS = [...Object.keys(BUILD_ACTIONS), "mute", "ban", "unban", "set_role", "resolve_report", "dismiss_report", "adjust_coins", "clawback_coins", "approve_meta", "hide_meta", "edit_meta", "approve_streamer", "reject_streamer", "grant_title"];

function assertCanTargetUser(actor, target) {
  if (actor.id === target.id) {
    throw new ApiError("Você não pode aplicar esta ação em si mesmo.");
  }

  const actorRank = ROLE_RANK[actor.role] ?? 0;
  const targetRank = ROLE_RANK[target.role] ?? 0;
  if (actorRank <= targetRank) {
    throw new ApiError("Você não tem permissão para moderar este usuário.");
  }
}

function muteDurationSeconds(body) {
  const minutes = Number(body.minutes);
  const hours = Number(body.hours);
  if (Number.isFinite(minutes) && minutes > 0) {
    if (minutes > 525600) throw new ApiError("Tempo de silêncio grande demais.");
    return Math.floor(minutes) * 60;
  }
  if (Number.isFinite(hours) && hours > 0) {
    if (hours > 8760) throw new ApiError("Tempo de silêncio grande demais.");
    return Math.floor(hours) * 3600;
  }
  if ("minutes" in body || "hours" in body) throw new ApiError("Tempo de silêncio inválido.");
  return 24 * 3600; // padrão: 24h
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user: actor } = await requireUser(db, context.request);
    if (!isModOrAbove(actor)) throw new ApiError("Você não tem permissão para moderar.", 403);

    const body = await parseJsonBody(context.request);
    const action = text(body.action, { field: "Ação", max: 30, required: true });
    const targetType = text(body.target_type, { field: "Tipo do alvo", max: 20, required: true });
    const targetId = text(body.target_id, { field: "Alvo", max: 100, required: true });
    const note = optionalText(body.note, { field: "Nota", max: 500 });
    if (!ALL_ACTIONS.includes(action)) throw new ApiError("Ação inválida.");

    const now = nowSec();
    const statements = [];
    let result = { ok: true, action };

    const logAction = (type, id) => {
      statements.push(db.prepare(
        `INSERT INTO moderation_actions (id, actor_id, action, target_type, target_id, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(uuid(), actor.id, action, type, id, note, now));
    };
    const resolveReportsFor = (type, id, status) => {
      statements.push(db.prepare(
        `UPDATE reports SET status = ?, resolved_by = ?, resolved_at = ?
          WHERE target_type = ? AND target_id = ? AND status = 'open'`,
      ).bind(status, actor.id, now, type, id));
    };

    if (action in BUILD_ACTIONS) {
      if (targetType !== "build") throw new ApiError("Esta ação vale para builds (target_type = build).");
      const build = await requireBuild(db, targetId);
      const status = BUILD_ACTIONS[action];
      statements.push(db.prepare("UPDATE builds SET status = ?, updated_at = ? WHERE id = ?")
        .bind(status, now, build.id));
      if (status === "approved" && build.status !== "approved") {
        statements.push(...reward(db, build.author_id, "build_approved", build.id, now,
          "NOT EXISTS(SELECT 1 FROM moderation_actions WHERE target_type='build' AND target_id=? AND action='approve')", [build.id]));
      }
      resolveReportsFor("build", build.id, "resolved");
      logAction("build", build.id);
      result = { ...result, target_type: "build", target_id: build.id, status };
    } else if (["mute", "ban", "unban", "set_role"].includes(action)) {
      if (targetType !== "user") throw new ApiError("Esta ação vale para usuários (target_type = user).");
      const target = (await getUserById(db, targetId)) || (await getUserByNick(db, targetId));
      if (!target) throw new ApiError("Usuário não encontrado.", 404);
      assertCanTargetUser(actor, target);

      if (action === "mute") {
        const until = now + muteDurationSeconds(body);
        statements.push(db.prepare("UPDATE users SET status = 'muted', muted_until = ? WHERE id = ?")
          .bind(until, target.id));
        result = { ...result, target_type: "user", target_id: target.id, status: "muted", muted_until: until };
      } else if (action === "ban") {
        statements.push(db.prepare("UPDATE users SET status = 'banned', muted_until = NULL WHERE id = ?")
          .bind(target.id));
        statements.push(db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(target.id));
        result = { ...result, target_type: "user", target_id: target.id, status: "banned" };
      } else if (action === "unban") {
        statements.push(db.prepare("UPDATE users SET status = 'active', muted_until = NULL WHERE id = ?")
          .bind(target.id));
        result = { ...result, target_type: "user", target_id: target.id, status: "active" };
      } else {
        if (!["admin", "dev"].includes(actor.role)) {
          throw new ApiError("Só admin ou dev pode mudar o papel de um usuário.", 403);
        }
        const role = text(body.role, { field: "Novo papel", max: 20, required: true });
        if (!["user", "mod", "admin"].includes(role)) {
          throw new ApiError("Papel inválido. Use user, mod ou admin (dev só via SQL no D1).");
        }
        if (target.role === "dev") throw new ApiError("Não é possível alterar o papel de um dev pela API.", 403);
        statements.push(db.prepare("UPDATE users SET role = ? WHERE id = ?").bind(role, target.id));
        result = { ...result, target_type: "user", target_id: target.id, role };
      }
      resolveReportsFor("user", target.id, "resolved");
      logAction("user", target.id);
    } else if (["adjust_coins", "clawback_coins"].includes(action)) {
      if (targetType !== "user") throw new ApiError("Esta ação vale para usuários (target_type = user).");
      if (!note || note.length < 3) throw new ApiError("Informe o motivo do ajuste de moedas (mínimo 3 caracteres).");
      const amount = Number(body.amount);
      if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1000000) {
        throw new ApiError("Valor de moedas inválido.");
      }
      const target = (await getUserById(db, targetId)) || (await getUserByNick(db, targetId));
      if (!target) throw new ApiError("Usuário não encontrado.", 404);
      assertCanTargetUser(actor, target);
      const idempotencyKey = body.idempotency_key ? `manual:${actor.id}:${body.idempotency_key}` : null;

      let coinResult;
      if (action === "adjust_coins") {
        // dev/mod/adm podem conceder moedas (o gate isModOrAbove no topo já
        // barra usuário comum; assertCanTargetUser barra auto-alvo e alvo
        // de cargo igual/superior). Motivo obrigatório acima; ledger grava
        // quem deu (actor_id), para quem, quanto, motivo e data.
        if (amount > 0) {
          coinResult = await creditCoins(db, target.id, amount, {
            reason: "admin_adjust", actorId: actor.id, note,
            applyDailyCap: false, idempotencyKey,
          });
          if (coinResult.reason === "weekly_cap") throw new ApiError("A concessão ultrapassa o teto de 1.000 moedas por semana para esta conta.");
          if (coinResult.reason === "new_account") throw new ApiError("A conta precisa ter sete dias para receber moedas.");
          if (!coinResult.applied && coinResult.reason === "banned") {
            throw new ApiError("Conta suspensa não pode receber moedas.");
          }
        } else {
          coinResult = await debitCoins(db, target.id, Math.abs(amount), {
            reason: "admin_adjust", actorId: actor.id, note, idempotencyKey,
          });
          if (!coinResult.applied && coinResult.reason === "insufficient") {
            throw new ApiError("Saldo insuficiente para este ajuste.", 400);
          }
        }
      } else {
        if (amount < 0) throw new ApiError("Valor de estorno inválido.");
        coinResult = await clawbackCoins(db, target.id, amount, {
          actorId: actor.id, note, idempotencyKey, sourceType: "moderation", sourceId: target.id,
        });
      }
      logAction("user", target.id);
      result = {
        ...result, target_type: "user", target_id: target.id,
        applied: coinResult.applied, amount: coinResult.amount,
        balance: coinResult.balance, reason: coinResult.reason,
      };
    } else if (["approve_meta", "hide_meta", "edit_meta"].includes(action)) {
      if (targetType !== "meta") throw new ApiError("Esta ação vale para sugestões de meta (target_type = meta).");
      const entry = await getMetaEntry(db, targetId);
      if (!entry) throw new ApiError("Sugestão não encontrada.", 404);

      if (action === "approve_meta") {
        statements.push(db.prepare("UPDATE meta_entries SET status = 'approved', updated_at = ? WHERE id = ?")
          .bind(now, entry.id));
        logAction("meta", entry.id);
        result = { ...result, target_type: "meta", target_id: entry.id, status: "approved" };
        await db.batch(statements.splice(0));
        // Aprovar meta NÃO paga moedas (só torneio e concessão da moderação).
        return json(result);
      }
      if (action === "hide_meta") {
        statements.push(db.prepare("UPDATE meta_entries SET status = 'hidden', updated_at = ? WHERE id = ?")
          .bind(now, entry.id));
        logAction("meta", entry.id);
        result = { ...result, target_type: "meta", target_id: entry.id, status: "hidden" };
      } else {
        const fields = validateMetaEdit(body);
        if (!Object.keys(fields).length) throw new ApiError("Envie tier, patch ou nota para editar.");
        const sets = [];
        const values = [];
        for (const [key, value] of Object.entries(fields)) { sets.push(`${key} = ?`); values.push(value); }
        sets.push("updated_at = ?");
        values.push(now, entry.id);
        statements.push(db.prepare(`UPDATE meta_entries SET ${sets.join(", ")} WHERE id = ?`).bind(...values));
        logAction("meta", entry.id);
        result = { ...result, target_type: "meta", target_id: entry.id, status: entry.status };
      }
    } else if (["approve_streamer", "reject_streamer"].includes(action)) {
      if (targetType !== "streamer") throw new ApiError("Esta ação vale para streamers (target_type = streamer).");
      const app = await db.prepare("SELECT * FROM streamer_applications WHERE id = ?").bind(targetId).first();
      if (!app) throw new ApiError("Solicitação de streamer não encontrada.", 404);
      const status = action === "approve_streamer" ? "approved" : "rejected";
      let featuredPriority = Number(app.featured_priority || 0);
      if (action === "approve_streamer" && body.featured_priority !== undefined && body.featured_priority !== null && body.featured_priority !== "") {
        const p = Number(body.featured_priority);
        if (!Number.isInteger(p) || p < 0 || p > 999) throw new ApiError("Prioridade de destaque inválida (0 a 999).");
        featuredPriority = p;
      }
      if (action === "reject_streamer") featuredPriority = 0;
      statements.push(db.prepare(
        "UPDATE streamer_applications SET status = ?, featured_priority = ?, reviewed_at = ?, reviewed_by = ?, note = ? WHERE id = ?"
      ).bind(status, featuredPriority, now, actor.id, note, app.id));
      if (action === "approve_streamer")
        statements.push(db.prepare("UPDATE users SET stream_url=? WHERE id=? AND (stream_url IS NULL OR stream_url='')").bind(app.channel_url, app.user_id));
      logAction("streamer", app.id);
      result = { ...result, target_type: "streamer", target_id: app.id, status, featured_priority: featuredPriority, user_id: app.user_id };
    } else if (action === "grant_title") {
      // Título manual Fundador: só DEV/ADM concede (nunca via moeda/compra).
      if (!["dev", "admin"].includes(actor.role)) throw new ApiError("Apenas DEV/ADM concedem o título Fundador.", 403);
      if (targetType !== "user") throw new ApiError("Esta ação vale para usuários (target_type = user).");
      if (body.title_key !== "fundador") throw new ApiError("Título manual inválido.", 400);
      const target = (await getUserById(db, targetId)) || (await getUserByNick(db, targetId));
      if (!target) throw new ApiError("Usuário não encontrado.", 404);
      statements.push(db.prepare("INSERT OR IGNORE INTO user_titles(user_id,title_key,granted_at) VALUES(?,?,?)")
        .bind(target.id, "fundador", now));
      logAction("user", target.id);
      result = { ...result, target_type: "user", target_id: target.id, title_key: "fundador", user_id: target.id };
    } else if (["resolve_report", "dismiss_report"].includes(action)) {
      if (targetType !== "report") throw new ApiError("Esta ação vale para denúncias (target_type = report).");
      const report = await db.prepare("SELECT * FROM reports WHERE id = ?").bind(targetId).first();
      if (!report) throw new ApiError("Denúncia não encontrada.", 404);
      const status = action === "resolve_report" ? "resolved" : "dismissed";
      statements.push(db.prepare("UPDATE reports SET status = ?, resolved_by = ?, resolved_at = ? WHERE id = ?")
        .bind(status, actor.id, now, report.id));
      logAction("report", report.id);
      result = { ...result, target_type: "report", target_id: report.id, status };
    }

    await db.batch(statements);
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
