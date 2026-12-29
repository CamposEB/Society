#!/usr/bin/env node
// Idempotently mirror validated MLBB Dex WebP illustrations into R2.
// First run: --sample (Marcel + Miya, uploads only; no JSON rewrite).
// After route proof: --all (uploads all covered images, writes local routes, and
// points source-missing skins to the site placeholder).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reportFile = path.join(root, 'reports/mlbbdex-skin-coverage.json');
const outputFile = path.join(root, 'reports/skin-r2-sync.json');
const args = process.argv.slice(2);
const sampleMode = args.includes('--sample');
const allMode = args.includes('--all');
const retryFailedMode = args.includes('--retry-failed');
if (!sampleMode && !allMode && !retryFailedMode) throw new Error('Use --sample, --all ou --retry-failed.');
const concurrency = Number(args[args.indexOf('--concurrency') + 1]) || 4;
const sourceReport = JSON.parse(await fs.readFile(reportFile, 'utf8'));
const previous = retryFailedMode ? JSON.parse(await fs.readFile(outputFile, 'utf8')) : null;
const sample = retryFailedMode ? JSON.parse(await fs.readFile(path.join(root, 'reports/skin-r2-sample.json'), 'utf8')) : null;
const retryKeys = new Set((previous?.items || []).filter((r) => r.status === 'failed').map((r) => `${r.heroSlug}\0${r.skin}`));
const selected = sourceReport.results.filter((r) => r.ok && (!sampleMode || ['marcel', 'miya'].includes(r.heroSlug)) && (!retryFailedMode || retryKeys.has(`${r.heroSlug}\0${r.skin}`)));
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'society-skins-r2-'));
const wrangler = path.join(root, 'node_modules/wrangler/bin/wrangler.js');
const results = new Array(selected.length);
let cursor = 0;

function runWrangler(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], {
      cwd: root, shell: false, windowsHide: true,
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (d) => { output += d.toString(); });
    child.stderr.on('data', (d) => { output += d.toString(); });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve(output) : reject(new Error(`wrangler r2 object put falhou (${code}): ${output.slice(-1200)}`)));
  });
}

async function uploadOne(i) {
  const row = selected[i];
  try {
    let response;
    for (let attempt = 0; attempt < 5; attempt++) {
      response = await fetch(row.url, { headers: { Accept: 'image/webp' }, signal: AbortSignal.timeout(45000) });
      if (response.ok || ![429, 500, 502, 503, 504].includes(response.status)) break;
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
    }
    const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!response.ok || contentType !== 'image/webp' || new URL(response.url).hostname !== 'mlbbdex.com') {
      throw new Error(`fonte recusada: HTTP ${response.status} ${contentType || '(sem Content-Type)'}`);
    }
    const input = Buffer.from(await response.arrayBuffer());
    if (!input.length) throw new Error('origem enviou arquivo vazio');
    const optimized = await sharp(input, { failOn: 'error' }).rotate().resize({ width: 640, withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toBuffer();
    const sourceUrl = new URL(row.url);
    const skinSlug = path.basename(sourceUrl.pathname, '.webp');
    const key = `skins/${row.heroSlug}/${skinSlug}.webp`;
    const local = path.join(tmp, `${i}.webp`);
    await fs.writeFile(local, optimized);
    await runWrangler(['r2', 'object', 'put', `mlbb-society/${key}`, '--file', local, '--remote', '--content-type', 'image/webp', '--cache-control', 'public, max-age=31536000, immutable']);
    results[i] = { hero: row.hero, heroSlug: row.heroSlug, skin: row.skin, source: row.url, key, route: `/img/${key}`, originalBytes: input.length, optimizedBytes: optimized.length, status: 'uploaded' };
  } catch (error) {
    results[i] = { hero: row.hero, heroSlug: row.heroSlug, skin: row.skin, source: row.url, status: 'failed', error: error.message };
  }
  if ((i + 1) % 10 === 0 || i + 1 === selected.length) console.error(`processadas ${i + 1}/${selected.length}`);
}

async function worker() {
  while (true) {
    const i = cursor++;
    if (i >= selected.length) return;
    await uploadOne(i);
  }
}

try {
  await Promise.all(Array.from({ length: Math.min(concurrency, selected.length) }, worker));
} finally {
  await fs.rm(tmp, { recursive: true, force: true });
}

let finalResults = results;
if (retryFailedMode && previous) {
  const retried = new Map(results.map((r) => [`${r.heroSlug}\0${r.skin}`, r]));
  const sampleUploaded = new Map((sample?.items || []).filter((r) => r.status === 'uploaded').map((r) => [`${r.heroSlug}\0${r.skin}`, r]));
  finalResults = previous.items.map((r) => {
    const key = `${r.heroSlug}\0${r.skin}`;
    const retryResult = retried.get(key);
    if (retryResult?.status === 'uploaded') return retryResult;
    if (r.status === 'failed' && sampleUploaded.has(key)) return sampleUploaded.get(key);
    return retryResult || r;
  });
}
const uploaded = finalResults.filter((r) => r.status === 'uploaded');
const failed = finalResults.filter((r) => r.status !== 'uploaded');
const output = {
  mode: sampleMode ? 'sample' : retryFailedMode ? 'retry-failed' : 'all', checkedAt: new Date().toISOString(), attempted: finalResults.length,
  uploaded: uploaded.length, failed: failed.length,
  originalBytes: uploaded.reduce((n, r) => n + r.originalBytes, 0),
  optimizedBytes: uploaded.reduce((n, r) => n + r.optimizedBytes, 0),
  items: finalResults,
};
await fs.writeFile(sampleMode ? path.join(root, 'reports/skin-r2-sample.json') : outputFile, JSON.stringify(output, null, 2) + '\n');
if (allMode || retryFailedMode) {
  const lines = [
    '# Sincronização de skins para R2', '',
    `- Fonte: ${sourceReport.source}`, `- Cobertura inicial: ${sourceReport.okImageWebp}/${sourceReport.total} (${sourceReport.coveragePercent}%).`,
    `- Uploads confirmados: ${output.uploaded}/${output.attempted}; pendentes de upload: ${output.failed}.`,
    `- Original: ${output.originalBytes} bytes; otimizado: ${output.optimizedBytes} bytes.`,
    '- A prova local da rota GET/HEAD e `image/webp` foi executada por `scripts/test-skin-r2-route.mjs`.', '',
    '## Fonte respondeu 404 (placeholder)', '',
  ];
  for (const [hero, rows] of Object.entries(sourceReport.missingByHero || {})) {
    lines.push(`- **${hero}:** ${rows.map((r) => r.skin).join('; ')}`);
  }
  if (failed.length) {
    lines.push('', '## Fonte validada antes, mas fetch/upload falhou nesta rodada', '');
    for (const row of failed) lines.push(`- **${row.hero}:** ${row.skin} — ${row.error || row.status}`);
  }
  await fs.writeFile(path.join(root, 'reports/skin-r2-missing.md'), lines.join('\n') + '\n');
}

if (allMode || retryFailedMode) {
  const uploadedBySource = new Map(uploaded.map((r) => [`${r.heroSlug}\0${r.skin}`, r.route]));
  const sourceBySkin = new Map(sourceReport.results.map((r) => [`${r.heroSlug}\0${r.skin}`, r]));
  const dataDir = path.join(root, 'docs/data/official');
  for (const heroFile of await fs.readdir(dataDir)) {
    if (!heroFile.endsWith('.json') || heroFile === 'index.json' || heroFile === 'dori.json') continue;
    const heroSlug = heroFile.slice(0, -5);
    const file = path.join(dataDir, heroFile);
    const hero = JSON.parse(await fs.readFile(file, 'utf8'));
    let changed = false;
    for (const skin of hero.skins || []) {
      const key = `${heroSlug}\0${skin.name || skin.name_slug || '(sem nome)'}`;
      const route = uploadedBySource.get(key);
      if (route) { skin.image = route; changed = true; }
      else if (sourceBySkin.has(key)) {
        skin.image = '/assets/skin-placeholder.svg'; changed = true;
      }
    }
    if (changed) await fs.writeFile(file, JSON.stringify(hero) + '\n');
  }
}

console.log(JSON.stringify({ mode: output.mode, attempted: output.attempted, uploaded: output.uploaded, failed: output.failed,
  originalBytes: output.originalBytes, optimizedBytes: output.optimizedBytes, report: sampleMode ? 'reports/skin-r2-sample.json' : 'reports/skin-r2-sync.json' }, null, 2));
