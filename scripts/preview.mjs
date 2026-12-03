import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { onRequest } from '../functions/api/[[path]].js';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/wallet.mjs', ['wallet.mjs', 'text/javascript']],
  ['/session.mjs', ['session.mjs', 'text/javascript']],
  ['/records.mjs', ['records.mjs', 'text/javascript']],
  ['/workflows.mjs', ['workflows.mjs', 'text/javascript']],
  ['/reference-case.mjs', ['reference-case.mjs', 'text/javascript']],
  ['/connector.mjs', ['connector.mjs', 'text/javascript']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']],
  ['/evidence/idempotency-check.json', ['evidence/idempotency-check.json', 'application/json']],
  ['/evidence/review-and-ci.json', ['evidence/review-and-ci.json', 'application/json']],
  ['/evidence/ci-check.txt', ['evidence/ci-check.txt', 'text/plain']],
]);

export function previewServer(proxy = onRequest) {
  return createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        const headers = new Headers();
        for (const [name, value] of Object.entries(incoming.headers)) {
          if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of incoming) {
          size += chunk.length;
          if (size > 400_000) {
            outgoing.writeHead(413, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'The request is too large.' }));
            return;
          }
          chunks.push(chunk);
        }
        const request = new Request(url, { method: incoming.method, headers,
          ...(!['GET', 'HEAD'].includes(incoming.method) && { body: Buffer.concat(chunks) }),
          signal: AbortSignal.timeout(30_000) });
        const response = await proxy({ request });
        const responseHeaders = Object.fromEntries(response.headers);
        // Fetch decodes compressed responses; Node must frame the decoded bytes.
        for (const header of ['content-encoding', 'content-length', 'transfer-encoding', 'connection']) delete responseHeaders[header];
        responseHeaders['cache-control'] = 'no-store';
        outgoing.writeHead(response.status, responseHeaders);
        outgoing.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      const generated = /^\/wallet-kit\/[a-zA-Z0-9_.-]+$/.test(url.pathname)
        ? [url.pathname.slice(1), url.pathname.endsWith('.json') ? 'application/json' : url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript'] : null;
      const asset = assets.get(url.pathname) || generated;
      if (!asset || incoming.method !== 'GET') {
        outgoing.writeHead(404).end();
        return;
      }
      const [filename, contentType] = asset;
      const bytes = await readFile(new URL(`../app/public/${filename}`, import.meta.url));
      outgoing.writeHead(200, { 'content-type': `${contentType}; charset=utf-8`, 'cache-control': 'no-store' }).end(bytes);
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(502, { 'content-type': 'application/json' });
      outgoing.end(JSON.stringify({ error: 'The agreement service could not be reached. Please retry.' }));
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 4173);
  previewServer().listen(port, '127.0.0.1', () => {
    console.log(`Thesmia: http://localhost:${port}`);
    console.log('API requests use the hosted testnet service. Wallet actions affect live testnet agreements.');
  });
}
