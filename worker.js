const STATIC_ASSET_EXT_RE =
  /\.(wasm|js|mjs|cjs|onnx|bin|css|map|json|png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot)$/i;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Existing static files in dist/ are served directly by Cloudflare Workers
    // Static Assets before this handler runs (not_found_handling: "none").
    // Never fall back to index.html for missing binary, script, model, or asset files.
    if (STATIC_ASSET_EXT_RE.test(url.pathname)) {
      return new Response(`Asset not found: ${url.pathname}`, {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Not Found', { status: 404 });
    }

    // Serve root index.html for client-side SPA routes without redirecting.
    return env.ASSETS.fetch(
      new Request(new URL('/', request.url), {
        method: request.method,
      })
    );
  },
};
