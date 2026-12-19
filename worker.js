const STATIC_ASSET_EXT_RE =
  /\.(wasm|js|mjs|cjs|onnx|bin|css|map|json|png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot)$/i;

const HF_PROXY_PREFIX = '/hf/';
const HF_UPSTREAM_ORIGIN = 'https://huggingface.co';
const ALLOWED_HF_MODEL_PREFIX = 'onnx-community/Kokoro-82M-v1.0-ONNX/';
const HF_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';

const ALLOWED_REQUEST_HEADERS = [
  'range',
  'if-range',
  'if-none-match',
  'if-modified-since',
];

const ALLOWED_RESPONSE_HEADERS = [
  'content-type',
  'content-range',
  'accept-ranges',
  'etag',
  'last-modified',
];

function buildCorsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range',
    'Access-Control-Expose-Headers':
      'Content-Length, Content-Range, Accept-Ranges, ETag, Content-Type',
    ...extra,
  };
}

function resolveAllowedHfUrl(url) {
  const rawPath = url.pathname.slice(HF_PROXY_PREFIX.length);
  if (!rawPath) return { error: 'Missing model path.', status: 400 };

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    return { error: 'Malformed URL encoding.', status: 400 };
  }

  // Block path traversal, backslashes, null bytes, or encoded slashes
  if (
    decodedPath.includes('\\') ||
    decodedPath.includes('\0') ||
    rawPath.includes('\\') ||
    /%2f|%5c/i.test(rawPath) ||
    decodedPath.split('/').some((seg) => seg === '.' || seg === '..') ||
    rawPath.split('/').some((seg) => seg === '.' || seg === '..')
  ) {
    return { error: 'Invalid path.', status: 400 };
  }

  // Strict allowlist: only Kokoro-82M-v1.0-ONNX files may be proxied
  if (!decodedPath.startsWith(ALLOWED_HF_MODEL_PREFIX)) {
    return {
      error: `Forbidden path. Only ${ALLOWED_HF_MODEL_PREFIX}* is allowed.`,
      status: 403,
    };
  }

  const upstreamUrl = new URL(`${HF_UPSTREAM_ORIGIN}/${rawPath}${url.search}`);
  if (
    upstreamUrl.protocol !== 'https:' ||
    upstreamUrl.origin !== HF_UPSTREAM_ORIGIN ||
    !upstreamUrl.pathname.startsWith(`/${ALLOWED_HF_MODEL_PREFIX}`)
  ) {
    return { error: 'Forbidden upstream target.', status: 403 };
  }

  return { upstreamUrl };
}

async function handleHfProxy(request, url) {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(),
    });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: buildCorsHeaders({
        Allow: 'GET, HEAD, OPTIONS',
        'Cache-Control': 'no-store',
      }),
    });
  }

  const resolved = resolveAllowedHfUrl(url);
  if (resolved.error) {
    return new Response(resolved.error, {
      status: resolved.status,
      headers: buildCorsHeaders({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      }),
    });
  }

  const upstreamHeaders = new Headers();
  upstreamHeaders.set('User-Agent', 'Resonance-VoiceStudio/1.0');
  for (const name of ALLOWED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) upstreamHeaders.set(name, value);
  }

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(resolved.upstreamUrl.href, {
      method: request.method,
      headers: upstreamHeaders,
      redirect: 'follow',
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return new Response(
      `Upstream fetch failed for ${resolved.upstreamUrl.href}: ${reason}`,
      {
        status: 502,
        headers: buildCorsHeaders({
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        }),
      }
    );
  }

  const responseHeaders = new Headers(
    buildCorsHeaders({
      'Cache-Control': upstreamResponse.ok ? HF_CACHE_CONTROL : 'no-store',
    })
  );

  for (const name of ALLOWED_RESPONSE_HEADERS) {
    const value = upstreamResponse.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }

  // Only forward Content-Length when body is not content-encoded, avoiding
  // length mismatches if runtime transparently decompresses gzip/br responses.
  const contentEncoding = upstreamResponse.headers.get('content-encoding');
  const contentLength = upstreamResponse.headers.get('content-length');
  if (
    contentLength &&
    (!contentEncoding || contentEncoding.toLowerCase() === 'identity')
  ) {
    responseHeaders.set('Content-Length', contentLength);
  }

  return new Response(request.method === 'HEAD' ? null : upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Same-origin proxy for Kokoro model & voice files (run_worker_first: ["/hf/*"])
    if (url.pathname.startsWith(HF_PROXY_PREFIX)) {
      return handleHfProxy(request, url);
    }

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
