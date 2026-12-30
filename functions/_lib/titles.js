import { nowSec } from "./db.js";

// Títulos de conquista: automáticos pelo histórico já registrado, sem moeda.
export const ACHIEVEMENT_TITLES = [
  { key: "primeira_vitoria", label: "Primeira vitória", total: 1, unit: "vitória em personalizada" },
  { key: "veterano", label: "Veterano da Society", total: 10, unit: "personalizadas jogadas" },
  { key: "imparavel", label: "Imparável", total: 5, unit: "vitórias seguidas" },
  { key: "mvp_casa", label: "MVP da casa", total: 5, unit: "MVPs" },
  { key: "mestre_builds", label: "Mestre das builds", total: 3, unit: "builds aprovadas" },
  { key: "cerebro_quiz", label: "Cérebro do quiz", total: 7, unit: "dias de quiz perfeito" },
  { key: "elite", label: "Elite", total: 1200, unit: "de MMR" },
  { key: "fundador", label: "Fundador", total: 1, unit: "concessão da equipe", manual: true },
];
export const TITLE_LABELS = Object.fromEntries(ACHIEVEMENT_TITLES.map(t => [t.key, t.label]));
export const ELITE_RATING = 1200; // faixa Diamante (band() em draft.js)

// Texto exibido sob o nome: conquista equipada > título personalizado antigo.
// equipped_achievement NULL preserva o legado; "none" esconde os dois.
export function displayTitleLabel(user, cosmeticTitleName = null) {
  const eq = user?.equipped_achievement;
  if (eq === "none") return null;
  if (eq && TITLE_LABELS[eq]) return TITLE_LABELS[eq];
  return user?.profile_title || cosmeticTitleName || null;
}

// Avalia desbloqueios pelo histórico (concede os automáticos se grant=true)
// e devolve catálogo com progresso real + títulos recém-desbloqueados.
export async function evaluateTitles(db, userId, { grant = true } = {}) {
  const titles = ACHIEVEMENT_TITLES.map(t => ({ ...t, unlocked: false, current: 0 }));
  if (!db || !userId) return { titles, newly: [] };

  let granted = new Set();
  try {
    const { results } = await db.prepare("SELECT title_key FROM user_titles WHERE user_id=?").bind(userId).all();
    granted = new Set((results || []).map(r => r.title_key));
  } catch { /* pré-migration 0011: sem concessões */ }

  let games = 0, wins = 0, mvps = 0, rating = 0, builds = 0, quizDays = 0, bestStreak = 0;
  try {
    const s = await db.prepare("SELECT games,wins,mvps,rating FROM custom_standings WHERE user_id=?").bind(userId).first();
    games = Number(s?.games || 0); wins = Number(s?.wins || 0);
    mvps = Number(s?.mvps || 0); rating = Number(s?.rating || 0);
  } catch { /* sem standings ainda */ }
  try {
    const b = await db.prepare("SELECT COUNT(*) AS n FROM builds WHERE author_id=? AND status='approved'").bind(userId).first();
    builds = Number(b?.n || 0);
  } catch { /* sem builds */ }
  try {
    const q = await db.prepare("SELECT COUNT(DISTINCT quiz_date) AS n FROM quiz_attempts WHERE user_id=? AND score=5").bind(userId).first();
    quizDays = Number(q?.n || 0);
  } catch { /* sem quiz */ }
  try {
    const { results } = await db.prepare(
      `SELECT cm.roster, cm.result FROM custom_matches cm, json_each(cm.roster) p
        WHERE cm.state='validated' AND json_extract(p.value,'$.id')=?
        ORDER BY cm.reviewed_at ASC, cm.created_at ASC`
    ).bind(userId).all();
    let streak = 0;
    for (const row of results || []) {
      const roster = JSON.parse(row.roster || "[]");
      const result = JSON.parse(row.result || "{}");
      const me = roster.find(p => p.id === userId);
      if (!me) continue;
      const won = me.team === result.winner && !(result.left || []).includes(userId);
      streak = won ? streak + 1 : 0;
      if (streak > bestStreak) bestStreak = streak;
    }
  } catch { /* sem partidas validadas */ }

  const progress = {
    primeira_vitoria: wins,
    veterano: games,
    imparavel: bestStreak,
    mvp_casa: mvps,
    mestre_builds: builds,
    cerebro_quiz: quizDays,
    elite: rating,
    fundador: granted.has("fundador") ? 1 : 0,
  };
  for (const t of titles) {
    t.current = Math.min(progress[t.key] || 0, t.total);
    t.unlocked = granted.has(t.key) || (!t.manual && (progress[t.key] || 0) >= t.total);
  }

  const newly = [];
  if (grant) {
    const now = nowSec();
    for (const t of titles) {
      if (t.unlocked && !granted.has(t.key) && !t.manual) {
        try {
          await db.prepare("INSERT OR IGNORE INTO user_titles(user_id,title_key,granted_at) VALUES(?,?,?)")
            .bind(userId, t.key, now).run();
          newly.push(t.label);
        } catch { /* pré-migration: desbloqueio fica para a próxima leitura */ }
      }
    }
  }
  return { titles, newly };
}

// Anexa title_label (conquista equipada ou legado) a objetos com id de usuário.
// Best-effort: sem a migration 0011, tudo fica null e nada quebra.
export async function attachTitleLabels(db, subjects, getId, setLabel = (s, l) => { s.title_label = l; }) {
  const list = (subjects || []).filter(Boolean);
  for (const s of list) setLabel(s, null);
  try {
    const ids = [...new Set(list.map(getId).filter(Boolean))];
    if (!db || !ids.length) return list;
    const { results } = await db.prepare(
      `SELECT id,equipped_achievement,profile_title FROM users WHERE id IN (${ids.map(() => "?").join(",")})`
    ).bind(...ids).all();
    const byId = new Map((results || []).map(u => [u.id, displayTitleLabel(u)]));
    for (const s of list) setLabel(s, byId.get(getId(s)) || null);
  } catch { /* pré-migration 0011 */ }
  return list;
}
