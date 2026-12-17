// POST /api/reports — denúncia de build ou usuário (logado)
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../_lib/respond.js";
import { text } from "../_lib/validate.js";
import { requireUser, requireNickDefined } from "../_lib/session.js";
import { rateLimitHit } from "../_lib/ratelimit.js";
import { requireDb, getUserById, getUserByNick, nowSec, uuid } from "../_lib/db.js";
import { getBuildRow } from "../_lib/builds.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);

    const rl = await rateLimitHit(db, `report:${user.id}`, { limit: 20, windowSec: 86400 });
    if (!rl.ok) return fail("Você fez muitas denúncias neste período. Aguarde um pouco.", 429);

    const body = await parseJsonBody(context.request);
    const targetType = text(body.target_type, { field: "Tipo de denúncia", max: 20, required: true });
    const targetIdRaw = text(body.target_id, { field: "Alvo da denúncia", max: 100, required: true });
    const reason = text(body.reason, { field: "Motivo", max: 500, required: true });
    if (reason.length < 3) throw new ApiError("Descreva o motivo da denúncia (mínimo 3 caracteres).");
    if (!["build", "user"].includes(targetType)) {
      throw new ApiError("Tipo de denúncia inválido. Use build ou user.");
    }

    let targetId = targetIdRaw;
    if (targetType === "build") {
      const build = await getBuildRow(db, targetIdRaw);
      if (!build) throw new ApiError("Build não encontrada.", 404);
      if (build.author_id === user.id) throw new ApiError("Você não pode denunciar a sua própria build.", 400);
      targetId = build.id;
    } else {
      const target = (await getUserById(db, targetIdRaw)) || (await getUserByNick(db, targetIdRaw));
      if (!target) throw new ApiError("Jogador não encontrado.", 404);
      if (target.id === user.id) throw new ApiError("Você não pode denunciar a si mesmo.", 400);
      targetId = target.id;
    }

    const existing = await db.prepare(
      "SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status = 'open'",
    ).bind(user.id, targetType, targetId).first();
    if (existing) return fail("Você já denunciou este conteúdo e a denúncia ainda está aberta.", 409);

    const id = uuid();
    const now = nowSec();
    await db.prepare(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?)`,
    ).bind(id, user.id, targetType, targetId, reason, now).run();

    return json({
      report: { id, target_type: targetType, target_id: targetId, reason, status: "open", created_at: now },
    }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
