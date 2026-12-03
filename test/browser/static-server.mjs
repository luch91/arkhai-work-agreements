import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/wallet.mjs', ['wallet.mjs', 'text/javascript']],
  ['/session.mjs', ['session.mjs', 'text/javascript']],
  ['/records.mjs', ['records.mjs', 'text/javascript']],
  ['/workflows.mjs', ['workflows.mjs', 'text/javascript']],
  ['/reference-case.mjs', ['reference-case.mjs', 'text/javascript']],
  ['/connector.mjs', ['connector.mjs', 'text/javascript']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']],
]);

createServer(async (request, response) => {
  const generated = /^\/wallet-kit\/[a-zA-Z0-9_.-]+$/.test(request.url)
    ? [request.url.slice(1), request.url.endsWith('.json') ? 'application/json' : request.url.endsWith('.css') ? 'text/css' : 'text/javascript'] : null;
  const asset = assets.get(new URL(request.url,'http://localhost').pathname) || generated;
  if (!asset || request.method !== 'GET') {
    response.writeHead(404).end();
    return;
  }
  const [filename, contentType] = asset;
  const bytes = await readFile(new URL(`../../app/public/${filename}`, import.meta.url));
  response.writeHead(200, { 'content-type': `${contentType}; charset=utf-8` }).end(bytes);
}).listen(Number(process.env.THESMIA_BROWSER_PORT ?? 4173), '127.0.0.1');
