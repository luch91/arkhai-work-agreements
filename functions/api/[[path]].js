const BACKEND_ORIGIN = 'https://arkhai-work-agreements.uhlor-metreome.workers.dev';

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  const target = new URL(`${incoming.pathname}${incoming.search}`, BACKEND_ORIGIN);
  const upstream = new Request(target, request);

  // The Worker remains the authentication and API trust boundary. Remove the
  // public Pages origin so its existing same-origin guard and signed-message
  // domain separator remain unchanged.
  for (const header of ['origin', 'host', 'cf-connecting-ip', 'cf-ray', 'cf-visitor']) {
    upstream.headers.delete(header);
  }

  return fetch(upstream);
}

export { BACKEND_ORIGIN };
