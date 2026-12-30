import { json, fail, errorResponse } from "../_lib/respond.js";
import { getSessionUser, publicUser } from "../_lib/session.js";
import { requireDb } from "../_lib/db.js";
import { isApprovedStreamer } from "../_lib/streamers.js";
import { evaluateTitles } from "../_lib/titles.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const session = await getSessionUser(db, context.request);
    if (!session) return fail("Você precisa entrar para continuar.", 401);
    const user = { ...session.user, is_streamer: await isApprovedStreamer(db, session.user.id) };
    const titlesInfo = await evaluateTitles(db, user.id).catch(() => null);
    return json({ user: publicUser(user), titles: titlesInfo?.titles || null, new_titles: titlesInfo?.newly || [] });
  } catch (e) {
    return errorResponse(e);
  }
}
