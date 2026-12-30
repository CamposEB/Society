// Meta por rota: serialização e validação compartilhadas.
import { ApiError } from "./respond.js";
import { text, optionalText, validateLane, PATCH_RE } from "./validate.js";
import { canonicalHeroName } from "./catalog.js";
import { mediaUrlForKey } from "./session.js";

export const META_TIERS = ["S", "A", "B", "C"];

export const META_SELECT = `
  SELECT m.*, u.nick AS author_nick, u.display_name AS author_display_name,
         u.avatar_url AS author_avatar_url, u.avatar_r2_key AS author_avatar_r2_key
    FROM meta_entries m LEFT JOIN users u ON u.id = m.author_id`;

export function serializeMetaEntry(row, { myVote = null } = {}) {
  if (!row) return null;
  return {
    id: row.id,
    hero: row.hero,
    lane: row.lane,
    tier: row.tier ?? null,
    note: row.note ?? null,
    patch: row.patch ?? null,
    status: row.status,
    useful_count: Number(row.useful_count || 0),
    disagree_count: Number(row.disagree_count || 0),
    my_vote: myVote,
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
    author: row.author_id ? {
      id: row.author_id,
      nick: row.author_nick ?? null,
      display_name: row.author_display_name ?? row.author_nick ?? null,
      avatar_url: mediaUrlForKey(row.author_avatar_r2_key) || row.author_avatar_url || null,
    } : null,
  };
}

export async function getMetaEntry(db, id) {
  if (!id) return null;
  return db.prepare(`${META_SELECT} WHERE m.id = ?`).bind(String(id)).first();
}

export function validateMetaFields(body) {
  const heroRaw = text(body.hero, { field: "Herói", max: 60, required: true });
  const hero = canonicalHeroName(heroRaw);
  if (!hero) throw new ApiError("Herói não encontrado no catálogo do site.");
  const lane = validateLane(body.lane, { required: true });

  let tier = null;
  if (body.tier != null && String(body.tier).trim() !== "") {
    tier = String(body.tier).trim().toUpperCase();
    if (!META_TIERS.includes(tier)) throw new ApiError("Tier inválido. Use S, A, B ou C.");
  }
  const patchRaw = optionalText(body.patch, { field: "Patch", max: 12 });
  if (patchRaw && !PATCH_RE.test(patchRaw)) throw new ApiError("Patch inválido (ex.: S42).");

  return {
    hero,
    lane,
    tier,
    note: optionalText(body.note, { field: "Nota", max: 240 }),
    patch: patchRaw ? patchRaw.toUpperCase() : null,
  };
}

export function validateMetaEdit(body) {
  const out = {};
  if ("tier" in body) {
    const tier = body.tier == null || String(body.tier).trim() === ""
      ? null
      : String(body.tier).trim().toUpperCase();
    if (tier !== null && !META_TIERS.includes(tier)) throw new ApiError("Tier inválido. Use S, A, B ou C.");
    out.tier = tier;
  }
  if ("patch" in body) {
    const patch = optionalText(body.patch, { field: "Patch", max: 12 });
    if (patch && !PATCH_RE.test(patch)) throw new ApiError("Patch inválido (ex.: S42).");
    out.patch = patch ? patch.toUpperCase() : null;
  }
  if ("note" in body) out.note = optionalText(body.note, { field: "Nota", max: 240 });
  return out;
}
