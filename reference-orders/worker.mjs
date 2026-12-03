const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
async function authorised(request, secret) {
  if (!secret) return false;
  const supplied = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(supplied), digest(secret)]);
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0 && supplied.length > 0;
}
async function payload(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 4096) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}export default { async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/health' && request.method === 'GET') return reply({ service: 'reference-orders', storage: 'Cloudflare D1', schemaVersion: 1, sourceCommit: env.SOURCE_COMMIT ?? null });
  if (!await authorised(request, env.ORDER_API_TOKEN)) return reply({ error: 'Unauthorized' }, 401);
  if (!env.DB) return reply({ error: 'Database unavailable' }, 503);
  if (url.pathname === '/orders' && request.method === 'POST') {
    const key = request.headers.get('idempotency-key');
    if (!key || !/^[A-Za-z0-9_-]{1,128}$/.test(key)) return reply({ error: 'Valid key required' }, 400);
    const { product, quantity } = await payload(request) ?? {};
    if (typeof product !== 'string' || !product.trim() || product.length > 100 || !Number.isSafeInteger(quantity) || quantity < 1) return reply({ error: 'Invalid order' }, 400);
    try {
      const inserted = await env.DB.prepare('INSERT INTO orders (id,idempotency_key,product,quantity) VALUES (?1,?2,?3,?4) ON CONFLICT(idempotency_key) DO NOTHING RETURNING id,product,quantity').bind(crypto.randomUUID(), key, product, quantity).first();
      if (inserted) return reply(inserted, 201);
      const existing = await env.DB.prepare('SELECT id,product,quantity FROM orders WHERE idempotency_key=?1').bind(key).first();
      if (!existing) return reply({ error: 'Order lookup failed' }, 503);
      if (existing.product !== product || existing.quantity !== quantity) return reply({ error: 'Key belongs to another order' }, 409);
      return reply(existing);
    } catch (error) { console.error(JSON.stringify({ event: 'order_write_failed', message: String(error) })); return reply({ error: 'Order write unavailable' }, 503); }
  }
  if (url.pathname === '/orders/by-key' && request.method === 'GET') {
    const key = url.searchParams.get('key');
    if (!key || !/^[A-Za-z0-9_-]{1,128}$/.test(key)) return reply({ error: 'Valid key required' }, 400);
    try {
      const { results } = await env.DB.prepare('SELECT id,product,quantity FROM orders WHERE idempotency_key=?1').bind(key).all();
      return reply({ key, count: results.length, orders: results });
    } catch (error) { console.error(JSON.stringify({ event: 'order_read_failed', message: String(error) })); return reply({ error: 'Order read unavailable' }, 503); }
  }
  return reply({ error: 'Not found' }, 404);
} };
