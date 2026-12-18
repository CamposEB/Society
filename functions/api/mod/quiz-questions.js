// POST/PATCH /api/mod/quiz-questions — banco de perguntas (mod/admin).
// POST: { question, options[2-6], correct_index, explanation?, category? }
// PATCH: { question_id, ...campos, active? }
import { json, errorResponse, parseJsonBody, assertSameOrigin, ApiError } from "../../_lib/respond.js";
import { text, optionalText } from "../../_lib/validate.js";
import { requireUser, isModOrAbove } from "../../_lib/session.js";
import { requireDb, nowSec, uuid } from "../../_lib/db.js";
import { QUIZ_CATEGORIES } from "../../_lib/quiz.js";

function validaOpcoes(v) {
  if (!Array.isArray(v) || v.length < 2 || v.length > 6) {
    throw new ApiError("Envie de 2 a 6 alternativas.");
  }
  return v.map((op) => text(op, { field: "Alternativa", max: 200, required: true }));
}

function validaCategoria(v) {
  if (v == null || v === "") return null;
  const cat = text(v, { field: "Categoria", max: 30 });
  if (!QUIZ_CATEGORIES.includes(cat)) {
    throw new ApiError("Categoria inválida. Use herois, itens, rotas ou geral.");
  }
  return cat;
}

function validaCorreta(v, total) {
  const idx = Number(v);
  if (!Number.isInteger(idx) || idx < 0 || idx >= total) {
    throw new ApiError("Índice da resposta correta inválido.");
  }
  return idx;
}

async function logMod(db, actorId, action, id) {
  await db.prepare(
    `INSERT INTO moderation_actions (id, actor_id, action, target_type, target_id, note, created_at)
     VALUES (?, ?, ?, 'quiz_question', ?, NULL, ?)`,
  ).bind(uuid(), actorId, action, id, nowSec()).run();
}

export async function onRequestPost(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para cadastrar perguntas.", 403);
    const body = await parseJsonBody(context.request);

    const question = text(body.question, { field: "Pergunta", max: 500, required: true });
    const options = validaOpcoes(body.options);
    const correct = validaCorreta(body.correct_index, options.length);
    const explanation = optionalText(body.explanation, { field: "Explicação", max: 500 });
    const category = validaCategoria(body.category);

    const id = uuid();
    await db.prepare(
      `INSERT INTO quiz_questions (id, question, options_json, correct_index, explanation, category, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
    ).bind(id, question, JSON.stringify(options), correct, explanation, category, nowSec()).run();
    await logMod(db, user.id, "quiz_question_create", id);
    return json({
      question: { id, question, options, correct_index: correct, explanation, category, active: true },
    }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function onRequestPatch(context) {
  try {
    assertSameOrigin(context.request);
    const db = requireDb(context.env);
    const { user } = await requireUser(db, context.request);
    if (!isModOrAbove(user)) throw new ApiError("Você não tem permissão para editar perguntas.", 403);
    const body = await parseJsonBody(context.request);
    const questionId = text(body.question_id, { field: "Pergunta", max: 100, required: true });
    const row = await db.prepare("SELECT * FROM quiz_questions WHERE id = ?").bind(questionId).first();
    if (!row) throw new ApiError("Pergunta não encontrada.", 404);

    const sets = [];
    const values = [];
    let options = null;
    try { options = JSON.parse(row.options_json || "[]"); } catch { options = []; }

    if ("question" in body) { sets.push("question = ?"); values.push(text(body.question, { field: "Pergunta", max: 500, required: true })); }
    if ("options" in body) {
      options = validaOpcoes(body.options);
      sets.push("options_json = ?");
      values.push(JSON.stringify(options));
    }
    if ("correct_index" in body) {
      sets.push("correct_index = ?");
      values.push(validaCorreta(body.correct_index, options.length));
    }
    if ("explanation" in body) { sets.push("explanation = ?"); values.push(optionalText(body.explanation, { field: "Explicação", max: 500 })); }
    if ("category" in body) { sets.push("category = ?"); values.push(validaCategoria(body.category)); }
    if ("active" in body) {
      if (![0, 1, true, false].includes(body.active)) throw new ApiError("Valor de ativa inválido.");
      sets.push("active = ?");
      values.push(body.active ? 1 : 0);
    }
    if (!sets.length) throw new ApiError("Envie ao menos um campo para atualizar.");
    values.push(row.id);
    await db.prepare(`UPDATE quiz_questions SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
    await logMod(db, user.id, "quiz_question_update", row.id);
    const updated = await db.prepare("SELECT * FROM quiz_questions WHERE id = ?").bind(row.id).first();
    return json({
      question: {
        id: updated.id, question: updated.question,
        options: JSON.parse(updated.options_json || "[]"),
        correct_index: Number(updated.correct_index),
        explanation: updated.explanation ?? null,
        category: updated.category ?? null,
        active: Number(updated.active) === 1,
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
