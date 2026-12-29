#!/usr/bin/env node
// Check coverage first; pass --write to update JSON only after reviewing the report.
// Source: public MLBB Dex hero pages, /pt/heroes/<slug> and /en/heroes/<slug>.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = ['docs/data/official/pt', 'docs/data/official'];
const reportPath = path.join(root, 'reports/mlbbdex-lore-coverage.json');
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const strip = (s) => decode(s.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
const slug = (s, file) => file.toLowerCase() === 'change' ? 'chang-e' : file.toLowerCase();
function biography(html, lang) {
  const heading = lang === 'pt' ? 'Hist[oó]ria' : 'Story';
  const top = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)];
  const matches = top.filter((m) => new RegExp('^' + heading + '$', 'i').test(strip(m[1])));
  if (!matches.length) return [];
  const start = matches[matches.length - 1].index + matches[matches.length - 1][0].length;
  const tail = html.slice(start);
  const nextTop = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(tail);
  const story = nextTop ? tail.slice(0, nextTop.index) : tail;
  // Newer pages put the biography paragraphs directly below a duplicated
  // “História” h2; older pages use a character-specific h3 first. Keep either.
  const sub = /<h3[^>]*>[\s\S]*?<\/h3>/i.exec(story);
  const section = sub ? story.slice(sub.index + sub[0].length) : story;
  return [...section.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => strip(m[1])).filter((p) => p.length > 80);
}
const files = await fs.readdir(path.join(root, dirs[0]));
const heroes = files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
async function fetchHero(file) {
  const ptFile = path.join(root, dirs[0], file + '.json');
  const enFile = path.join(root, dirs[1], file + '.json');
  const ptJson = JSON.parse(await fs.readFile(ptFile, 'utf8'));
  const enJson = JSON.parse(await fs.readFile(enFile, 'utf8'));
  const name = ptJson.hero?.name || enJson.hero?.name || file;
  const row = { file, name, slug: slug(name, file), pt: [], en: [], errors: [], evidence: {} };
  for (const lang of ['pt', 'en']) {
    try {
      let response;
      for (let attempt = 0; attempt < 4; attempt++) {
        response = await fetch(`https://mlbbdex.com/${lang}/heroes/${row.slug}`, { headers: { 'user-agent': 'SocietyMLBB-lore-export/1.1' }, signal: AbortSignal.timeout(30000) });
        if (response.ok || ![429, 500, 502, 503, 504].includes(response.status)) break;
        await response.body?.cancel();
        await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
      }
      row.evidence[lang] = { status: response.status, url: response.url };
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.text();
      const hs = [...html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi)].map((m) => strip(m[1])).filter(Boolean);
      row.evidence[lang].headings = hs.filter((h) => /story|hist[oó]ria|biograf/i.test(h)).slice(0, 6);
      row[lang] = biography(html, lang);
      row.evidence[lang].paragraphs = row[lang].length;
      row.evidence[lang].sample = row[lang][0]?.slice(0, 180) || '';
    } catch (e) { row.errors.push(`${lang}: ${e.message}`); }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return row;
}
const result = new Array(heroes.length);
let nextHero = 0;
async function worker() {
  while (true) {
    const i = nextHero++;
    if (i >= heroes.length) return;
    result[i] = await fetchHero(heroes[i]);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
const complete = (paragraphs) => paragraphs.length >= 2 || paragraphs.reduce((sum, p) => sum + p.length, 0) >= 500;
const summary = { source: 'https://mlbbdex.com/{lang}/heroes/{slug}', heroes: result.length,
  pt_complete: result.filter((r) => complete(r.pt)).length, en_complete: result.filter((r) => complete(r.en)).length,
  missing: result.filter((r) => !complete(r.pt) || !complete(r.en)).map((r) => ({ hero: r.name, pt: complete(r.pt), en: complete(r.en), errors: r.errors })),
  checked_at: new Date().toISOString() };
await fs.mkdir(path.dirname(reportPath), { recursive: true });
await fs.writeFile(reportPath, JSON.stringify({ summary, entries: result }, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
if (process.argv.includes('--write')) {
  for (const row of result) {
    for (const [lang, dir] of [['pt', dirs[0]], ['en', dirs[1]]]) {
      if (!complete(row[lang])) continue;
      const target = path.join(root, dir, row.file + '.json');
      const data = JSON.parse(await fs.readFile(target, 'utf8'));
      data.lore = { ...(data.lore || {}), full: row[lang] };
      await fs.writeFile(target, JSON.stringify(data, null, 2) + '\n');
    }
  }
  console.log('JSON atualizados; relatório preservado em reports/mlbbdex-lore-coverage.json');
} else console.log('Modo relatório: revise a cobertura antes de executar com --write.');
