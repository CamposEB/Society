// Moedas cosméticas: saldo em users.coins (cache) + ledger imutável.
// As operações gravam o ledger
// e ajustam o saldo na mesma operação (batch do D1) com idempotência.
// Moedas não têm valor em dinheiro, não são compradas nem transferidas.
import { ApiError } from "./respond.js";
import { nowSec, uuid, getUserById } from "./db.js";

export const DAILY_EARN_CAP = 200;

// Recompensas por evento. Segunda-feira, 00h de São Paulo.
export const REWARDS = {
  custom_win: [25, 100], custom_loss: [0, 0], custom_mvp: [10, 40],
  build_approved: [15, 45], quiz: [2, 10],
};

function weekStart(now) {
  const day = spDayStartEpoch(todaySp(now * 1000));
  return day - ((new Date(day * 1000).getUTCDay() + 6) % 7) * 86400;
}

// Executar no mesmo batch do evento. O saldo só muda se este lançamento
// específico couber no teto e for inserido pela primeira vez.
export function reward(db, userId, reason, source, now, guard = "1", args = []) {
  const [amount, cap] = REWARDS[reason];
  if (!amount) return [];
  const id = uuid();
  return [
    db.prepare(`INSERT INTO coin_ledger
      (id,user_id,amount,reason,source_type,source_id,idempotency_key,created_at)
      SELECT ?,id,?,?,?,?,?,? FROM users
      WHERE id=? AND status!='banned' AND created_at<=? AND (${guard})
        AND (SELECT COALESCE(SUM(amount),0) FROM coin_ledger
             WHERE user_id=? AND reason=? AND created_at>=?) <= ?
      ON CONFLICT(idempotency_key) DO NOTHING`)
      .bind(id, amount, reason, reason.split("_")[0], source, `${reason}:${source}:${userId}`,
        now, userId, now - 604800, ...args, userId, reason, weekStart(now), cap - amount),
    db.prepare("UPDATE users SET coins=coins+? WHERE id=? AND EXISTS(SELECT 1 FROM coin_ledger WHERE id=?)")
      .bind(amount, userId, id),
  ];
}

export function charge(db, userId, price, reason, source, key, note, now, guard = "1", args = []) {
  const id = uuid();
  return { id, statements: [
    db.prepare(`INSERT INTO coin_ledger(id,user_id,amount,reason,source_type,source_id,idempotency_key,note,created_at)
      SELECT ?,id,?,?,?,?,?,?,? FROM users WHERE id=? AND coins>=? AND status!='banned'
      AND (${guard}) ON CONFLICT(idempotency_key) DO NOTHING`)
      .bind(id,-price,reason,reason,source,key,note,now,userId,price,...args),
    db.prepare("UPDATE users SET coins=coins-? WHERE id=? AND EXISTS(SELECT 1 FROM coin_ledger WHERE id=?)")
      .bind(price,userId,id),
  ] };
}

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

  if (user.created_at > nowSec() - 604800) return { applied:false, amount:0, balance, reason:"new_account" };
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
  const [entry] = await db.batch([
    db.prepare(
      `INSERT INTO coin_ledger (id, user_id, amount, reason, source_type, source_id,
                                idempotency_key, actor_id, note, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE
         (SELECT COALESCE(SUM(amount),0) FROM coin_ledger WHERE user_id=? AND reason=? AND amount>0 AND created_at>=?) + ? <= 1000
       ON CONFLICT(idempotency_key) DO NOTHING`,
    ).bind(
      ledgerId, userId, granted, opts.reason || "admin_adjust",
      opts.sourceType || null, opts.sourceId || null, key,
      opts.actorId || null, opts.note || null, now, userId, opts.reason || "admin_adjust", weekStart(now), granted,
    ),
    db.prepare(
      `UPDATE users SET coins = coins + ? WHERE id = ?
         AND EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)`,
    ).bind(granted, userId, ledgerId),
  ]);
  if (!entry.meta.changes) {
    const duplicate = key && await findByIdempotencyKey(db, key);
    return { applied:false, amount:0, balance, reason:duplicate?"duplicate":"weekly_cap" };
  }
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
  const [entry] = await db.batch([
    db.prepare(
      `INSERT INTO coin_ledger (id, user_id, amount, reason, source_type, source_id,
                                idempotency_key, actor_id, note, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM users WHERE id=? AND coins>=?
       ON CONFLICT(idempotency_key) DO NOTHING`,
    ).bind(
      ledgerId, userId, -amount, opts.reason || "shop_buy",
      opts.sourceType || null, opts.sourceId || null, key,
      opts.actorId || null, opts.note || null, now, userId, amount,
    ),
    db.prepare(
      `UPDATE users SET coins = coins - ? WHERE id = ? AND coins >= ?
         AND EXISTS (SELECT 1 FROM coin_ledger WHERE id = ?)`,
    ).bind(amount, userId, amount, ledgerId),
  ]);
  if (!entry.meta.changes) return { applied:false, amount:0, balance, reason: "insufficient" };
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
