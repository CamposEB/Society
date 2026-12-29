import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const routePath = new URL('../functions/img/cdn/[host]/[[path]].js', import.meta.url);
const routeSource = await readFile(routePath, 'utf8');
const { onRequest } = await import(`data:text/javascript;base64,${Buffer.from(routeSource).toString('base64')}`);
const path = '/img/cdn/esportpedia.b-cdn.net/mlbbhub/skins/miya/Miya-Test.webp';
const request = (url = `https://site.test${path}`, method = 'GET') => new Request(url, { method });

test('GET encaminha host autorizado e mantém tipo e cache', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamUrl;
  globalThis.fetch = async (url) => {
    upstreamUrl = url;
    return new Response('webp-bytes', { status: 200, headers: { 'Content-Type': 'image/webp' } });
  };
  try {
    const response = await onRequest({ request: request() });
    assert.equal(upstreamUrl, 'https://esportpedia.b-cdn.net/mlbbhub/skins/miya/Miya-Test.webp');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/webp');
    assert.match(response.headers.get('Cache-Control'), /max-age=2592000/);
    assert.equal(await response.text(), 'webp-bytes');
  } finally { globalThis.fetch = originalFetch; }
});

test('HEAD é encaminhado sem corpo', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.method, 'HEAD');
    return new Response(null, { status: 200, headers: { 'Content-Type': 'image/png' } });
  };
  try {
    const url = request().url;
    const response = await onRequest({ request: request(url, 'HEAD') });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '');
  } finally { globalThis.fetch = originalFetch; }
});

for (const badPath of [
  '/img/cdn/evil.example/a.webp',
  '/img/cdn/esportpedia.b-cdn.net/a/../b.webp',
  '/img/cdn/esportpedia.b-cdn.net/a/%2e%2e/b.webp',
  '/img/cdn/esportpedia.b-cdn.net/https%3A%2F%2Fevil.example/a.webp',
]) {
  test(`rejeita caminho fora do escopo: ${badPath}`, async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error('fetch não deveria ser chamado'); };
    try {
      const response = await onRequest({ request: request(`https://site.test${badPath}`) });
      assert.equal(response.status, 404);
      assert.match(response.headers.get('Content-Type'), /^text\/plain/);
    } finally { globalThis.fetch = originalFetch; }
  });
}

test('método diferente de GET/HEAD retorna 405', async () => {
  const url = request().url;
  const response = await onRequest({ request: request(url, 'POST') });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'GET, HEAD');
});

test('origem 404 retorna 404 real, nunca HTML', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('<html>missing</html>', { status: 404, headers: { 'Content-Type': 'text/html' } });
  try {
    const response = await onRequest({ request: request() });
    assert.equal(response.status, 404);
    assert.match(response.headers.get('Content-Type'), /^text\/plain/);
    assert.equal(await response.text(), 'Not Found');
  } finally { globalThis.fetch = originalFetch; }
});
