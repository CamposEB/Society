import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { requireDb, nowSec, uuid } from "../../_lib/db.js";
import { requireUser, requireNickDefined } from "../../_lib/session.js";
import { validateStreamerApplication, serializeStreamer } from "../../_lib/streamers.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const { results } = await db.prepare(
      `SELECT sa.*, u.nick, u.display_name, u.avatar_url, u.avatar_r2_key, u.avatar_focal_x, u.avatar_focal_y, u.avatar_zoom
         FROM streamer_applications sa JOIN users u ON u.id = sa.user_id
        WHERE sa.user_id = ? ORDER BY sa.created_at DESC LIMIT 5`
    ).bind(user.id).all();
    return json({ applications: (results || []).map(serializeStreamer) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);
    if (user.status === "banned") throw new ApiError("Conta suspensa.", 403);
    const body = await parseJsonBody(context.request);
    const data = validateStreamerApplication(body);
    const existing = await db.prepare(
      "SELECT id FROM streamer_applications WHERE user_id = ? AND status = 'pending' LIMIT 1"
    ).bind(user.id).first();
    if (existing) throw new ApiError("Voc? j? tem uma solicita??o pendente. Aguarde a an?lise da modera??o.", 409);
    const id = uuid();
    const now = nowSec();
    await db.prepare(
      `INSERT INTO streamer_applications
       (id, user_id, platform, channel_name, channel_url, lane, main_hero, schedule, status, featured_priority, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, ?)`
    ).bind(id, user.id, data.platform, data.channel_name, data.channel_url, data.lane, data.main_hero, data.schedule, now).run();
    const row = await db.prepare(
      `SELECT sa.*, u.nick, u.display_name, u.avatar_url, u.avatar_r2_key, u.avatar_focal_x, u.avatar_focal_y, u.avatar_zoom
         FROM streamer_applications sa JOIN users u ON u.id = sa.user_id WHERE sa.id = ?`
    ).bind(id).first();
    return json({ application: serializeStreamer(row) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
