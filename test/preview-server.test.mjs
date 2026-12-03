import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previewServer } from '../scripts/preview.mjs';

test('preview forwards wallet challenge and session headers through the API proxy', async () => {
  let observed;
  const server = previewServer(async ({ request }) => {
    observed = { url: request.url, auth: request.headers.get('authorization'), body: await request.json() };
    return Response.json({ id: 'challenge', message: 'Sign in' }, { headers: { 'x-request-id': 'preview-check' } });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/api/auth/challenge`, { method: 'POST',
      headers: { authorization: 'Bearer fixture', 'content-type': 'application/json' },
      body: JSON.stringify({ wallet: '0xfixture' }) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-request-id'), 'preview-check');
    assert.deepEqual(await response.json(), { id: 'challenge', message: 'Sign in' });
    assert.equal(observed.auth, 'Bearer fixture');
    assert.deepEqual(observed.body, { wallet: '0xfixture' });
    assert(observed.url.endsWith('/api/auth/challenge'));
    assert.equal((await fetch(`${base}/`)).status, 200);
    assert.equal((await fetch(`${base}/style.css?v=1`)).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('preview returns a useful JSON error when its upstream is unavailable', async () => {
  const server = previewServer(async () => { throw new Error('Unavailable'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /could not be reached/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
