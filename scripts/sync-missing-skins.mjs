#!/usr/bin/env node
// Resolve skins ainda sem imagem casando com as ilustrações reais listadas na
// página de cada herói na MLBBDex (os slugs da fonte nem sempre são o nome
// cru da skin: ex. Yi Sun-shin usa "fleet-warden", não "sun-shin-fleet-warden").
// Espelha no R2 (mesma otimização do sync-skins-r2.mjs) e aponta skin.image
// para a rota do site. Sem casamento: mantém placeholder, sem inventar arte.
// Uso: node scripts/sync-missing-skins.mjs [--dry-run]
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'docs/data/official');
const dryRun = process.argv.includes('--dry-run');
const wrangler = path.join(root, 'node_modules/wrangler/bin/wrangler.js');
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'society-skins-missing-'));

function slug(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[’']/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function foldedSkin(skin) {
  const raw = skin.name_slug || skin.name || '';
  const folded = slug(raw);
  const standard = new Set(['original', 'default', 'standard', 'base', 'padrao']);
  return standard.has(String(raw).trim().toLowerCase()) || standard.has(folded) ? folded : folded;
}

const STANDARD_NAMES = new Set(['original', 'default', 'standard', 'base', 'padrao']);

// A página do herói na fonte traz registros {id,name,...,illustration} por skin.
// Casamento: nome exato do registro > sufixo de slug > resto 1x1 no herói.
function dexNameFolded(name) { return slug(name); }

function matchDexSlug(heroSlug, skin, kit) {
  const folded = foldedSkin(skin);
  if (!folded) return null;
  const dexFiles = kit.files;
  if (STANDARD_NAMES.has(folded) || folded === heroSlug) {
    if (dexFiles.has(heroSlug)) return { dexSlug: heroSlug, keySlug: heroSlug };
    if (kit.portrait) return { dexSlug: 'portrait', keySlug: heroSlug };
    return null;
  }
  if (kit.byName.has(folded)) {
    const ill = kit.byName.get(folded);
    return ill ? { dexSlug: ill, keySlug: ill } : null; // illustration null na fonte: sem arte
  }
  if (dexFiles.has(folded)) return { dexSlug: folded, keySlug: folded };
  const parts = folded.split('-');
  for (let drop = 1; drop < parts.length; drop++) {
    const cand = parts.slice(drop).join('-');
    if (dexFiles.has(cand)) return { dexSlug: cand, keySlug: cand };
  }
  for (const cand of dexFiles) {
    if (folded.endsWith('-' + cand) || cand.endsWith('-' + folded)) return { dexSlug: cand, keySlug: cand };
  }
  return null;
}

async function dexKit(heroSlug) {
  const res = await fetch(`https://mlbbdex.com/heroes/${encodeURIComponent(heroSlug)}`, {
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' },
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const html = (await res.text().catch(() => '')).replaceAll('\\"', '"');
  const files = new Set([...html.matchAll(new RegExp(`visuels/heros/${heroSlug}/illustrations/([a-z0-9-]+)\\.webp`, 'gi'))].map(m => m[1].toLowerCase()));
  const byName = new Map();
  for (const m of html.matchAll(/"id":"[^"]+","name":"([^"]+)"[\s\S]{0,900}?"illustration":("(?:[^"]+)"|null)/g)) {
    const ill = m[2] === 'null' ? null : m[2].replace(/^"|"$/g, '').split('/').pop().replace(/\.webp$/i, '').toLowerCase();
    byName.set(dexNameFolded(m[1]), ill);
  }
  let portrait = false;
  try {
    const head = await fetch(`https://mlbbdex.com/visuels/heros/${heroSlug}/portrait.webp`, {
      method: 'HEAD', headers: { Accept: 'image/webp' }, signal: AbortSignal.timeout(12000),
    });
    portrait = head.ok && (head.headers.get('content-type') || '').includes('image/webp');
    if (head.body) await head.body.cancel();
  } catch { /* sem portrait */ }
  return { files, portrait, byName };
}

function runWrangler(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], {
      cwd: root, shell: false, windowsHide: true,
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', d => { output += d.toString(); });
    child.stderr.on('data', d => { output += d.toString(); });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve(output) : reject(new Error(`wrangler falhou (${code}): ${output.slice(-800)}`)));
  });
}

// Coleta skins sem imagem real (placeholder ou sem rota /img/skins/).
const heroFiles = (await fs.readdir(dataDir)).filter(f => f.endsWith('.json') && f !== 'index.json' && f !== 'dori.json').sort();
const missing = []; // {heroFile, heroSlug, heroName, skinIndex, skin}
const heroData = new Map();
for (const file of heroFiles) {
  const heroSlug = file.slice(0, -5);
  const hero = JSON.parse(await fs.readFile(path.join(dataDir, file), 'utf8'));
  heroData.set(heroSlug, { file, hero });
  (hero.skins || []).forEach((skin, skinIndex) => {
    if (!String(skin.image || '').startsWith('/img/skins/'))
      missing.push({ heroFile: file, heroSlug, heroName: hero.hero?.name || heroSlug, skinIndex, skin: skin.name || skin.name_slug || '(sem nome)' });
  });
}
console.log(`sem imagem: ${missing.length} skins em ${new Set(missing.map(m => m.heroSlug)).size} heróis`);

const byHero = new Map();
for (const m of missing) {
  if (!byHero.has(m.heroSlug)) byHero.set(m.heroSlug, []);
  byHero.get(m.heroSlug).push(m);
}

const resolved = [];
const unresolved = [];
for (const [heroSlug, items] of byHero) {
  const kit = await dexKit(heroSlug);
  const hero = heroData.get(heroSlug).hero;
  const pending = [];
  const consumed = new Set();
  for (const skin of hero.skins || []) {
    const m = kit ? matchDexSlug(heroSlug, skin, kit) : null;
    if (m && m.dexSlug !== 'portrait') consumed.add(m.dexSlug);
  }
  for (const item of items) {
    const match = kit ? matchDexSlug(heroSlug, hero.skins[item.skinIndex], kit) : null;
    if (match) {
      resolved.push({ ...item, dexSlug: match.dexSlug, keySlug: match.keySlug, url: `https://mlbbdex.com/visuels/heros/${heroSlug}/${match.dexSlug === 'portrait' ? 'portrait' : `illustrations/${match.dexSlug}`}.webp` });
      if (match.dexSlug !== 'portrait') consumed.add(match.dexSlug);
    } else pending.push(item);
  }
  // Resto 1x1: uma skin sem nome no registro e um arquivo sem dona = renomeada.
  const remainder = kit ? [...kit.files].filter(f => !consumed.has(f)) : [];
  const eligible = pending.filter(item => !kit?.byName.has(dexNameFolded(hero.skins[item.skinIndex].name || '')));
  if (kit && remainder.length === 1 && eligible.length === 1) {
    const item = eligible[0];
    const dexSlug = remainder[0];
    resolved.push({ ...item, dexSlug, keySlug: dexSlug, url: `https://mlbbdex.com/visuels/heros/${heroSlug}/illustrations/${dexSlug}.webp` });
    pending.splice(pending.indexOf(item), 1);
  }
  unresolved.push(...pending);
  console.error(`${heroSlug}: ${items.length} sem imagem, ${items.filter(i => resolved.some(r => r.heroSlug === heroSlug && r.skinIndex === i.skinIndex)).length} casadas`);
}

console.log(JSON.stringify({ dryRun, missing: missing.length, resolved: resolved.length, unresolved: unresolved.length }, null, 2));

if (!dryRun) {
  let cursor = 0;
  const outcomes = new Array(resolved.length);
  async function uploadOne(i) {
    const row = resolved[i];
    try {
      const response = await fetch(row.url, { headers: { Accept: 'image/webp' }, signal: AbortSignal.timeout(45000) });
      const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!response.ok || contentType !== 'image/webp' || new URL(response.url).hostname !== 'mlbbdex.com')
        throw new Error(`fonte recusada: HTTP ${response.status} ${contentType || '(sem Content-Type)'}`);
      const input = Buffer.from(await response.arrayBuffer());
      if (!input.length) throw new Error('origem enviou arquivo vazio');
      const optimized = await sharp(input, { failOn: 'error' }).rotate().resize({ width: 640, withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toBuffer();
      const key = `skins/${row.heroSlug}/${row.keySlug}.webp`;
      const local = path.join(tmp, `${i}.webp`);
      await fs.writeFile(local, optimized);
      await runWrangler(['r2', 'object', 'put', `mlbb-society/${key}`, '--file', local, '--remote', '--content-type', 'image/webp', '--cache-control', 'public, max-age=31536000, immutable']);
      outcomes[i] = { ...row, key, route: `/img/${key}`, status: 'uploaded' };
    } catch (error) {
      outcomes[i] = { ...row, status: 'failed', error: error.message };
    }
    if ((i + 1) % 10 === 0 || i + 1 === resolved.length) console.error(`uploads ${i + 1}/${resolved.length}`);
  }
  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= resolved.length) return;
      await uploadOne(i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, resolved.length || 1) }, worker));
  const uploaded = outcomes.filter(r => r.status === 'uploaded');
  const failed = outcomes.filter(r => r.status !== 'uploaded');
  console.log(JSON.stringify({ uploaded: uploaded.length, failed: failed.length }, null, 2));

  // Aponta skin.image para a rota nova só onde o upload confirmou.
  const byHeroFile = new Map();
  for (const r of uploaded) {
    if (!byHeroFile.has(r.heroSlug)) byHeroFile.set(r.heroSlug, new Map());
    byHeroFile.get(r.heroSlug).set(r.skinIndex, r.route);
  }
  for (const [heroSlug, routes] of byHeroFile) {
    const { file, hero } = heroData.get(heroSlug);
    for (const [idx, route] of routes) hero.skins[idx].image = route;
    await fs.writeFile(path.join(dataDir, file), JSON.stringify(hero) + '\n');
  }
  const stillMissing = [...unresolved, ...failed.map(r => ({ heroSlug: r.heroSlug, heroName: r.heroName, skin: r.skin }))];
  const lines = ['# Skins ainda sem imagem (fonte sem casamento)', ''];
  const grouped = {};
  for (const r of stillMissing) (grouped[r.heroName] ||= []).push(r.skin);
  for (const [hero, skins] of Object.entries(grouped).sort()) lines.push(`- **${hero}:** ${skins.join('; ')}`);
  lines.push('', `Total sem imagem: ${stillMissing.length} skins em ${Object.keys(grouped).length} heróis.`);
  await fs.writeFile(path.join(root, 'reports/skin-r2-missing.md'), lines.join('\n') + '\n');
  await fs.writeFile(path.join(root, 'reports/skin-missing-sync.json'), JSON.stringify({
    checkedAt: new Date().toISOString(), missingBefore: missing.length,
    uploaded: uploaded.map(r => ({ hero: r.heroName, heroSlug: r.heroSlug, skin: r.skin, route: r.route })),
    failed: failed.map(r => ({ hero: r.heroName, heroSlug: r.heroSlug, skin: r.skin, error: r.error })),
    unresolved: unresolved.map(r => ({ hero: r.heroName, heroSlug: r.heroSlug, skin: r.skin })),
  }, null, 2) + '\n');
}
await fs.rm(tmp, { recursive: true, force: true });
