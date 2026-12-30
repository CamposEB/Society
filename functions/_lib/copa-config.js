import { nowSec } from "./db.js";

// Vagas da Copa do Infinito: um único lugar (site_settings), padrão 27/32.
export const COPA_DEFAULTS = { inscritas: 27, total: 32 };

export async function getCopaConfig(db) {
  try {
    const { results } = await db.prepare(
      "SELECT key,value FROM site_settings WHERE key IN ('copa_inscritas','copa_total')"
    ).all();
    const found = Object.fromEntries((results || []).map(r => [r.key, Number(r.value)]));
    const total = Number.isFinite(found.copa_total) && found.copa_total > 0 ? Math.trunc(found.copa_total) : COPA_DEFAULTS.total;
    const inscritas = Number.isFinite(found.copa_inscritas) ? Math.trunc(found.copa_inscritas) : COPA_DEFAULTS.inscritas;
    return { inscritas: Math.max(0, Math.min(inscritas, total)), total };
  } catch {
    return { ...COPA_DEFAULTS }; // pré-migration 0012
  }
}

export function copaSpots(config) {
  const remaining = Math.max(0, config.total - config.inscritas);
  return { ...config, remaining, sold_out: remaining <= 0 };
}

export async function setCopaConfig(db, actorId, { inscritas, total }) {
  const now = nowSec();
  await db.batch([
    db.prepare(`INSERT INTO site_settings(key,value,updated_by,updated_at) VALUES('copa_inscritas',?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
      .bind(String(inscritas), actorId, now),
    db.prepare(`INSERT INTO site_settings(key,value,updated_by,updated_at) VALUES('copa_total',?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
      .bind(String(total), actorId, now),
  ]);
  return copaSpots(await getCopaConfig(db));
}
