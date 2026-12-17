// GET /api/mod/queue — fila de moderação (mod/admin/dev)
import { json, errorResponse, ApiError } from "../../_lib/respond.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, getUserById } from "../../_lib/db.js";
import { BUILD_SELECT, serializeBuild, getBuildRow } from "../../_lib/builds.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para ver a fila de moderação.", 403);

    const { results: pending } = await db.prepare(
      `${BUILD_SELECT} WHERE b.status = 'pending' ORDER BY b.created_at ASC LIMIT 50`,
    ).all();

    const { results: reports } = await db.prepare(
      `SELECT r.*, u.nick AS reporter_nick
         FROM reports r JOIN users u ON u.id = r.reporter_id
        WHERE r.status = 'open' ORDER BY r.created_at ASC LIMIT 50`,
    ).all();

    const openReports = [];
    for (const report of reports || []) {
      let target = null;
      if (report.target_type === "build") {
        const build = await getBuildRow(db, report.target_id);
        target = build ? { id: build.id, hero: build.hero, status: build.status, author_nick: build.author_nick } : null;
      } else {
        const targetUser = await getUserById(db, report.target_id);
        target = targetUser ? { id: targetUser.id, nick: targetUser.nick, role: targetUser.role, status: targetUser.status } : null;
      }
      openReports.push({
        id: report.id,
        reporter: { id: report.reporter_id, nick: report.reporter_nick },
        target_type: report.target_type,
        target,
        reason: report.reason,
        created_at: Number(report.created_at),
      });
    }

    return json({
      pending_builds: (pending || []).map((row) => serializeBuild(row)),
      open_reports: openReports,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
