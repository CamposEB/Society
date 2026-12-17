// GET /api/auth/google — redireciona para o OAuth do Google.
import { handleOAuthStart } from "../../_lib/oauth.js";

export async function onRequestGet(context) {
  return handleOAuthStart(context, "google");
}
