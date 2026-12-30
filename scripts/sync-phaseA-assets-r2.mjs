#!/usr/bin/env node
// Mirror verified Dori and battle-spell WebP files from MLBB Dex into R2.
// Sources were enumerated from the live pages listed below; the script checks
// each response and optimizes to WebP before an idempotent object put.
// Dori: https://mlbbdex.com/en/heroes/dori
// Spells: https://mlbbdex.com/pt/spells
// Shop illustrations are verified live product images from PNGAll, Kaleoz,
// GML Store, MLBB Dex (Moonton-credit skin artwork), and VCGamers. No price
// is included in the displayed image assets.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shopOnly = process.argv.includes('--shop-only');
const doriOnly = process.argv.includes('--dori-only');
const files = [
  ['dori/hero/portrait.webp', 'https://mlbbdex.com/visuels/heros/dori/portrait.webp'],
  ['dori/hero/illustration.webp', 'https://mlbbdex.com/visuels/heros/dori/illustrations/shepherd-of-smiles.webp'],
  ['dori/skins/original.webp', 'https://mlbbdex.com/visuels/heros/dori/portrait.webp'],
  ['dori/skins/seabreeze-whimsy-illustration.webp', 'https://mlbbdex.com/visuels/heros/dori/illustrations/shepherd-of-smiles.webp'],
  ['dori/skills/merry-mark.webp', 'https://mlbbdex.com/visuels/competences/merry-mark.webp'],
  ['dori/skills/timid-courage.webp', 'https://mlbbdex.com/visuels/competences/timid-courage.webp'],
  ['dori/skills/banner-twirl.webp', 'https://mlbbdex.com/visuels/competences/banner-twirl.webp'],
  ['dori/skills/starlit-parade.webp', 'https://mlbbdex.com/visuels/competences/starlit-parade.webp'],
  ...['aegis','arrival','execute','flameshot','flicker','inspire','petrify','purify','retribution','revitalize','sprint','vengeance']
    .map((spell) => [`spells/${spell}.webp`, `https://mlbbdex.com/visuels/sorts/${spell}.webp`]),
  ['shop/diamonds.webp', 'https://www.pngall.com/wp-content/uploads/18/Mobile-Legends-Diamond-Icon-PNG-thumb.png'],
  ['shop/weekly-pass.webp', 'https://kaleoz-media.oss-ap-southeast-1.aliyuncs.com/kaleoz-store/202502/oss-03fd78c2f7a318cddc4af6907e0ee33d.jpg'],
  ['shop/monthly-pass.webp', 'https://cdn.salla.sa/pQpYdp/2e7a6b4a-ad59-4e3a-87b8-3470f7dcfcd7-500x500-8y6QjhTMIfTfyH2Lmpirr0bR7L7hqbNcr8PHOO61.jpg'],
  ['shop/skin.webp', 'https://mlbbdex.com/visuels/heros/roger/skins/395-phantom-hunter.webp'],
  ['shop/starlight.webp', 'https://cdn.vcgamers.com/variant-master/temp/7b90157c-340e-4557-b0e5-3df090701703.png'],
].filter(([key]) => (!shopOnly || key.startsWith('shop/')) && (!doriOnly || key.startsWith('dori/')));
const allowedHosts = new Set(['mlbbdex.com', 'www.pngall.com', 'kaleoz-media.oss-ap-southeast-1.aliyuncs.com', 'cdn.salla.sa', 'cdn.vcgamers.com']);
const wrangler = path.join(root, 'node_modules/wrangler/bin/wrangler.js');
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'society-phasea-r2-'));
const report = [];
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], { cwd: root, shell: false, windowsHide: true,
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (d) => { output += d.toString(); });
    child.stderr.on('data', (d) => { output += d.toString(); });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`wrangler R2 falhou (${code}): ${output.slice(-800)}`)));
  });
}
try {
  for (const [key, url] of files) {
    try {
      const response = await fetch(url, { headers: { Accept: 'image/webp' }, signal: AbortSignal.timeout(30000) });
      const type = (response.headers.get('content-type') || '').split(';')[0].toLowerCase();
      if (!response.ok || !type.startsWith('image/') || !allowedHosts.has(new URL(response.url).hostname)) throw new Error(`fonte recusada: ${response.status} ${type}`);
      const input = Buffer.from(await response.arrayBuffer());
      const output = await sharp(input, { failOn: 'error' }).rotate().resize({ width: 640, withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toBuffer();
      const file = path.join(tmp, `${report.length}.webp`);
      await fs.writeFile(file, output);
      await run(['r2', 'object', 'put', `mlbb-society/assets/${key}`, '--file', file, '--remote', '--content-type', 'image/webp', '--cache-control', 'public, max-age=31536000, immutable']);
      report.push({ key, source: url, status: 'uploaded', originalBytes: input.length, optimizedBytes: output.length });
      console.log(`ok ${key} ${input.length} -> ${output.length}`);
    } catch (error) {
      report.push({ key, source: url, status: 'failed', error: error.message });
      console.error(`falhou ${key}: ${error.message}`);
    }
  }
} finally { await fs.rm(tmp, { recursive: true, force: true }); }
await fs.mkdir(path.join(root, 'reports'), { recursive: true });
await fs.writeFile(path.join(root, 'reports/phaseA-r2-assets.json'), JSON.stringify({ checkedAt: new Date().toISOString(), uploaded: report.filter(x => x.status === 'uploaded').length,
  failed: report.filter(x => x.status !== 'uploaded').length, originalBytes: report.reduce((n, x) => n + (x.originalBytes || 0), 0), optimizedBytes: report.reduce((n, x) => n + (x.optimizedBytes || 0), 0), files: report }, null, 2) + '\n');
if (report.some(x => x.status !== 'uploaded')) process.exitCode = 1;
