import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACKEND_ORIGIN, onRequest } from '../functions/api/[[path]].js';

test('Pages forwards API requests to the unchanged Worker without changing authentication messages', async () => {
  const originalFetch = globalThis.fetch;
  let observed;
  globalThis.fetch = async request => {
    observed = request;
    return Response.json({ proxied: true }, { headers: { 'x-request-id': 'backend-request' } });
  };
  try {
    const response = await onRequest({ request: new Request('https://thesmia.pages.dev/api/agreements/pilot?view=full', {
      headers: { authorization: 'Bearer test-token', origin: 'https://thesmia.pages.dev', 'x-client': 'pages-test' },
    }) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-request-id'), 'backend-request');
    assert.equal(observed.url, `${BACKEND_ORIGIN}/api/agreements/pilot?view=full`);
    assert.equal(observed.headers.get('authorization'), 'Bearer test-token');
    assert.equal(observed.headers.get('x-client'), 'pages-test');
    assert.equal(observed.headers.get('origin'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
