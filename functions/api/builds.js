// GET  /api/builds?hero=&lane=&sort=likes|recent&page= — só aprovadas
// POST /api/builds — cria build (pending para autor novo; ver _lib/builds.js)
import { json, fail, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../_lib/respond.js";
import { reward } from "../_lib/coins.js";
import { text, validateLane, validateBuildFields, pageParam } from "../_lib/validate.js";
import { canonicalHeroName } from "../_lib/catalog.js";
import { getSessionUser, requireUser, requireNickDefined, requireNotMuted } from "../_lib/session.js";
import { rateLimitHit } from "../_lib/ratelimit.js";
import { requireDb, nowSec, uuid } from "../_lib/db.js";
import {
  BUILD_SELECT, serializeBuild, votesFor, shouldAutoApprove, attachTitleLabels,
} from "../_lib/builds.js";

const PAGE_SIZE = 20;

function escapeLike(s) {
  return String(s).replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

export async function onRequestGet(context) {
  try {
    const db = requireDb(context.env);
    const url = new URL(context.request.url);
    const heroRaw = text(url.searchParams.get("hero") || "", { field: "Herói", max: 60 });
    const laneRaw = url.searchParams.get("lane") || "";
    const lane = laneRaw ? validateLane(laneRaw) : null;
    const sort = url.searchParams.get("sort") || "likes";
    if (!["likes", "recent"].includes(sort)) throw new ApiError("Ordenação inválida. Use likes ou recent.");
    const page = pageParam(context.request.url);

    const where = ["b.status = 'approved'"];
    const binds = [];
    if (heroRaw) {
      const canonical = canonicalHeroName(heroRaw);
      if (canonical) {
        where.push("b.hero = ?");
        binds.push(canonical);
      } else {
        where.push("lower(b.hero) LIKE lower(?) ESCAPE '\\'");
        binds.push(`%${escapeLike(heroRaw)}%`);
      }
    }
    if (lane) {
      where.push("b.lane = ?");
      binds.push(lane);
    }
    const order = sort === "recent"
      ? "b.created_at DESC, b.likes_count DESC"
      : "featured_until DESC, b.likes_count DESC, b.created_at DESC";
    const offset = (page - 1) * PAGE_SIZE;

    const { results } = await db.prepare(
      `${BUILD_SELECT} WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ).bind(...binds, PAGE_SIZE, offset).all();

    const session = await getSessionUser(db, context.request);
    const { votes, supportsNegative } = await votesFor(db, session?.user?.id, (results || []).map((r) => r.id));
    await attachTitleLabels(db, results || [], (r) => r.author_id, (r, l) => { r.author_achievement_label = l; });
    const builds = (results || []).map((row) => serializeBuild(row, { vote: votes.get(row.id), voteSupport: supportsNegative }));
    return json({ builds, page, page_size: PAGE_SIZE, sort, lane });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    requireNickDefined(user);
    requireNotMuted(user);

    const rlKey = `build-write:${user.id}`;
    const rl = await rateLimitHit(db, rlKey, { limit: 10, windowSec: 3600 });
    if (!rl.ok) return fail("Você publicou muitas builds neste período. Aguarde um pouco.", 429);

    const body = await parseJsonBody(context.request);
    const fields = validateBuildFields(body);
    const now = nowSec();
    const id = uuid();
    const status = (await shouldAutoApprove(db, user)) ? "approved" : "pending";

    await db.batch([db.prepare(
      `INSERT INTO builds (id, author_id, hero, lane, items_json, emblem, spell, patch, notes,
                           status, likes_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).bind(
      id, user.id, fields.hero, fields.lane, JSON.stringify(fields.items),
      fields.emblem, fields.spell, fields.patch, fields.notes, status, now, now,
    ), ...(status === "approved" ? reward(db, user.id, "build_approved", id, now) : [])]);

    const row = await db.prepare(
      `${BUILD_SELECT} WHERE b.id = ?`,
    ).bind(id).first();
    if (row) await attachTitleLabels(db, [row], (r) => r.author_id, (r, l) => { r.author_achievement_label = l; });
    return json({ build: serializeBuild(row) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
