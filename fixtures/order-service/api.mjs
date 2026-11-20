import { OrderError } from './orders.mjs';

export async function handleOrderRequest(request, store) {
  if (new URL(request.url).pathname !== '/orders') {
    return Response.json({ error: 'Route not found.' }, { status: 404 });
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, {
      status: 405,
      headers: { Allow: 'POST' },
    });
  }

  let order;
  try {
    order = await request.json();
  } catch {
    return Response.json({ error: 'The request body must be valid JSON.' }, { status: 400 });
  }

  try {
    const result = store.create(request.headers.get('idempotency-key'), order ?? {});
    return Response.json(result.order, { status: result.created ? 201 : 200 });
  } catch (error) {
    if (!(error instanceof OrderError)) throw error;
    return Response.json({ error: error.message }, { status: error.status });
  }
}
