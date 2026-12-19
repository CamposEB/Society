import { json, errorResponse } from "../../_lib/respond.js";
import { requireDb } from "../../_lib/db.js";
import { serializeStreamer } from "../../_lib/streamers.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { results } = await db.prepare(
      `SELECT sa.*, u.nick, u.display_name, u.avatar_url, u.avatar_r2_key, u.avatar_focal_x, u.avatar_focal_y, u.avatar_zoom
         FROM streamer_applications sa
         JOIN users u ON u.id = sa.user_id
        WHERE sa.status = 'approved' AND u.status != 'banned' AND COALESCE(u.needs_nick, 0) = 0
        ORDER BY sa.featured_priority DESC, sa.reviewed_at DESC, sa.created_at DESC
        LIMIT 100`
    ).all();
    return json({ streamers: (results || []).map(serializeStreamer) });
  } catch (e) {
    return errorResponse(e);
  }
}
