// Rate limit persistido no D1 (janela fixa + bloqueio temporário).
// Chaves devem trazer IP e/ou identificador já hasheados quando sensíveis.
import { sha256Hex } from "./password.js";
import { nowSec } from "./db.js";

export async function blockedFor(db, key) {
  if (!db || !key) return 0;
  const row = await db.prepare(
    "SELECT blocked_until FROM rate_limits WHERE key = ?",
  ).bind(key).first();
  if (!row) return 0;
  const until = Number(row.blocked_until || 0);
  const now = nowSec();
  return until > now ? until - now : 0;
}

// Registra uma batida. Se estourar `limit` na janela, bloqueia por
// `blockSec` (ou até o fim da janela). Devolve { ok, retryAfter }.
export async function rateLimitHit(db, key, { limit, windowSec, blockSec = 0 }) {
  const now = nowSec();
  const row = await db.prepare(
    "SELECT count, window_start, blocked_until FROM rate_limits WHERE key = ?",
  ).bind(key).first();

  if (row && Number(row.blocked_until) > now) {
    return { ok: false, retryAfter: Number(row.blocked_until) - now };
  }
  if (!row || Number(row.window_start) + windowSec <= now) {
    await db.prepare(
      `INSERT INTO rate_limits (key, count, window_start, blocked_until) VALUES (?, 1, ?, 0)
       ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start, blocked_until = 0`,
    ).bind(key, now).run();
    return { ok: true, retryAfter: 0 };
  }
  const count = Number(row.count) + 1;
  if (count > limit) {
    const blockedUntil = blockSec > 0 ? now + blockSec : Number(row.window_start) + windowSec;
    await db.prepare(
      "UPDATE rate_limits SET count = ?, blocked_until = ? WHERE key = ?",
    ).bind(count, blockedUntil, key).run();
    return { ok: false, retryAfter: Math.max(1, blockedUntil - now) };
  }
  await db.prepare("UPDATE rate_limits SET count = ? WHERE key = ?").bind(count, key).run();
  return { ok: true, retryAfter: 0 };
}

export async function resetRateLimit(db, key) {
  if (!db || !key) return;
  await db.prepare("DELETE FROM rate_limits WHERE key = ?").bind(key).run();
}

export async function hashedKey(prefix, value) {
  return `${prefix}:${await sha256Hex(String(value))}`;
}
