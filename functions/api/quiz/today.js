// GET /api/quiz/today — quiz do dia sem gabarito (ou meu resultado).
import { json, errorResponse } from "../../_lib/respond.js";
import { requireUser } from "../../_lib/session.js";
import { requireDb } from "../../_lib/db.js";
import { getTodayQuiz } from "../../_lib/quiz.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    return json(await getTodayQuiz(db, user.id));
  } catch (e) {
    return errorResponse(e);
  }
}
