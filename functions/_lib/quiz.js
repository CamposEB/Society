// Quiz diário: sorteio estável por usuário/dia (registrado na tentativa),
// gabarito só no servidor.
import { ApiError } from "./respond.js";
import { nowSec, uuid } from "./db.js";
import { reward, todaySp, spDateDaysAgo } from "./coins.js";
import { sha256Hex } from "./password.js";
import { mediaUrlForKey } from "./session.js";

export const QUIZ_QUESTIONS_PER_DAY = 5;
export const QUIZ_CATEGORIES = ["herois", "itens", "rotas", "geral"];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function pickQuestions(db, userId, date) {
  const { results } = await db.prepare(
    "SELECT * FROM quiz_questions WHERE active = 1 ORDER BY created_at ASC, id ASC",
  ).all();
  const pool = results || [];
  if (!pool.length) return [];
  const hash = await sha256Hex(`${userId}:${date}`);
  const rand = mulberry32(parseInt(hash.slice(0, 8), 16));
  const shuffled = pool.slice();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, Math.min(QUIZ_QUESTIONS_PER_DAY, shuffled.length));
}

export function parseOptions(row) {
  try {
    const parsed = JSON.parse(row.options_json || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function publicQuestion(row) {
  // NUNCA inclui correct_index.
  return {
    id: row.id,
    question: row.question,
    options: parseOptions(row),
    category: row.category ?? null,
  };
}

export async function getAttempt(db, userId, date) {
  return db.prepare(
    "SELECT * FROM quiz_attempts WHERE user_id = ? AND quiz_date = ?",
  ).bind(userId, date).first();
}

async function loadQuestionsByIds(db, ids) {
  const byId = new Map();
  if (!ids.length) return byId;
  const placeholders = ids.map(() => "?").join(", ");
  const { results } = await db.prepare(
    `SELECT * FROM quiz_questions WHERE id IN (${placeholders})`,
  ).bind(...ids).all();
  for (const row of results || []) byId.set(row.id, row);
  return byId;
}

function resultDetails(rowsInOrder, answers) {
  return rowsInOrder.map((row, i) => ({
    question_id: row.id,
    question: row.question,
    options: parseOptions(row),
    category: row.category ?? null,
    selected_index: answers[i],
    correct_index: Number(row.correct_index),
    correct: answers[i] === Number(row.correct_index),
    explanation: row.explanation ?? null,
  }));
}

// Garante a tentativa de hoje (cria sorteando se preciso) e devolve o estado.
export async function getTodayQuiz(db, userId, nowMs = Date.now()) {
  const date = todaySp(nowMs);
  let attempt = await getAttempt(db, userId, date);
  if (!attempt) {
    const picked = await pickQuestions(db, userId, date);
    if (!picked.length) {
      throw new ApiError("O quiz do dia ainda não foi configurado. Volte mais tarde!", 503);
    }
    const id = uuid();
    const now = nowSec();
    try {
      await db.prepare(
        `INSERT INTO quiz_attempts (id, user_id, quiz_date, question_ids_json, coins_awarded, started_at)
         VALUES (?, ?, ?, ?, 0, ?)`,
      ).bind(id, userId, date, JSON.stringify(picked.map((q) => q.id)), now).run();
    } catch (e) {
      // Corrida entre duas abas: a UNIQUE(user_id, quiz_date) resolve.
      if (!String(e?.message || "").includes("UNIQUE")) throw e;
    }
    attempt = await getAttempt(db, userId, date);
    if (!attempt) throw new ApiError("Não foi possível abrir o quiz de hoje. Tente de novo.", 503);
  }

  const ids = JSON.parse(attempt.question_ids_json || "[]");
  const byId = await loadQuestionsByIds(db, ids);
  const rowsInOrder = ids.map((id) => byId.get(id)).filter(Boolean);

  if (attempt.finished_at) {
    const answers = JSON.parse(attempt.answers_json || "[]");
    return {
      date,
      answered: true,
      score: Number(attempt.score || 0),
      total: rowsInOrder.length,
      coins_awarded: Number(attempt.coins_awarded || 0),
      results: resultDetails(rowsInOrder, answers),
    };
  }
  return {
    date,
    answered: false,
    total: rowsInOrder.length,
    questions: rowsInOrder.map(publicQuestion),
  };
}

export function normalizeAnswers(body, questionsCount) {
  const raw = body?.answers;
  let answers = null;
  if (Array.isArray(raw)) answers = raw;
  else if (raw && typeof raw === "object") answers = Object.values(raw);
  if (!answers || answers.length !== questionsCount) {
    throw new ApiError("Envie uma resposta para cada pergunta do quiz.");
  }
  return answers.map((value) => {
    const n = Number(value);
    if (!Number.isInteger(n)) throw new ApiError("Resposta inválida no quiz.");
    return n;
  });
}

// Corrige no servidor e grava.
export async function answerTodayQuiz(db, user, body) {
  const date = todaySp();
  const quiz = await getTodayQuiz(db, user.id);
  if (quiz.answered) {
    throw new ApiError("Você já respondeu o quiz de hoje. Amanhã tem mais!", 409);
  }
  const attempt = await getAttempt(db, user.id, date);
  const ids = JSON.parse(attempt.question_ids_json || "[]");
  const byId = await loadQuestionsByIds(db, ids);
  const rowsInOrder = ids.map((id) => byId.get(id)).filter(Boolean);
  const answers = normalizeAnswers(body, rowsInOrder.length);
  answers.forEach((answer, i) => {
    const options = parseOptions(rowsInOrder[i]);
    if (answer < 0 || answer >= options.length) throw new ApiError("Resposta inválida no quiz.");
  });

  const details = resultDetails(rowsInOrder, answers);
  const score = details.filter((d) => d.correct).length;
  const now = nowSec();
  const statements = [db.prepare(
    `UPDATE quiz_attempts SET answers_json=?,score=?,finished_at=? WHERE id=? AND finished_at IS NULL`
  ).bind(JSON.stringify(answers), score, now, attempt.id)];
  if (score === QUIZ_QUESTIONS_PER_DAY) {
    statements.push(...reward(db, user.id, "quiz", attempt.id, now,
      "EXISTS(SELECT 1 FROM quiz_attempts WHERE id=? AND score=?)", [attempt.id, score]));
    statements.push(db.prepare(`UPDATE quiz_attempts SET coins_awarded=COALESCE(
      (SELECT amount FROM coin_ledger WHERE reason='quiz' AND user_id=? AND source_id=?),0)
      WHERE id=?`).bind(user.id,attempt.id,attempt.id));
  }
  const [saved] = await db.batch(statements);
  if (!saved.meta.changes) throw new ApiError("Quiz já respondido.",409);
  const granted = (await getAttempt(db,user.id,date)).coins_awarded;

  return {
    date,
    answered: true,
    score,
    total: rowsInOrder.length,
    coins_awarded: granted,
    results: details,
  };
}

export async function quizRanking(db, period) {
  const date = todaySp();
  let where;
  const binds = [];
  if (period === "week") {
    where = "qa.quiz_date >= ?";
    binds.push(spDateDaysAgo(6));
  } else if (period !== "all") {
    where = "qa.quiz_date = ?";
    binds.push(date);
  }
  const whereClause = where ? `WHERE ${where} AND` : "WHERE";
  const { results } = await db.prepare(
    `SELECT u.nick AS nick, u.display_name AS display_name, u.avatar_url AS avatar_url, u.avatar_r2_key AS avatar_r2_key,
            SUM(qa.score) AS total, MAX(qa.score) AS best,
            COUNT(*) AS days, SUM(qa.coins_awarded) AS coins
       FROM quiz_attempts qa JOIN users u ON u.id = qa.user_id
       ${whereClause} qa.finished_at IS NOT NULL
      GROUP BY qa.user_id
      ORDER BY total DESC, best DESC, u.nick ASC
      LIMIT 20`,
  ).bind(...binds).all();

  return (results || []).map((r) => ({
    nick: r.nick,
    display_name: r.display_name,
    avatar_url: mediaUrlForKey(r.avatar_r2_key) || r.avatar_url || null,
    total: Number(r.total || 0),
    best: Number(r.best || 0),
    days: Number(r.days || 0),
    coins: Number(r.coins || 0),
  }));
}
