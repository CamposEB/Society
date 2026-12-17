// POST /api/mod/action — aprovar/rejeitar/ocultar builds, silenciar/banir/
// desbanir usuários, resolver denúncias e (só admin/dev) mudar papel.
// Body: { action, target_type, target_id, note?, hours?|minutes?, role? }
// Toda ação é registrada em moderation_actions.
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text, optionalText } from "../../_lib/validate.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, getUserById, getUserByNick, nowSec, uuid } from "../../_lib/db.js";
import { requireBuild } from "../../_lib/builds.js";

const ROLE_RANK = { user: 0, mod: 1, admin: 2, dev: 3 };
const BUILD_ACTIONS = {
  approve: "approved",
  reject: "rejected",
  hide: "hidden",
};
const ALL_ACTIONS = [...Object.keys(BUILD_ACTIONS), "mute", "ban", "unban", "set_role", "resolve_report", "dismiss_report"];

function assertCanTargetUser(actor, target) {
  if (actor.id === target.id) {
    throw new ApiError("Você não pode aplicar esta ação em si mesmo.");
  }
  if (actor.role === "dev") return;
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
