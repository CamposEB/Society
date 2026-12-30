import { json, errorResponse } from "../_lib/respond.js";
import { requireDb } from "../_lib/db.js";
import { getCopaConfig, copaSpots } from "../_lib/copa-config.js";

// GET /api/copa — vagas atuais da Copa do Infinito (público).
export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    return json(copaSpots(await getCopaConfig(db)));
  } catch (e) {
    return errorResponse(e);
  }
}
