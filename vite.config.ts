import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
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
