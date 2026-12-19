import type {
  BackendPreference,
  ComputeBackend,
  FileProgress,
  QuantizationDtype,
  RawVoiceEntry,
} from '../types/tts';

const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const HF_ALLOWED_ORIGIN = 'https://huggingface.co';
const HF_ALLOWED_PREFIX = `/${KOKORO_MODEL_ID}/`;
const FALLBACK_CDN_WASM_PATHS =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/';
const STRICT_ASSET_EXT_RE = /\.(wasm|mjs|js|onnx|bin)(?:$|\?)/i;

interface FetchFailureInfo {
  url: string;
  status: number | null;
  statusText: string;
  detail?: string;
}

let fetchWrapped = false;
let lastFetchFailure: FetchFailureInfo | null = null;

function extractRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function rewriteHuggingFaceUrl(absoluteUrl: string): string {
  const origin = self.location?.origin;
  if (!origin || origin === 'null') return absoluteUrl;

  try {
    const parsed = new URL(absoluteUrl);
    if (
      parsed.origin === HF_ALLOWED_ORIGIN &&
      parsed.pathname.startsWith(HF_ALLOWED_PREFIX)
    ) {
      return `${origin}/hf${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Leave unparseable URLs unchanged
  }

  return absoluteUrl;
}

function formatFetchFailure(info: FetchFailureInfo): string {
  const statusPart =
    info.status !== null
      ? `HTTP ${info.status}${info.statusText ? ` ${info.statusText}` : ''}`
      : 'no HTTP response';
  const detailPart = info.detail ? ` — ${info.detail}` : '';
  return `Failed to fetch ${info.url} (${statusPart})${detailPart}`;
}

function installFetchDiagnostics(): void {
  if (fetchWrapped || typeof globalThis.fetch !== 'function') return;
  fetchWrapped = true;

  const originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const rawUrl = extractRequestUrl(input);
    let url = rawUrl;
    try {
      url = new URL(rawUrl, self.location.href).href;
    } catch {
      // Keep rawUrl if relative resolution fails
    }

    // kokoro-js does not expose Transformers.js env.remoteHost and hardcodes
    // voices/*.bin URLs to huggingface.co, so route matching Kokoro requests
    // through our same-origin /hf/ proxy here (preserving remotePathTemplate).
    const targetUrl = rewriteHuggingFaceUrl(url);
    const fetchInput: RequestInfo | URL =
      targetUrl !== url
        ? input instanceof Request
          ? new Request(targetUrl, {
              method: input.method,
              headers: input.headers,
              signal: input.signal,
              cache: input.cache,
              credentials: 'same-origin',
            })
          : targetUrl
        : input;

    let response: Response;
    try {
      response = await originalFetch(fetchInput, init);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      const failure: FetchFailureInfo = {
        url: targetUrl,
        status: null,
        statusText: '',
        detail,
      };
      lastFetchFailure = failure;
      throw new Error(formatFetchFailure(failure));
    }

    const isStrictAsset = STRICT_ASSET_EXT_RE.test(targetUrl);
    const contentType = response.headers.get('content-type') || '';

    if (!response.ok) {
      const failure: FetchFailureInfo = {
        url: response.url || targetUrl,
        status: response.status,
        statusText: response.statusText,
      };
      lastFetchFailure = failure;

      // Fail immediately with URL + HTTP status for required runtime/model/voice
      // assets so error pages cannot be cached or parsed as WASM/JS/weights.
      if (isStrictAsset) {
        throw new Error(formatFetchFailure(failure));
      }
      return response;
    }

    // Detect SPA fallback returning index.html for a binary or module asset.
    if (isStrictAsset && contentType.toLowerCase().includes('text/html')) {
      const failure: FetchFailureInfo = {
        url: response.url || targetUrl,
        status: response.status,
        statusText: response.statusText,
        detail: `unexpected Content-Type "${contentType}" (server returned HTML instead of asset)`,
      };
      lastFetchFailure = failure;
      throw new Error(formatFetchFailure(failure));
    }

    return response;
  };
}

function formatWorkerError(err: unknown): string {
  const baseMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : 'An unexpected error occurred in the local speech engine.';

  if (
    lastFetchFailure &&
    !baseMessage.includes(lastFetchFailure.url) &&
    /failed to fetch|load failed|networkerror|fetch/i.test(baseMessage)
  ) {
    return `${formatFetchFailure(lastFetchFailure)} [original error: ${baseMessage}]`;
  }

  return baseMessage;
}

function configureOrtWasmPaths(env: {
  wasmPaths?: string | { mjs?: string | URL; wasm?: string | URL };
}): void {
  const origin = self.location?.origin;
  if (origin && origin !== 'null') {
    const ortBaseUrl = new URL('/ort/', origin).href;
    env.wasmPaths = {
      mjs: `${ortBaseUrl}ort-wasm-simd-threaded.jsep.mjs`,
      wasm: `${ortBaseUrl}ort-wasm-simd-threaded.jsep.wasm`,
    };
  } else {
    env.wasmPaths = FALLBACK_CDN_WASM_PATHS;
  }
}

installFetchDiagnostics();

const workerScope = self as unknown as {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  onmessage: ((event: MessageEvent) => void) | null;
  navigator: Navigator;
};

interface KokoroInstance {
  voices: Readonly<Record<string, RawVoiceEntry>>;
  generate: (
    text: string,
    options?: { voice?: string; speed?: number }
  ) => Promise<{ audio: Float32Array; sampling_rate: number }>;
}

interface WorkerRequestLoad {
  type: 'load';
  backendPreference: BackendPreference;
  dtypePreference: QuantizationDtype;
}

interface WorkerRequestGenerate {
  type: 'generate';
  requestId: string;
  chunks: string[];
  voice: string;
  speed: number;
  backendPreference: BackendPreference;
  dtypePreference: QuantizationDtype;
}

interface WorkerRequestCancel {
  type: 'cancel';
  requestId: string;
}

interface WorkerRequestDispose {
  type: 'dispose';
}

type WorkerRequest =
  | WorkerRequestLoad
  | WorkerRequestGenerate
  | WorkerRequestCancel
  | WorkerRequestDispose;

let ttsInstance: KokoroInstance | null = null;
let loadedBackend: ComputeBackend | null = null;
let loadedDtype: Exclude<QuantizationDtype, 'auto'> | null = null;
let loadingPromise: Promise<void> | null = null;
let cancelledRequestId: string | null = null;

async function hasWebGpu(): Promise<boolean> {
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (!nav || !nav.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

function pickDtype(
  pref: QuantizationDtype,
  backend: ComputeBackend
): Exclude<QuantizationDtype, 'auto'> {
  if (pref !== 'auto') return pref;
  return backend === 'webgpu' ? 'fp32' : 'q8';
}

async function ensureModelLoaded(
  backendPreference: BackendPreference,
  dtypePreference: QuantizationDtype
): Promise<void> {
  const webgpuAvailable = await hasWebGpu();
  const targetBackend: ComputeBackend =
    backendPreference === 'webgpu'
      ? 'webgpu'
      : backendPreference === 'wasm'
      ? 'wasm'
      : webgpuAvailable
      ? 'webgpu'
      : 'wasm';
  const targetDtype = pickDtype(dtypePreference, targetBackend);

  // Reuse already-loaded model if compatible
  if (ttsInstance && loadedBackend === targetBackend && loadedDtype === targetDtype) {
    workerScope.postMessage({
      type: 'model-ready',
      device: loadedBackend,
      dtype: loadedDtype,
      voices: ttsInstance.voices,
    });
    return;
  }

  // If user requested auto and we already fell back to wasm with matching dtype, reuse
  if (
    ttsInstance &&
    backendPreference === 'auto' &&
    loadedBackend === 'wasm' &&
    dtypePreference === 'auto'
  ) {
    workerScope.postMessage({
      type: 'model-ready',
      device: loadedBackend,
      dtype: loadedDtype,
      voices: ttsInstance.voices,
    });
    return;
  }

  if (loadingPromise) {
    await loadingPromise;
    return;
  }

  loadingPromise = (async () => {
    ttsInstance = null;
    loadedBackend = null;
    loadedDtype = null;

    const files: Record<string, FileProgress> = {};
    let sawNetworkDownload = false;

    const emitProgress = (message: string, device: ComputeBackend, dtype: Exclude<QuantizationDtype, 'auto'>, activeFile?: string) => {
      const entries = Object.values(files);
      let loadedBytes = 0;
      let totalBytes = 0;
      for (const f of entries) {
        loadedBytes += f.loaded;
        totalBytes += f.total;
      }

      let overall = 0;
      if (totalBytes > 0) {
        overall = Math.min(99, Math.round((loadedBytes / totalBytes) * 100));
      } else if (entries.length > 0) {
        const sumPct = entries.reduce((acc, f) => acc + f.progress, 0);
        overall = Math.min(99, Math.round(sumPct / entries.length));
      }

      workerScope.postMessage({
        type: 'model-progress',
        payload: {
          message,
          overallProgress: overall,
          activeFile,
          loadedBytes,
          totalBytes,
          isFirstDownload: sawNetworkDownload,
          device,
          dtype,
          files,
        },
      });
    };

    const loadWithBackend = async (device: ComputeBackend, dtype: Exclude<QuantizationDtype, 'auto'>) => {
      workerScope.postMessage({
        type: 'model-progress',
        payload: {
          message:
            device === 'webgpu'
              ? `Initializing Kokoro-82M on WebGPU (${dtype})...`
              : `Initializing Kokoro-82M on WebAssembly (${dtype})...`,
          overallProgress: 2,
          loadedBytes: 0,
          totalBytes: 0,
          isFirstDownload: false,
          device,
          dtype,
          files: {},
        },
      });

      // Dynamic import ensures the Kokoro & Transformers bundle is lazy-loaded
      // and never downloaded until the user requests speech generation.
      const { KokoroTTS, env } = await import('kokoro-js');
      configureOrtWasmPaths(env);

      const instance = (await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
        dtype,
        device,
        progress_callback: (info: Record<string, unknown>) => {
          const status = String(info.status || '');
          const file = String(info.file || '');
          const loaded = typeof info.loaded === 'number' ? info.loaded : 0;
          const total = typeof info.total === 'number' ? info.total : 0;
          const progress = typeof info.progress === 'number' ? info.progress : 0;

          if (status === 'download' || (status === 'progress' && total > 0)) {
            sawNetworkDownload = true;
          }

          if (file) {
            const existing = files[file];
            files[file] = {
              file,
              loaded: loaded || existing?.loaded || 0,
              total: total || existing?.total || 0,
              status,
              progress: status === 'done' ? 100 : progress || existing?.progress || 0,
            };
          }

          if (status === 'ready') {
            emitProgress('Finalizing audio runtime...', device, dtype, file);
          } else if (status === 'progress' || status === 'download') {
            const shortName = file.split('/').pop() || 'model weights';
            emitProgress(
              sawNetworkDownload
                ? `Downloading ${shortName} (cached locally after first run)...`
                : `Loading ${shortName} from browser cache...`,
              device,
              dtype,
              file
            );
          } else if (status === 'initiate') {
            const shortName = file.split('/').pop() || 'asset';
            emitProgress(`Preparing ${shortName}...`, device, dtype, file);
          }
        },
      })) as unknown as KokoroInstance;

      return instance;
    };

    lastFetchFailure = null;

    try {
      if (targetBackend === 'webgpu' && !webgpuAvailable && backendPreference === 'webgpu') {
        throw new Error('WebGPU is not supported in this browser. Switch backend to Auto or WASM in Settings.');
      }

      const instance = await loadWithBackend(targetBackend, targetDtype);
      ttsInstance = instance;
      loadedBackend = targetBackend;
      loadedDtype = targetDtype;
    } catch (err) {
      // Automatic fallback from WebGPU to WASM when backendPreference is 'auto'
      if (backendPreference === 'auto' && targetBackend === 'webgpu') {
        const fallbackDtype = pickDtype(dtypePreference, 'wasm');
        const webgpuReason = formatWorkerError(err);
        lastFetchFailure = null;
        for (const key of Object.keys(files)) delete files[key];
        workerScope.postMessage({
          type: 'model-progress',
          payload: {
            message: `WebGPU unavailable (${webgpuReason}). Switching to WebAssembly (${fallbackDtype})...`,
            overallProgress: 5,
            loadedBytes: 0,
            totalBytes: 0,
            isFirstDownload: sawNetworkDownload,
            device: 'wasm',
            dtype: fallbackDtype,
            files: {},
          },
        });
        const instance = await loadWithBackend('wasm', fallbackDtype);
        ttsInstance = instance;
        loadedBackend = 'wasm';
        loadedDtype = fallbackDtype;
      } else {
        throw err;
      }
    }

    workerScope.postMessage({
      type: 'model-ready',
      device: loadedBackend,
      dtype: loadedDtype,
      voices: ttsInstance.voices,
    });
  })().finally(() => {
    loadingPromise = null;
  });

  await loadingPromise;
}

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  try {
    if (msg.type === 'cancel') {
      cancelledRequestId = msg.requestId;
      return;
    }

    if (msg.type === 'dispose') {
      ttsInstance = null;
      loadedBackend = null;
      loadedDtype = null;
      workerScope.postMessage({ type: 'model-disposed' });
      return;
    }

    if (msg.type === 'load') {
      await ensureModelLoaded(msg.backendPreference, msg.dtypePreference);
      return;
    }

    if (msg.type === 'generate') {
      cancelledRequestId = null;
      lastFetchFailure = null;
      await ensureModelLoaded(msg.backendPreference, msg.dtypePreference);

      if (!ttsInstance || !loadedBackend || !loadedDtype) {
        throw new Error('Speech engine failed to initialize.');
      }

      const totalChunks = msg.chunks.length;
      const sampleBuffers: ArrayBuffer[] = [];
      let samplingRate = 24000;

      for (let i = 0; i < totalChunks; i++) {
        if (cancelledRequestId === msg.requestId) {
          workerScope.postMessage({ type: 'generate-cancelled', requestId: msg.requestId });
          return;
        }

        const chunkText = msg.chunks[i];
        workerScope.postMessage({
          type: 'generate-progress',
          requestId: msg.requestId,
          currentChunk: i + 1,
          totalChunks,
          currentText: chunkText,
          progress: Math.round((i / totalChunks) * 100),
        });

        const result = await ttsInstance.generate(chunkText, {
          voice: msg.voice,
          speed: msg.speed,
        });

        if (cancelledRequestId === msg.requestId) {
          workerScope.postMessage({ type: 'generate-cancelled', requestId: msg.requestId });
          return;
        }

        samplingRate = result.sampling_rate || 24000;
        // Copy into a standalone ArrayBuffer so it can be cleanly transferred
        const copy = new Float32Array(result.audio.length);
        copy.set(result.audio);
        sampleBuffers.push(copy.buffer);
      }

      workerScope.postMessage(
        {
          type: 'generate-complete',
          requestId: msg.requestId,
          sampleBuffers,
          samplingRate,
          device: loadedBackend,
          dtype: loadedDtype,
        },
        // Transfer zero-copy ArrayBuffers to the main thread
        sampleBuffers as unknown as Transferable[]
      );
    }
  } catch (err) {
    const errorMessage = formatWorkerError(err);

    if (msg.type === 'generate') {
      workerScope.postMessage({
        type: 'generate-error',
        requestId: msg.requestId,
        error: errorMessage,
      });
    } else {
      workerScope.postMessage({
        type: 'model-error',
        error: errorMessage,
      });
    }
  }
};
