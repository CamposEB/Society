import { json, fail, errorResponse } from "../_lib/respond.js";
import { getSessionUser, publicUser } from "../_lib/session.js";
import { requireDb } from "../_lib/db.js";
import { isApprovedStreamer } from "../_lib/streamers.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const session = await getSessionUser(db, context.request);
    if (!session) return fail("Você precisa entrar para continuar.", 401);
    const user = { ...session.user, is_streamer: await isApprovedStreamer(db, session.user.id) };
    return json({ user: publicUser(user) });
  } catch (e) {
    return errorResponse(e);
  }
}
