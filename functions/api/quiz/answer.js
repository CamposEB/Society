// POST /api/quiz/answer — respostas uma única vez; correção no servidor.
import { json, errorResponse, parseJsonBody, assertSameOrigin } from "../../_lib/respond.js";
import { requireUser } from "../../_lib/session.js";
import { rateLimitHit } from "../../_lib/ratelimit.js";
import { ApiError } from "../../_lib/respond.js";
import { requireDb } from "../../_lib/db.js";
import { answerTodayQuiz } from "../../_lib/quiz.js";

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    const rl = await rateLimitHit(db, `quiz-answer:${user.id}`, { limit: 10, windowSec: 3600 });
    if (!rl.ok) throw new ApiError("Muitas tentativas. Aguarde um pouco.", 429);
    const body = await parseJsonBody(context.request, 8192);
    return json(await answerTodayQuiz(db, user, body));
  } catch (e) {
    return errorResponse(e);
  }
}
