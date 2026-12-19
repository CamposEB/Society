// GET /api/mod/queue — fila de moderação (mod/admin/dev)
import { json, errorResponse, ApiError } from "../../_lib/respond.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, getUserById } from "../../_lib/db.js";
import { BUILD_SELECT, serializeBuild, getBuildRow } from "../../_lib/builds.js";
import { serializeShopItem } from "../../_lib/profile.js";
import { META_SELECT, serializeMetaEntry } from "../../_lib/meta.js";
import { serializeTournament } from "../../_lib/tournaments.js";
import { serializeStreamer } from "../../_lib/streamers.js";

const STREAMER_SELECT = `SELECT sa.*, u.nick, u.display_name, u.avatar_url, u.avatar_r2_key, u.avatar_focal_x, u.avatar_focal_y, u.avatar_zoom
  FROM streamer_applications sa JOIN users u ON u.id = sa.user_id`;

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

    const { results: shopItems } = await db.prepare(
      "SELECT * FROM shop_items ORDER BY sort_order ASC, name ASC LIMIT 200",
    ).all();

    const { results: pendingStreamers } = await db.prepare(
      `${STREAMER_SELECT} WHERE sa.status = 'pending' ORDER BY sa.created_at ASC LIMIT 100`
    ).all();

    const { results: pendingMeta } = await db.prepare(
      `${META_SELECT} WHERE m.status = 'pending' ORDER BY m.created_at ASC LIMIT 50`,
    ).all();

    const { results: tournaments } = await db.prepare(
      `SELECT t.*, (SELECT COUNT(*) FROM tournament_entries e
                     WHERE e.tournament_id = t.id AND e.status = 'registered') AS entries_count
         FROM tournaments t ORDER BY t.created_at DESC LIMIT 50`,
    ).all();

    const { results: quizQuestions } = await db.prepare(
      "SELECT * FROM quiz_questions ORDER BY created_at DESC LIMIT 100",
    ).all();

    return json({
      pending_builds: (pending || []).map((row) => serializeBuild(row)),
      open_reports: openReports,
      pending_meta: (pendingMeta || []).map((row) => serializeMetaEntry(row)),
      tournaments: (tournaments || []).map((row) => serializeTournament(row, { entriesCount: row.entries_count })),
      quiz_questions: (quizQuestions || []).map((q) => ({
        id: q.id,
        question: q.question,
        options: (() => { try { return JSON.parse(q.options_json || "[]"); } catch { return []; } })(),
        correct_index: Number(q.correct_index),
        explanation: q.explanation ?? null,
        category: q.category ?? null,
        active: Number(q.active) === 1,
      })),
      pending_streamers: (pendingStreamers || []).map((row) => serializeStreamer(row)),
      shop_items: (shopItems || []).map((row) => serializeShopItem(row)),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
