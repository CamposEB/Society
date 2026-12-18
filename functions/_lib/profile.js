// Estatísticas públicas do perfil e cosméticos equipados, calculados do banco.
import { effectiveStatus } from "./db.js";
import { parseFavoriteHeroes } from "./validate.js";
import { isModOrAbove } from "./session.js";

export const COSMETIC_SLOTS = ["frame", "banner", "title", "badge"];

export function serializeShopItem(row, { owned = false, equipped = false } = {}) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? null,
    slot: row.slot,
    price_coins: Number(row.price_coins || 0),
    css_class: row.css_class ?? null,
    active: Number(row.active ?? 1) === 1,
    sort_order: Number(row.sort_order || 0),
    owned: Boolean(owned),
    equipped: Boolean(equipped),
  };
}

export async function cosmeticsForUser(db, user) {
  const equippedIds = {
    frame: user.equipped_frame || null,
    banner: user.equipped_banner || null,
    title: user.equipped_title || null,
    badge: user.equipped_badge || null,
  };
  const out = { frame: null, banner: null, title: null, badge: null };
  const ids = Object.values(equippedIds).filter(Boolean);
  if (!ids.length) return out;
  const placeholders = ids.map(() => "?").join(", ");
  const { results } = await db.prepare(
    `SELECT * FROM shop_items WHERE id IN (${placeholders})`,
  ).bind(...ids).all();
  const byId = new Map((results || []).map((r) => [r.id, r]));
  for (const slot of COSMETIC_SLOTS) {
    const id = equippedIds[slot];
    if (id && byId.has(id)) out[slot] = serializeShopItem(byId.get(id), { owned: true, equipped: true });
  }
  return out;
}

function quizStreaks(datesDesc) {
  if (!datesDesc.length) return { current: 0, best: 0 };
  const dayMs = 86400000;
  const toMs = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  let best = 1;
  let run = 1;
  for (let i = 1; i < datesDesc.length; i += 1) {
    if (toMs(datesDesc[i - 1]) - toMs(datesDesc[i]) === dayMs) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 1;
    }
  }
  return { current: run, best };
}

export async function userStats(db, userId) {
  const builds = await db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS approved,
            COALESCE(SUM(CASE WHEN status = 'approved' THEN likes_count ELSE 0 END), 0) AS likes_received
       FROM builds WHERE author_id = ?`,
  ).bind(userId).first();

  const quizBest = await db.prepare(
    `SELECT MAX(score) AS best, COUNT(*) AS answered
       FROM quiz_attempts WHERE user_id = ? AND finished_at IS NOT NULL`,
  ).bind(userId).first();

  const { results: quizDates } = await db.prepare(
    `SELECT quiz_date FROM quiz_attempts
      WHERE user_id = ? AND finished_at IS NOT NULL ORDER BY quiz_date DESC LIMIT 366`,
  ).bind(userId).all();
  const streaks = quizStreaks((quizDates || []).map((r) => r.quiz_date));

  const won = await db.prepare(
    "SELECT COUNT(*) AS n FROM tournaments WHERE champion_id = ?",
  ).bind(userId).first();
  const joined = await db.prepare(
    "SELECT COUNT(*) AS n FROM tournament_entries WHERE user_id = ? AND status != 'withdrawn'",
  ).bind(userId).first();

  return {
    builds_approved: Number(builds?.approved || 0),
    likes_received: Number(builds?.likes_received || 0),
    quiz_best_score: quizBest?.best == null ? null : Number(quizBest.best),
    quiz_days_answered: Number(quizBest?.answered || 0),
    quiz_best_streak: streaks.best,
    quiz_current_streak: streaks.current,
    tournaments_won: Number(won?.n || 0),
    tournaments_joined: Number(joined?.n || 0),
  };
}

// Perfil público: nunca inclui email nem saldo de moedas.
// Privacidade: visibility=private esconde os detalhes de quem não é o dono
// nem mod+; show_stats=0 oculta as estatísticas do público.
export function publicProfile(user, stats, cosmetics, viewer = null) {
  const isSelf = Boolean(viewer && viewer.id === user.id);
  const canSeeDetails = isSelf || isModOrAbove(viewer || {}) ||
    (user.visibility ?? "public") !== "private";
  const hideStats = !canSeeDetails ||
    (!isSelf && !isModOrAbove(viewer || {}) && Number(user.show_stats ?? 1) !== 1);
  const favorites = parseFavoriteHeroes(user);
  return {
    id: user.id,
    nick: user.nick,
    display_name: user.display_name,
    avatar_url: user.avatar_url ?? null,
    banner_url: canSeeDetails ? (user.banner_url ?? null) : null,
    role: user.role,
    rank: canSeeDetails ? (user.rank ?? null) : null,
    lane: canSeeDetails ? (user.lane ?? null) : null,
    main_hero: canSeeDetails ? (user.main_hero ?? null) : null,
    favorite_heroes: canSeeDetails ? favorites : [],
    game_id: canSeeDetails ? (user.game_id ?? null) : null,
    bio: canSeeDetails ? (user.bio ?? null) : null,
    profile_frame: user.profile_frame ?? null,
    profile_theme: user.profile_theme ?? null,
    profile_accent: user.profile_accent ?? null,
    profile_title: canSeeDetails ? (user.profile_title ?? null) : null,
    avatar_shape: user.avatar_shape ?? "round",
    name_color: user.name_color ?? "default",
    visibility: user.visibility ?? "public",
    is_private: (user.visibility ?? "public") === "private",
    details_hidden: !canSeeDetails,
    show_stats: Number(user.show_stats ?? 1) === 1,
    show_activity: Number(user.show_activity ?? 1) === 1,
    stream_url: canSeeDetails ? (user.stream_url ?? null) : null,
    stars: canSeeDetails && user.stars != null ? Number(user.stars) : null,
    status: effectiveStatus(user),
    created_at: user.created_at,
    cosmetics,
    stats: hideStats ? null : stats,
  };
}
