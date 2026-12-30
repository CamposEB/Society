#!/usr/bin/env node
// Gera docs/data/tierlist.json a partir do snapshot oficial em docs/data/official.
// Fórmula do score (documentada e reproduzível):
//   score = (win - 50) * 2 + pick * 1.2 + ban * 0.35
// Tiers por faixas fixas de score: S >= 13, A >= 5.5, B >= 0, C >= -3.5, D abaixo.
// Rode com: node scripts/export-tierlist.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const index = JSON.parse(readFileSync(join(root, 'docs/data/official/index.json'), 'utf8'));

export const TIER_THRESHOLDS = { S: 13, A: 5.5, B: 0, C: -3.5 };
export const TIER_DEFS = {
  S: { label: 'Ban/Pick Obrigatório', desc: 'Ban ou pick obrigatório' },
  A: { label: 'Picks Fortes', desc: 'Picks fortes e confiáveis' },
  B: { label: 'Escolhas Sólidas', desc: 'Escolhas sólidas' },
  C: { label: 'Situacional', desc: 'Situacional, depende do matchup' },
  D: { label: 'Fora do Meta', desc: 'Fora do meta no momento' },
};

function laneKey(raw) {
  const s = String(raw || '').toLowerCase();
  if (s.includes('jungl')) return 'Jungle';
  if (s.includes('exp')) return 'EXP';
  if (s.includes('mid')) return 'Mid';
  if (s.includes('gold')) return 'Gold';
  if (s.includes('roam')) return 'Roam';
  return null;
}

function tierOf(score) {
  if (score >= TIER_THRESHOLDS.S) return 'S';
  if (score >= TIER_THRESHOLDS.A) return 'A';
  if (score >= TIER_THRESHOLDS.B) return 'B';
  if (score >= TIER_THRESHOLDS.C) return 'C';
  return 'D';
}

const heroes = [];
for (const entry of index.heroes || []) {
  let detail;
  try {
    detail = JSON.parse(readFileSync(join(root, `docs/data/official/${entry.slug}.json`), 'utf8'));
  } catch { continue; }
  const s = detail.stats || {};
  if (!Number.isFinite(s.win) || !Number.isFinite(s.pick) || !Number.isFinite(s.ban)) continue;
  const score = Math.round(((s.win - 50) * 2 + s.pick * 1.2 + s.ban * 0.35) * 100) / 100;
  heroes.push({
    slug: entry.slug,
    name: detail.hero?.name || entry.name,
    icon: detail.hero?.square || entry.square || entry.head || '',
    win: s.win,
    pick: s.pick,
    ban: s.ban,
    score,
    tier: tierOf(score),
    roles: Array.isArray(detail.meta?.sort) ? detail.meta.sort : [],
    lanes: [...new Set((detail.meta?.roadsort || []).map(laneKey).filter(Boolean))],
  });
}
heroes.sort((a, b) => b.score - a.score || b.win - a.win || a.name.localeCompare(b.name));

const tiers = {};
for (const t of ['S', 'A', 'B', 'C', 'D']) {
  tiers[t] = { ...TIER_DEFS[t], count: heroes.filter(h => h.tier === t).length };
}
const byBan = [...heroes].sort((a, b) => b.ban - a.ban).slice(0, 3);
const out = {
  generated: {
    source: index.hero_stats_source || 'docs/data/official',
    patch: index.current_patch || '',
    statsUpdated: index.hero_stats_updated || index.updated || '',
    heroes: heroes.length,
  },
  formula: 'score = (win - 50) * 2 + pick * 1.2 + ban * 0.35; S >= 13, A >= 5.5, B >= 0, C >= -3.5, D abaixo.',
  summary: {
    strongest: heroes.filter(h => h.tier === 'S').slice(0, 4).map(h => h.name),
    topBans: byBan.map(h => ({ name: h.name, ban: h.ban })),
  },
  tiers,
  heroes,
};
writeFileSync(join(root, 'docs/data/tierlist.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`tierlist: ${heroes.length} heróis`, tiers);
