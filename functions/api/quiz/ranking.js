// GET /api/quiz/ranking?period=day|week|all — ranking público do quiz.
import { json, errorResponse, ApiError } from "../../_lib/respond.js";
import { requireDb } from "../../_lib/db.js";
import { quizRanking } from "../../_lib/quiz.js";

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const period = new URL(context.request.url).searchParams.get("period") || "day";
    if (!["day", "week", "all"].includes(period)) {
      throw new ApiError("Período inválido. Use day, week ou all.");
    }
    return json({ period, ranking: await quizRanking(db, period) });
  } catch (e) {
    return errorResponse(e);
  }
}
