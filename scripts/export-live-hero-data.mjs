// Atualiza métricas de ranked da lista oficial da Moonton.
// Fonte pública usada pela página oficial de ranking (ALL, Past 1 day):
// https://www.mobilelegends.com/rank/newsdetail/1287
// Endpoint lido pela página oficial: https://api.gms.moontontech.com/api/gms/source/2669606/2756567
// A página oficial serve a base de heróis homepage_2_2_38 (patch 2.2.38).
// O hotfix do servidor 2.2.38a (24/12/2026) é documentado em PATCH_2238A,
// com a fonte de cada alteração guardada junto aos registros atualizados.
// Uso: node scripts/export-live-hero-data.mjs --check | --write
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OFFICIAL = path.join(ROOT, 'docs/data/official');
const API = 'https://api.gms.moontontech.com/api/gms/source/2669606/2756567';
const RANK_PAGE = 'https://www.mobilelegends.com/rank/newsdetail/1287';
const PATCH_2238 = 'https://www.mobilelegends.com/news/articleldetail?newsid=3774759';
const PATCH_2238A = 'https://mlbbhub.com/patch-notes/original/2.2.38a';
const PATCH_NOTES = {
  patch: '2.2.38a',
  updated: '2026-12-24',
  source_url: PATCH_2238A,
  base_patch_source_url: PATCH_2238,
  changes: {
    kaja: [
      { ability: 'Skill 2', en: 'Cooldown: 14s at all levels → 14–11s.', pt: 'Recarga: 14s em todos os níveis → 14–11s.' },
      { ability: 'Ultimate', en: 'Cooldown: 70–60s → 60–50s.', pt: 'Recarga: 70–60s → 60–50s.' },
    ],
    karrie: [{ ability: 'Skill 2', en: 'Cooldown: 4.5–3.5s → 4.5–3s.', pt: 'Recarga: 4,5–3,5s → 4,5–3s.' }],
    baxia: [{ ability: 'Skill 2', en: 'Base Damage: 120–220 → 140–240.', pt: 'Dano base: 120–220 → 140–240.' }],
    xavier: [{ ability: 'Skill 2', en: 'Base Damage: 440–690 → 400–600.', pt: 'Dano base: 440–690 → 400–600.' }],
    kalea: [{ ability: 'Skill 2', en: 'Cooldown: 16–13s → 20–16s.', pt: 'Recarga: 16–13s → 20–16s.' }],
    marcel: [{ ability: 'Passive', en: 'Frozen Moment duration: 0.4s → 0.2s.', pt: 'Duração de Momento Congelado: 0,4s → 0,2s.' }],
    freya: [
      { ability: 'Passive', en: 'HP recovered per heal: 20 + 3 × Hero Level (+20% Total Physical Attack) → 3 × Hero Level (+20% Total Physical Attack).', pt: 'Vida recuperada por cura: 20 + 3 × nível do herói (+20% do Ataque Físico Total) → 3 × nível do herói (+20% do Ataque Físico Total).' },
      { ability: 'Ultimate', en: 'Damage per Basic Attack: 100/150/240 (+60% Total Physical Attack) → 100/150/240 (+75% Total Physical Attack).', pt: 'Dano por Ataque Básico: 100/150/240 (+60% do Ataque Físico Total) → 100/150/240 (+75% do Ataque Físico Total).' },
    ],
  },
};

const bodyFor = (pageSize, pageIndex, fields, filters = [], sorts = []) => ({ pageSize, pageIndex, filters, sorts, fields });
async function query(body) {
  const response = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`Moonton ranking API returned HTTP ${response.status}`);
  const json = await response.json();
  if (json?.code !== 0 || !Array.isArray(json?.data?.records)) throw new Error('Unexpected Moonton ranking API response');
  return json.data;
}
const rankingFields = [
  'main_hero', 'main_hero_appearance_rate', 'main_hero_ban_rate', 'main_hero_win_rate', 'main_heroid',
];
const filters = [
  { field: 'bigrank', operator: 'eq', value: '101' },
  { field: 'match_type', operator: 'eq', value: 0 },
];
const sorts = [
  { data: { field: 'main_hero_win_rate', order: 'desc' }, type: 'sequence' },
  { data: { field: 'main_heroid', order: 'desc' }, type: 'sequence' },
];

const rankingData = await query(bodyFor(200, 1, rankingFields, filters, sorts));
const records = rankingData.records.map(({ data }) => data);
if (rankingData.total !== 134 || records.length !== rankingData.total) {
  throw new Error(`Expected 134 current hero ranking records; got total=${rankingData.total}, rows=${records.length}`);
}
const normalize = (name) => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const byName = new Map();
for (const row of records) {
  const name = row?.main_hero?.data?.name;
  const key = normalize(name);
  const values = [row.main_hero_win_rate, row.main_hero_appearance_rate, row.main_hero_ban_rate];
  if (!key || byName.has(key) || values.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
    throw new Error(`Invalid or duplicate official ranking row: ${name || '(unnamed)'}`);
  }
  byName.set(key, row);
}

const updateData = await query(bodyFor(1, 1, ['_updatedAt'], [], [{ data: { field: '_updatedAt', order: 'desc' }, type: 'sequence' }]));
const updatedAt = updateData.records?.[0]?._updatedAt;
if (!Number.isFinite(updatedAt)) throw new Error('Official ranking response has no update timestamp');
const statsDate = new Date(updatedAt).toISOString().slice(0, 10);
const indexPath = path.join(OFFICIAL, 'index.json');
const indexOriginal = await readFile(indexPath, 'utf8');
const indexPretty = /^\{\r?\n/.test(indexOriginal);
const index = JSON.parse(indexOriginal);
if (!Array.isArray(index.heroes) || index.heroes.length !== 134) throw new Error('Official hero index is not the expected 134 entries');

const changed = [];
const missing = [];
for (const summary of index.heroes) {
  const row = byName.get(normalize(summary.name));
  if (!row) { missing.push(summary.name); continue; }
  const stats = {
    win: Math.round(row.main_hero_win_rate * 10000) / 100,
    pick: Math.round(row.main_hero_appearance_rate * 10000) / 100,
    ban: Math.round(row.main_hero_ban_rate * 10000) / 100,
  };
  summary.win = stats.win;
  summary.pick = stats.pick;
  summary.ban = stats.ban;

  for (const locale of ['', 'pt/']) {
    const file = path.join(OFFICIAL, locale, `${summary.slug}.json`);
    const original = await readFile(file, 'utf8');
    const hero = JSON.parse(original);
    let output = original;
    if (!locale) {
      if (!hero.stats) throw new Error(`Hero JSON has no stats object: ${summary.slug}`);
      output = output.replace(/"stats":\{"win":[^}]+\}/, `"stats":${JSON.stringify(stats)}`);
    }
    if (PATCH_NOTES.changes[summary.slug]) {
      const patchAdjustments = {
        patch: PATCH_NOTES.patch,
        updated: PATCH_NOTES.updated,
        source_url: PATCH_NOTES.source_url,
        base_patch_source_url: PATCH_NOTES.base_patch_source_url,
        changes: PATCH_NOTES.changes[summary.slug].map(({ ability, en, pt }) => ({ ability, text: locale ? pt : en })),
      };
      output = output.replace(/,\s*"patch_adjustments":\{[\s\S]*?\}(?=\s*\}\s*$)/, '');
      const rootClose = output.lastIndexOf('}');
      const trimEnd = output.slice(0, rootClose).trimEnd();
      const whitespace = output.slice(trimEnd.length, rootClose);
      const pretty = output.startsWith('{\n') || output.startsWith('{\r\n');
      const patchJson = JSON.stringify(patchAdjustments, null, pretty ? 2 : 0);
      const formattedPatch = pretty ? patchJson.replaceAll('\n', '\n  ') : patchJson;
      output = trimEnd + `,\n  "patch_adjustments": ${formattedPatch}` + whitespace + output.slice(rootClose);
    }
    if (process.argv.includes('--write')) await writeFile(file, output);
  }
  changed.push(summary.name);
}
if (missing.length || changed.length !== 134) throw new Error(`Ranking coverage mismatch: updated=${changed.length}; missing=${missing.join(', ')}`);

index.hero_stats_updated = statsDate;
index.hero_stats_source = RANK_PAGE;
index.current_patch = '2.2.38a';
index.current_patch_updated = '2026-12-24';
index.current_patch_source = PATCH_2238A;
index.hero_data_snapshot = index.updated || '2026-10-08';
if (process.argv.includes('--write')) await writeFile(indexPath, `${JSON.stringify(index, null, indexPretty ? 2 : 0)}\n`);
console.log(JSON.stringify({ mode: process.argv.includes('--write') ? 'write' : 'check', heroes: changed.length, statsDate, currentPatch: index.current_patch, skillAdjustmentHeroes: Object.keys(PATCH_NOTES.changes).length, missing }, null, 2));
