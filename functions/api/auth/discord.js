// GET /api/auth/discord — redireciona para o OAuth do Discord.
import { handleOAuthStart } from "../../_lib/oauth.js";

export async function onRequestGet(context) {
  return handleOAuthStart(context, "discord");
}
