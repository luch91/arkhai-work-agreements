import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/wallet.mjs', ['wallet.mjs', 'text/javascript']],
  ['/session.mjs', ['session.mjs', 'text/javascript']],
  ['/records.mjs', ['records.mjs', 'text/javascript']],
]);

createServer(async (request, response) => {
  const asset = assets.get(request.url);
  if (!asset || request.method !== 'GET') {
    response.writeHead(404).end();
    return;
  }
  const [filename, contentType] = asset;
  const bytes = await readFile(new URL(`../../app/public/${filename}`, import.meta.url));
  response.writeHead(200, { 'content-type': `${contentType}; charset=utf-8` }).end(bytes);
}).listen(Number(process.env.THESMIA_BROWSER_PORT ?? 4173), '127.0.0.1');
