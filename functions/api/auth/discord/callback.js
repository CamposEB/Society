// GET /api/auth/discord/callback — troca o code e cria a sessão.
import { handleOAuthCallback } from "../../../_lib/oauth.js";

export async function onRequestGet(context) {
  return handleOAuthCallback(context, "discord");
}
