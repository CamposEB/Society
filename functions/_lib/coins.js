// Moedas cosméticas: saldo em users.coins (cache) + ledger imutável.
// Toda movimentação passa por creditCoins/debitCoins, que gravam o ledger
// e ajustam o saldo na mesma operação (batch do D1) com idempotência.
// Moedas não têm valor em dinheiro, não são compradas nem transferidas.
import { ApiError } from "./respond.js";
import { nowSec, uuid, getUserById } from "./db.js";

// Valores iniciais de recompensa (ajuste aqui num lugar só).
export const COIN_REWARDS = {
  quizPerCorrect: 10,
  quizDailyCap: 50,
  buildApproved: 25,
  buildLikeMilestones: { 10: 15, 25: 30, 50: 60 },
  metaApproved: 15,
  // Prêmio de torneio = tournaments.prize_coins (definido na criação).
  // Vice-campeão: sem prêmio nesta fase.
  // Bônus diário de login: desativado (0) para não virar farm.
  dailyLoginBonus: 0,
};

// Teto diário total de moedas GANHAS por usuário (créditos), exceto
// admin_adjust e tournament (prêmio definido pela moderação).
export const DAILY_EARN_CAP = 200;

// --- datas no fuso America/Sao_Paulo (sem horário de verão desde 2019) ---
export function spDateString(ms = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

export function spDayStartEpoch(dateStr) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  // Meia-noite em São Paulo (UTC-3) = 03:00 UTC.
  return Math.floor(Date.UTC(y, m - 1, d, 3, 0, 0) / 1000);
}

export function todaySp(ms = Date.now()) {
  return spDateString(ms);
}

export function spDateDaysAgo(days, ms = Date.now()) {
  const today = spDateString(ms);
  const [y, m, d] = today.split("-").map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  base.setUTCDate(base.getUTCDate() - days);
  return base.toISOString().slice(0, 10);
}

export async function earnedToday(db, userId, now = nowSec()) {
  const start = spDayStartEpoch(spDateString(now * 1000));
  const row = await db.prepare(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM coin_ledger
      WHERE user_id = ? AND amount > 0 AND created_at >= ?
        AND reason NOT IN ('admin_adjust', 'tournament')`,
  ).bind(userId, start).first();
  return Number(row?.total || 0);
}

async function findByIdempotencyKey(db, key) {
  if (!key) return null;
  return db.prepare("SELECT id FROM coin_ledger WHERE idempotency_key = ?").bind(key).first();
}

function checkIdempotencyKey(key) {
  if (key == null) return null;
  const clean = String(key);
  if (!/^[A-Za-z0-9:_.\-]{3,160}$/.test(clean)) {
    throw new ApiError("Chave de idempotência inválida.");
  }
  return clean;
}

// Credita moedas. Retorna { applied, amount, balance, reason }.
// applied=false quando: chave repetida (duplicate), conta suspensa
// (banned) ou teto diário atingido (daily_cap; amount pode vir capado).
export async function creditCoins(db, userId, amount, opts = {}) {
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError("Valor de moedas inválido.");
  const key = checkIdempotencyKey(opts.idempotencyKey);
  const user = await getUserById(db, userId);
  if (!user) throw new ApiError("Usuário não encontrado.", 404);
  const balance = Number(user.coins || 0);
  if (user.status === "banned") return { applied: false, amount: 0, balance, reason: "banned" };
  if (key && await findByIdempotencyKey(db, key)) {
    return { applied: false, amount: 0, balance, reason: "duplicate" };
  }

  let granted = amount;
  let capped = false;
  if (opts.applyDailyCap !== false) {
    const earned = await earnedToday(db, userId);
    const room = Math.max(0, DAILY_EARN_CAP - earned);
    if (room <= 0) return { applied: false, amount: 0, balance, reason: "daily_cap" };
    if (granted > room) { granted = room; capped = true; }
  }

  const now = nowSec();
  const ledgerId = uuid();
  await db.batch([
    db.prepare(
      `INSERT INTO coin_ledger (id, user_id, amount, reason, source_type, source_id,
                                idempotency_key, actor_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(idempotency_key) DO NOTHING`,
    ).bind(
      ledgerId, userId, granted, opts.reason || "admin_adjust",
      opts.sourceType || null, opts.sourceId || null, key,
      opts.actorId || null, opts.note || null, now,
    ),
    db.prepare(
      `UPDATE users SET coins = coins + ? WHERE id = ?
         AND EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)`,
    ).bind(granted, userId, ledgerId),
  ]);
  return { applied: true, amount: granted, balance: balance + granted, reason: capped ? "daily_cap" : "ok", capped };
}

// Debita moedas. Sem saldo suficiente: não altera nada.
// opts.allowBanned=true permite estorno (clawback) de conta suspensa.
export async function debitCoins(db, userId, amount, opts = {}) {
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError("Valor de moedas inválido.");
  const key = checkIdempotencyKey(opts.idempotencyKey);
  const user = await getUserById(db, userId);
  if (!user) throw new ApiError("Usuário não encontrado.", 404);
  const balance = Number(user.coins || 0);
  if (user.status === "banned" && !opts.allowBanned) {
    return { applied: false, amount: 0, balance, reason: "banned" };
  }
  if (key && await findByIdempotencyKey(db, key)) {
    return { applied: false, amount: 0, balance, reason: "duplicate" };
  }
  if (balance < amount) {
    return { applied: false, amount: 0, balance, reason: "insufficient" };
  }

  const now = nowSec();
  const ledgerId = uuid();
  await db.batch([
    db.prepare(
      `INSERT INTO coin_ledger (id, user_id, amount, reason, source_type, source_id,
                                idempotency_key, actor_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(idempotency_key) DO NOTHING`,
    ).bind(
      ledgerId, userId, -amount, opts.reason || "shop_buy",
      opts.sourceType || null, opts.sourceId || null, key,
      opts.actorId || null, opts.note || null, now,
    ),
    db.prepare(
      `UPDATE users SET coins = coins - ? WHERE id = ? AND coins >= ?
         AND EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)`,
    ).bind(amount, userId, amount, ledgerId),
  ]);
  return { applied: true, amount, balance: balance - amount, reason: "ok" };
}

// Estorno: debita no máximo o saldo atual (nunca deixa negativo).
export async function clawbackCoins(db, userId, amount, opts = {}) {
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError("Valor de moedas inválido.");
  const user = await getUserById(db, userId);
  if (!user) throw new ApiError("Usuário não encontrado.", 404);
  const balance = Number(user.coins || 0);
  const actual = Math.min(amount, balance);
  if (actual <= 0) return { applied: false, amount: 0, balance, reason: "empty_balance" };
  return debitCoins(db, userId, actual, { ...opts, reason: "clawback", allowBanned: true });
}
