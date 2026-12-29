// Check candidate MLBBdex image URLs without saving any image bytes.
// Usage: node scripts/check-skin-source.mjs [--output reports/skin-coverage.json]
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = resolve(root, 'docs/data/official');
const args = process.argv.slice(2);
const outFlag = args.indexOf('--output');
const outPath = outFlag >= 0 ? resolve(root, args[outFlag + 1]) : resolve(root, 'reports/mlbbdex-skin-coverage.json');
const CONCURRENCY = 8;
const TIMEOUT_MS = 12000;

function slug(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[’']/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function candidateFor(heroSlug, skin) {
  const raw = skin.name_slug || skin.name || '';
  const folded = slug(raw);
  const standardNames = new Set(['original', 'default', 'standard', 'base', 'padrao', 'padrão']);
  const skinSlug = standardNames.has(String(raw).trim().toLowerCase()) || standardNames.has(folded)
    ? heroSlug
    : folded || heroSlug;
  return `https://mlbbdex.com/visuels/heros/${encodeURIComponent(heroSlug)}/illustrations/${encodeURIComponent(skinSlug)}.webp`;
}

async function check(url) {
  const headers = { Accept: 'image/webp,*/*;q=0.8' };
  try {
    let response = await fetch(url, { method: 'HEAD', redirect: 'follow', headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    let method = 'HEAD';
    if (response.status === 405 || response.status === 501) {
      response = await fetch(url, {
        method: 'GET', redirect: 'follow', headers: { ...headers, Range: 'bytes=0-0' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      method = 'GET range';
      if (response.body) await response.body.cancel();
    }
    const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const finalHost = new URL(response.url || url).hostname.toLowerCase();
    return {
      status: response.status,
      contentType: type,
      method,
      ok: response.status === 200 && type === 'image/webp' && finalHost === 'mlbbdex.com',
      finalUrl: response.url || url,
      contentLength: Number(response.headers.get('content-length')) || null,
    };
  } catch (error) {
    return { status: null, contentType: null, method: 'HEAD', ok: false, error: error.name || 'FetchError' };
  }
}

const files = (await readdir(dataDir, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.endsWith('.json') && entry.name !== 'index.json')
  .map((entry) => entry.name).sort();
const tasks = [];
for (const file of files) {
  const heroSlug = basename(file, '.json');
  // Dori was added after the original skin export and is absent from this
  // source. Keep her two skins out of the original 970-record coverage set.
  if (heroSlug === 'dori') continue;
  const hero = JSON.parse(await readFile(resolve(dataDir, file), 'utf8'));
  for (const skin of hero.skins || []) {
    tasks.push({ hero: hero.hero?.name || heroSlug, heroSlug, skin: skin.name || skin.name_slug || '(sem nome)', url: candidateFor(heroSlug, skin) });
  }
}

const results = new Array(tasks.length);
let next = 0;
async function worker() {
  while (true) {
    const index = next++;
    if (index >= tasks.length) return;
    results[index] = { ...tasks[index], ...(await check(tasks[index].url)) };
    if ((index + 1) % 50 === 0) console.error(`checadas ${index + 1}/${tasks.length}`);
  }
}
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, worker));

const missingByHero = {};
for (const item of results) {
  if (!item.ok) (missingByHero[item.hero] ||= []).push({ skin: item.skin, url: item.url, status: item.status, contentType: item.contentType, error: item.error || null });
}
const coverage = {
  source: 'https://mlbbdex.com/visuels/heros/{hero}/illustrations/{skin}.webp',
  checkedAt: new Date().toISOString(),
  total: results.length,
  okImageWebp: results.filter((item) => item.ok).length,
  missing: results.filter((item) => !item.ok).length,
  coveragePercent: results.length ? Number((100 * results.filter((item) => item.ok).length / results.length).toFixed(2)) : 0,
  statusCounts: Object.fromEntries([...new Set(results.map((item) => item.status))].map((status) => [String(status), results.filter((item) => item.status === status).length])),
  missingByHero,
  results,
};
await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, `${JSON.stringify(coverage, null, 2)}\n`);
console.log(JSON.stringify({ total: coverage.total, okImageWebp: coverage.okImageWebp, missing: coverage.missing, coveragePercent: coverage.coveragePercent, statusCounts: coverage.statusCounts, report: outPath }, null, 2));
