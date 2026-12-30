import { json, errorResponse } from "../../_lib/respond.js";
import { requireDb } from "../../_lib/db.js";
import { serializeStreamer } from "../../_lib/streamers.js";
import { detectLive, liveDetectionConfigured } from "../../_lib/stream-live.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { results } = await db.prepare(
      `SELECT sa.*, u.nick, u.display_name, u.avatar_url, u.avatar_r2_key, u.avatar_focal_x, u.avatar_focal_y, u.avatar_zoom, u.stream_live, u.stream_live_url
         FROM streamer_applications sa
         JOIN users u ON u.id = sa.user_id
        WHERE sa.status = 'approved' AND u.status != 'banned' AND COALESCE(u.needs_nick, 0) = 0
        LIMIT 100`
    ).all();
    const streamers = await Promise.all((results || []).map(async (row) => {
      const manual = Boolean(row.stream_live);
      const auto = manual ? null : await detectLive(context.env, row).catch(() => null);
      return serializeStreamer(row, {
        live: manual || Boolean(auto?.live),
        source: manual ? "manual" : (auto?.live ? "auto" : null),
        url: manual ? (row.stream_live_url || row.channel_url) : (auto?.live ? auto.url : null),
        title: auto?.title || null,
        viewers: auto?.viewers ?? null,
        thumbnail: auto?.thumbnail || null,
      });
    }));
    streamers.sort((a, b) => (Number(b.live) - Number(a.live))
      || (b.featured_priority - a.featured_priority)
      || ((b.reviewed_at || 0) - (a.reviewed_at || 0))
      || ((b.created_at || 0) - (a.created_at || 0)));
    return json({ streamers, live_detection: liveDetectionConfigured(context.env) });
  } catch (e) {
    return errorResponse(e);
  }
}
