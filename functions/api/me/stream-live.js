import { ApiError, assertSameOrigin, errorResponse, json, parseJsonBody } from "../../_lib/respond.js";
import { requireDb, nowSec } from "../../_lib/db.js";
import { requireUser, requireNickDefined, requireNotMuted } from "../../_lib/session.js";
import { isApprovedStreamer, validateStreamerUrl } from "../../_lib/streamers.js";
import { platformForStreamUrl } from "../../_lib/stream-live.js";

// Liga/desliga o "ao vivo" manual do perfil (a detecção automática por
// plataforma, quando existe, marca ao vivo mesmo com este desligado).
export async function onRequestPost({ request, env }) {
  try {
    assertSameOrigin(request);
    const db = requireDb(env);
    const { user } = await requireUser(db, request);
    requireNickDefined(user);
    requireNotMuted(user);
    if (!(await isApprovedStreamer(db, user.id)))
      throw new ApiError("Apenas streamers parceiros aprovados podem marcar ao vivo.", 403);
    const { live } = await parseJsonBody(request);
    if (typeof live !== "boolean") throw new ApiError("Informe live true ou false.", 400);
    if (!live) {
      await db.prepare("UPDATE users SET stream_live=0, stream_live_url=NULL, stream_live_at=NULL WHERE id=?").bind(user.id).run();
      return json({ live: false, live_url: null });
    }
    const channel = user.stream_url;
    const platform = channel ? platformForStreamUrl(channel) : null;
    if (!channel || !platform)
      throw new ApiError("Cadastre o link do canal no perfil antes de entrar ao vivo.", 400);
    let url;
    if (platform === "kick") {
      const parsed = new URL(channel);
      if (parsed.protocol !== "https:" || !parsed.hostname.toLowerCase().endsWith("kick.com"))
        throw new ApiError("Link de canal inválido para a Kick.", 400);
      url = parsed.toString();
    } else {
      url = validateStreamerUrl(channel, platform);
    }
    const now = nowSec();
    await db.prepare("UPDATE users SET stream_live=1, stream_live_url=?, stream_live_at=? WHERE id=?")
      .bind(url, now, user.id).run();
    return json({ live: true, live_url: url });
  } catch (e) {
    return errorResponse(e);
  }
}
