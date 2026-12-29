#!/usr/bin/env node
// Smoke test the Pages Function with a byte-for-byte local copy of an R2 sample.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = path.join(root, 'node_modules/wrangler/bin/wrangler.js');
const temp = await mkdtemp(path.join(os.tmpdir(), 'society-r2-route-'));
const source = path.join(temp, 'sample.webp');
const persist = path.join(temp, 'state');
const port = 8792;
const route = `http://127.0.0.1:${port}/img/skins/miya/jungle-ranger.webp`;
const env = { ...process.env, WRANGLER_HIDE_BANNER: 'true' };
function command(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], { cwd: root, windowsHide: true, shell: false, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { out += d.toString(); });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve(out) : reject(new Error(`Wrangler falhou (${code}): ${out.slice(-1000)}`)));
  });
}
let server;
let log = '';
try {
  await command(['r2', 'object', 'get', 'mlbb-society/skins/miya/jungle-ranger.webp', '--remote', '--file', source]);
  await command(['r2', 'object', 'put', 'mlbb-society/skins/miya/jungle-ranger.webp', '--local', '--persist-to', persist, '--file', source, '--content-type', 'image/webp']);
  server = spawn(process.execPath, [wrangler, 'pages', 'dev', 'docs', '--port', String(port), '--persist-to', persist], { cwd: root, windowsHide: true, shell: false, env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (d) => { log += d.toString(); });
  server.stderr.on('data', (d) => { log += d.toString(); });
  let ready = false;
  for (let i = 0; i < 45; i++) {
    if (server.exitCode !== null) throw new Error(`Pages dev encerrou: ${log.slice(-1500)}`);
    try { const r = await fetch(`http://127.0.0.1:${port}/`); if (r.status < 500) { ready = true; break; } } catch { /* subindo */ }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error(`Pages dev não iniciou: ${log.slice(-1500)}`);
  const get = await fetch(route);
  const bytes = Buffer.from(await get.arrayBuffer());
  const head = await fetch(route, { method: 'HEAD' });
  const expected = await readFile(source);
  const result = {
    route: '/img/skins/miya/jungle-ranger.webp', getStatus: get.status,
    getContentType: get.headers.get('content-type'), headStatus: head.status,
    headContentType: head.headers.get('content-type'), bytes: bytes.length,
    sha256MatchesRemoteObject: createHash('sha256').update(bytes).digest('hex') === createHash('sha256').update(expected).digest('hex'),
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.getStatus !== 200 || result.headStatus !== 200 || !result.getContentType?.startsWith('image/webp') || !result.headContentType?.startsWith('image/webp') || !result.sha256MatchesRemoteObject) process.exitCode = 1;
} finally {
  if (server) { server.kill(); await new Promise((resolve) => server.once('close', resolve)); }
  for (let attempt = 0; attempt < 6; attempt++) {
    try { await rm(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 }); break; }
    catch (error) {
      if (attempt === 5) console.warn(`Diretório temporário bloqueado; limpeza pode ser refeita: ${error.code || error.message}`);
      else await new Promise((resolve) => setTimeout(resolve, 750));
    }
  }
}
