import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {Readable} from 'node:stream';
import type {ReadableStream as NodeReadableStream} from 'node:stream/web';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Serves ONNX Runtime WASM/MJS files locally in dev and copies them into
      // dist/ort/ for production so Kokoro loads matching binaries from the same
      // origin without relying on an external CDN.
      {
        name: 'bundle-ort-wasm-assets',
        configureServer(server) {
          const ortDistDir = path.resolve(__dirname, 'node_modules/onnxruntime-web/dist');
          const allowed = new Set([
            'ort-wasm-simd-threaded.jsep.wasm',
            'ort-wasm-simd-threaded.jsep.mjs',
          ]);
          server.middlewares.use('/ort', (req, res, next) => {
            const rawPath = (req.url || '/').split('?')[0].replace(/^\/+/, '');
            if (!allowed.has(rawPath)) {
              next();
              return;
            }
            const filePath = path.join(ortDistDir, rawPath);
            if (!fs.existsSync(filePath)) {
              next();
              return;
            }
            res.setHeader(
              'Content-Type',
              rawPath.endsWith('.wasm')
                ? 'application/wasm'
                : 'text/javascript; charset=utf-8'
            );
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            fs.createReadStream(filePath).pipe(res);
          });

          // Mirror worker.js /hf/* proxy in local dev/preview (strictly allowlisted).
          const allowedHfPrefix = 'onnx-community/Kokoro-82M-v1.0-ONNX/';
          server.middlewares.use('/hf', async (req, res) => {
            if (req.method === 'OPTIONS') {
              res.statusCode = 204;
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
              res.setHeader('Access-Control-Allow-Headers', 'Range');
              res.end();
              return;
            }
            if (req.method !== 'GET' && req.method !== 'HEAD') {
              res.statusCode = 405;
              res.setHeader('Allow', 'GET, HEAD, OPTIONS');
              res.end('Method Not Allowed');
              return;
            }
            const reqUrl = new URL(req.url || '/', 'http://localhost');
            const rawPath = reqUrl.pathname.replace(/^\/+/, '');
            let decodedPath = '';
            try {
              decodedPath = decodeURIComponent(rawPath);
            } catch {
              res.statusCode = 400;
              res.end('Malformed URL encoding.');
              return;
            }
            if (
              decodedPath.includes('\\') ||
              decodedPath.includes('\0') ||
              rawPath.includes('\\') ||
              /%2f|%5c/i.test(rawPath) ||
              decodedPath.split('/').some((seg) => seg === '.' || seg === '..') ||
              rawPath.split('/').some((seg) => seg === '.' || seg === '..')
            ) {
              res.statusCode = 400;
              res.end('Invalid path.');
              return;
            }
            if (!decodedPath.startsWith(allowedHfPrefix)) {
              res.statusCode = 403;
              res.end(`Forbidden path. Only ${allowedHfPrefix}* is allowed.`);
              return;
            }
            const upstreamUrl = new URL(
              `https://huggingface.co/${rawPath}${reqUrl.search}`
            );
            if (
              upstreamUrl.origin !== 'https://huggingface.co' ||
              !upstreamUrl.pathname.startsWith(`/${allowedHfPrefix}`)
            ) {
              res.statusCode = 403;
              res.end('Forbidden upstream target.');
              return;
            }
            try {
              const headers = new Headers();
              headers.set('User-Agent', 'Resonance-VoiceStudio/1.0');
              for (const name of ['range', 'if-range', 'if-none-match', 'if-modified-since']) {
                const val = req.headers[name];
                if (typeof val === 'string') headers.set(name, val);
              }
              const upstream = await fetch(upstreamUrl.href, {
                method: req.method,
                headers,
                redirect: 'follow',
              });
              res.statusCode = upstream.status;
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader(
                'Cache-Control',
                upstream.ok
                  ? 'public, max-age=86400, stale-while-revalidate=604800'
                  : 'no-store'
              );
              for (const name of [
                'content-type',
                'content-range',
                'accept-ranges',
                'etag',
                'last-modified',
              ]) {
                const val = upstream.headers.get(name);
                if (val) res.setHeader(name, val);
              }
              const enc = upstream.headers.get('content-encoding');
              const len = upstream.headers.get('content-length');
              if (len && (!enc || enc.toLowerCase() === 'identity')) {
                res.setHeader('Content-Length', len);
              }
              if (req.method === 'HEAD' || !upstream.body) {
                res.end();
                return;
              }
              Readable.fromWeb(upstream.body as unknown as NodeReadableStream).pipe(res);
            } catch (err) {
              res.statusCode = 502;
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Cache-Control', 'no-store');
              res.end(
                `Upstream fetch failed: ${err instanceof Error ? err.message : 'Network error'}`
              );
            }
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const ortDistDir = path.resolve(__dirname, 'node_modules/onnxruntime-web/dist');
          const outOrtDir = path.resolve(__dirname, 'dist/ort');
          const files = [
            'ort-wasm-simd-threaded.jsep.wasm',
            'ort-wasm-simd-threaded.jsep.mjs',
          ];
          fs.mkdirSync(outOrtDir, {recursive: true});
          for (const file of files) {
            const src = path.join(ortDistDir, file);
            if (!fs.existsSync(src)) {
              throw new Error(`Missing required ONNX Runtime asset: ${src}`);
            }
            fs.copyFileSync(src, path.join(outOrtDir, file));
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
      exclude: ['kokoro-js'],
    },
    worker: {
      format: 'es' as const,
    },
    build: {
      target: 'esnext',
      chunkSizeWarningLimit: 2500,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules')) {
              if (id.includes('react') || id.includes('react-dom')) {
                return 'react-vendor';
              }
              if (id.includes('lucide-react')) {
                return 'icons-vendor';
              }
              if (id.includes('kokoro.web.js') || id.includes('kokoro-js')) {
                return 'kokoro-engine';
              }
            }
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
        'kokoro-js': path.resolve(__dirname, 'node_modules/kokoro-js/dist/kokoro.web.js'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
