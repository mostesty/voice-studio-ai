# Deploying Resonance to Cloudflare Pages

Resonance is a 100% static single-page application powered by **Kokoro-82M** (`kokoro-js` + Transformers.js). All speech synthesis executes inside the visitor's browser via **WebGPU** with automatic **WebAssembly (WASM)** fallback. No Node.js backend, API keys, or environment variables are required.

## Build Settings

| Setting | Value |
| :--- | :--- |
| Framework preset | `Vite` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variable `NODE_VERSION` | `20` (recommended) |

## Deploy via Git (Recommended)

1. Push this repository to GitHub or GitLab.
2. Open the **Cloudflare Dashboard** and navigate to **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select the repository and enter the build settings above (`npm run build` and `dist`).
4. Add environment variable `NODE_VERSION` = `20`.
5. Click **Save and Deploy**.

## Deploy via Wrangler CLI

```bash
npm install
npm run build
npx wrangler pages deploy dist --project-name=resonance-tts
```

## Notes for Production

- **Automatic Caching:** Model weights are downloaded lazily from Hugging Face (`onnx-community/Kokoro-82M-v1.0-ONNX`) only when a user requests speech generation or voice preview. Files are cached locally via the browser Cache Storage API (`transformers-cache` and `kokoro-voices`).
- **Auto Minify:** If using a custom domain proxied through Cloudflare, keep Cloudflare's legacy **Auto Minify (JS)** disabled because Vite already minifies and splits the Web Worker and ONNX bundles cleanly.
- **Included Static Files:**
  - `public/_headers` sets long-term immutable caching for Vite-hashed `/assets/*` bundles without breaking cross-origin fetches to Hugging Face Hub or jsDelivr.
  - `public/_redirects` routes SPA paths to `index.html`.
- **Local Persistence:** Generated WAV clips are stored in the visitor's browser using IndexedDB (`resonance_audio_db`). Settings are saved in `localStorage`.
