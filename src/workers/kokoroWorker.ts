import type {
  BackendPreference,
  ComputeBackend,
  FileProgress,
  QuantizationDtype,
  RawVoiceEntry,
} from '../types/tts';

const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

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
      const { KokoroTTS } = await import('kokoro-js');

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
        for (const key of Object.keys(files)) delete files[key];
        workerScope.postMessage({
          type: 'model-progress',
          payload: {
            message: `WebGPU unavailable (${err instanceof Error ? err.message : 'fallback'}). Switching to WebAssembly (${fallbackDtype})...`,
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
    const errorMessage =
      err instanceof Error
        ? err.message
        : typeof err === 'string'
        ? err
        : 'An unexpected error occurred in the local speech engine.';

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
