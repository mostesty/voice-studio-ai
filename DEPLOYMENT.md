# Deploying Resonance (Voice Studio AI) to Cloudflare

Resonance is a 100% static single-page application powered by **Kokoro-82M** (`kokoro-js` + Transformers.js). All speech synthesis executes inside the visitor's browser via **WebGPU** with automatic **WebAssembly (WASM)** fallback. No Node.js backend, API keys, or environment variables are required.

## Option 1: Cloudflare Workers Static Assets (`npx wrangler deploy`)

This repository includes `wrangler.jsonc` configured for Cloudflare Workers Static Assets:

```jsonc
{
  "name": "voice-studio-ai",
  "main": "./worker.js",
  "compatibility_date": "2026-12-18",
  "assets": {
    "directory": "./dist",
    "binding": "ASSETS",
    "not_found_handling": "none",
    "run_worker_first": ["/hf/*"]
  }
}
```

- **Build command:** `bun run build` (or `npm run build`)
- **Deploy command:** `npx wrangler deploy`
- **SPA Routing & Model Proxy:** Existing static assets (including `/ort/ort-wasm-simd-threaded.jsep.wasm` and `/ort/ort-wasm-simd-threaded.jsep.mjs`) are served directly by Cloudflare Workers Static Assets without invoking `worker.js`. Requests to `/hf/*` invoke `worker.js` first to stream public `onnx-community/Kokoro-82M-v1.0-ONNX/` files from Hugging Face on the same origin (avoiding CORS blocks). Missing `.wasm`, `.js`, `.mjs`, `.onnx`, and other static asset paths return a real `404` via `worker.js` instead of `index.html`, while navigation routes fall back to `/`. Do **not** add a `public/_redirects` catch-all rule (`/* /index.html 200`), which triggers Cloudflare error `100324`.
- **Important:** Make sure `"name"` in `wrangler.jsonc` matches the Worker name in your Cloudflare Dashboard.

## Option 2: Cloudflare Pages

| Setting | Value |
| :--- | :--- |
| Framework preset | `Vite` |
| Build command | `bun run build` (or `npm run build`) |
| Build output directory | `dist` |
| Environment variable `NODE_VERSION` | `20` (recommended) |

Deploy via CLI:

```bash
bun run build
npx wrangler pages deploy dist --project-name=voice-studio-ai
```

Cloudflare Pages automatically serves `index.html` for unknown SPA routes when no `404.html` or conflicting `_redirects` rule is present.

## Production Notes

- **Static Headers (`public/_headers`):** Applies security headers and immutable caching for Vite-hashed `/assets/*` bundles (including the lazy-loaded Kokoro worker chunks) without blocking cross-origin fetches to Hugging Face Hub or jsDelivr.
- **Lazy Model Caching:** Kokoro-82M weights download from Hugging Face (`onnx-community/Kokoro-82M-v1.0-ONNX`) only when a user requests speech generation or preview, then stay cached in the browser Cache Storage API (`transformers-cache` and `kokoro-voices`).
- **Local Persistence:** Generated WAV clips are stored locally in IndexedDB (`resonance_audio_db`), and settings are stored in `localStorage`.
- **Auto Minify:** If using a custom domain proxied through Cloudflare, keep Cloudflare's legacy **Auto Minify (JS)** disabled because Vite already minifies and splits the Web Worker and ONNX bundles.
