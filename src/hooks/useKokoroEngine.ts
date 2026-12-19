import { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectBrowserCapabilities,
  splitTextIntoChunks,
} from '../lib/capabilities';
import {
  inspectModelCache,
  clearModelCache as clearBrowserModelCache,
} from '../lib/storage';
import { INITIAL_VOICES, normalizeVoiceMap } from '../lib/voices';
import {
  computeWaveformPeaks,
  encodeWav,
  mergePcmChunks,
} from '../lib/wav';
import type {
  AudioRecord,
  BackendPreference,
  BrowserCapabilities,
  CacheStats,
  ComputeBackend,
  GenerationProgress,
  ModelLoadProgress,
  ModelStatus,
  QuantizationDtype,
  RawVoiceEntry,
  VoiceInfo,
} from '../types/tts';

interface UseKokoroEngineOptions {
  backendPreference: BackendPreference;
  dtypePreference: QuantizationDtype;
}

export function useKokoroEngine({
  backendPreference,
  dtypePreference,
}: UseKokoroEngineOptions) {
  const workerRef = useRef<Worker | null>(null);
  const activeRequestRef = useRef<{
    id: string;
    resolve: (result: {
      blob: Blob;
      duration: number;
      sampleRate: number;
      waveform: number[];
      backend: ComputeBackend;
      dtype: Exclude<QuantizationDtype, 'auto'>;
    }) => void;
    reject: (error: Error) => void;
  } | null>(null);
  const loadWaitersRef = useRef<
    Array<{ resolve: () => void; reject: (err: Error) => void }>
  >([]);

  const [capabilities, setCapabilities] = useState<BrowserCapabilities>({
    webgpuSupported: false,
    wasmSupported: true,
    crossOriginIsolated: false,
    recommendedBackend: 'wasm',
    cacheStorageSupported: typeof caches !== 'undefined',
    indexedDbSupported: typeof indexedDB !== 'undefined',
  });
  const [voices, setVoices] = useState<VoiceInfo[]>(INITIAL_VOICES);
  const [voicesFromModel, setVoicesFromModel] = useState(false);
  const [modelStatus, setModelStatus] = useState<ModelStatus>('idle');
  const [activeBackend, setActiveBackend] = useState<ComputeBackend | null>(null);
  const [activeDtype, setActiveDtype] = useState<Exclude<QuantizationDtype, 'auto'> | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [modelProgress, setModelProgress] = useState<ModelLoadProgress | null>(null);
  const [generation, setGeneration] = useState<GenerationProgress>({
    phase: 'idle',
    message: '',
    progress: 0,
  });
  const [cacheStats, setCacheStats] = useState<CacheStats>({
    totalBytes: 0,
    modelBytes: 0,
    voiceBytes: 0,
    entryCount: 0,
    supported: true,
  });

  const refreshCacheStats = useCallback(async () => {
    const stats = await inspectModelCache();
    setCacheStats(stats);
    return stats;
  }, []);

  useEffect(() => {
    let mounted = true;
    detectBrowserCapabilities().then((caps) => {
      if (mounted) setCapabilities(caps);
    });
    refreshCacheStats();
    return () => {
      mounted = false;
    };
  }, [refreshCacheStats]);

  // Terminate worker cleanly on unmount
  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  const ensureWorker = useCallback((): Worker => {
    if (workerRef.current) return workerRef.current;

    if (typeof Worker === 'undefined') {
      throw new Error('Your browser does not support Web Workers required for local speech generation.');
    }

    const worker = new Worker(
      new URL('../workers/kokoroWorker.ts', import.meta.url),
      { type: 'module' }
    );

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data;

      if (data.type === 'model-progress') {
        const payload = data.payload as ModelLoadProgress;
        setModelStatus('loading');
        setModelProgress(payload);
        setModelError(null);
        setGeneration((prev) =>
          prev.phase === 'loading-model'
            ? {
                ...prev,
                message: payload.message,
                progress: payload.overallProgress,
              }
            : prev
        );
        return;
      }

      if (data.type === 'model-ready') {
        setModelStatus('ready');
        setActiveBackend(data.device as ComputeBackend);
        setActiveDtype(data.dtype as Exclude<QuantizationDtype, 'auto'>);
        setModelError(null);
        setModelProgress(null);

        if (data.voices && typeof data.voices === 'object') {
          const dynamicVoices = normalizeVoiceMap(
            data.voices as Record<string, RawVoiceEntry>
          );
          if (dynamicVoices.length > 0) {
            setVoices(dynamicVoices);
            setVoicesFromModel(true);
          }
        }

        refreshCacheStats();
        const waiters = loadWaitersRef.current.splice(0);
        for (const w of waiters) w.resolve();
        return;
      }

      if (data.type === 'model-disposed') {
        setModelStatus('idle');
        setActiveBackend(null);
        setActiveDtype(null);
        setModelProgress(null);
        return;
      }

      if (data.type === 'model-error') {
        const msg = String(data.error || 'Failed to load Kokoro TTS model.');
        setModelStatus('error');
        setModelError(msg);
        setModelProgress(null);
        const waiters = loadWaitersRef.current.splice(0);
        for (const w of waiters) w.reject(new Error(msg));
        return;
      }

      if (data.type === 'generate-progress') {
        if (activeRequestRef.current?.id === data.requestId) {
          setGeneration({
            phase: 'synthesizing',
            message: `Synthesizing segment ${data.currentChunk} of ${data.totalChunks}...`,
            progress: Math.max(5, Math.min(95, Number(data.progress) || 0)),
            currentChunk: data.currentChunk,
            totalChunks: data.totalChunks,
            currentText: data.currentText,
          });
        }
        return;
      }

      if (data.type === 'generate-complete') {
        const active = activeRequestRef.current;
        if (active && active.id === data.requestId) {
          activeRequestRef.current = null;
          setGeneration({
            phase: 'encoding',
            message: 'Encoding WAV audio...',
            progress: 98,
          });

          try {
            const buffers = data.sampleBuffers as ArrayBuffer[];
            const samplingRate = Number(data.samplingRate) || 24000;
            const pcmChunks = buffers.map((buf) => new Float32Array(buf));
            const merged = mergePcmChunks(pcmChunks, samplingRate, 160);
            const blob = encodeWav(merged, samplingRate);
            const duration = merged.length / samplingRate;
            const waveform = computeWaveformPeaks(merged, 96);

            setGeneration({
              phase: 'done',
              message: 'Audio generated successfully.',
              progress: 100,
            });
            refreshCacheStats();

            active.resolve({
              blob,
              duration,
              sampleRate: samplingRate,
              waveform,
              backend: data.device as ComputeBackend,
              dtype: data.dtype as Exclude<QuantizationDtype, 'auto'>,
            });
          } catch (encErr) {
            const errMsg =
              encErr instanceof Error
                ? encErr.message
                : 'Failed to encode generated audio.';
            setGeneration({
              phase: 'error',
              message: errMsg,
              progress: 0,
              error: errMsg,
            });
            active.reject(new Error(errMsg));
          }
        }
        return;
      }

      if (data.type === 'generate-cancelled') {
        const active = activeRequestRef.current;
        if (active && active.id === data.requestId) {
          activeRequestRef.current = null;
          setGeneration({
            phase: 'idle',
            message: 'Generation cancelled.',
            progress: 0,
          });
          active.reject(new Error('Generation cancelled.'));
        }
        return;
      }

      if (data.type === 'generate-error') {
        const active = activeRequestRef.current;
        const msg = String(data.error || 'Speech generation failed.');
        setModelError(msg);
        if (active && active.id === data.requestId) {
          activeRequestRef.current = null;
          setGeneration({
            phase: 'error',
            message: msg,
            progress: 0,
            error: msg,
          });
          active.reject(new Error(msg));
        }
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      const msg = event.message || 'The speech engine worker encountered an error.';
      setModelStatus('error');
      setModelError(msg);
      const waiters = loadWaitersRef.current.splice(0);
      for (const w of waiters) w.reject(new Error(msg));
      if (activeRequestRef.current) {
        const active = activeRequestRef.current;
        activeRequestRef.current = null;
        setGeneration({
          phase: 'error',
          message: msg,
          progress: 0,
          error: msg,
        });
        active.reject(new Error(msg));
      }
    };

    workerRef.current = worker;
    return worker;
  }, [refreshCacheStats]);

  const loadModel = useCallback(async (): Promise<void> => {
    const worker = ensureWorker();
    setModelStatus('loading');
    setModelError(null);

    return new Promise<void>((resolve, reject) => {
      loadWaitersRef.current.push({ resolve, reject });
      worker.postMessage({
        type: 'load',
        backendPreference,
        dtypePreference,
      });
    });
  }, [backendPreference, dtypePreference, ensureWorker]);

  const synthesize = useCallback(
    async (params: {
      text: string;
      voice: VoiceInfo;
      speed: number;
      isPreview?: boolean;
    }): Promise<AudioRecord> => {
      const cleanedText = params.text.trim();
      if (!cleanedText) {
        throw new Error('Enter some text before generating speech.');
      }

      const chunks = splitTextIntoChunks(cleanedText, 300);
      if (chunks.length === 0) {
        throw new Error('No speakable text found.');
      }

      if (activeRequestRef.current) {
        throw new Error('Another generation is already in progress.');
      }

      const worker = ensureWorker();
      const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      setModelError(null);
      setGeneration({
        phase: modelStatus === 'ready' ? 'synthesizing' : 'loading-model',
        message:
          modelStatus === 'ready'
            ? `Preparing ${chunks.length} segment${chunks.length > 1 ? 's' : ''}...`
            : 'Initializing Kokoro-82M in your browser (first run downloads model weights)...',
        progress: modelStatus === 'ready' ? 4 : 2,
      });

      const result = await new Promise<{
        blob: Blob;
        duration: number;
        sampleRate: number;
        waveform: number[];
        backend: ComputeBackend;
        dtype: Exclude<QuantizationDtype, 'auto'>;
      }>((resolve, reject) => {
        activeRequestRef.current = { id: requestId, resolve, reject };
        worker.postMessage({
          type: 'generate',
          requestId,
          chunks,
          voice: params.voice.modelVoiceId || params.voice.id,
          speed: params.speed,
          backendPreference,
          dtypePreference,
        });
      });

      return {
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        text: cleanedText,
        voiceId: params.voice.id,
        voiceName: params.voice.name,
        voiceGender: params.voice.gender,
        accent: params.voice.accent,
        speed: params.speed,
        duration: result.duration,
        sampleRate: result.sampleRate,
        sizeBytes: result.blob.size,
        backend: result.backend,
        dtype: result.dtype,
        createdAt: Date.now(),
        waveform: result.waveform,
        blob: result.blob,
        isPreview: params.isPreview,
      };
    },
    [backendPreference, dtypePreference, ensureWorker, modelStatus]
  );

  const cancelGeneration = useCallback(() => {
    if (workerRef.current && activeRequestRef.current) {
      workerRef.current.postMessage({
        type: 'cancel',
        requestId: activeRequestRef.current.id,
      });
    }
  }, []);

  const disposeModel = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'dispose' });
    }
    setModelStatus('idle');
    setActiveBackend(null);
    setActiveDtype(null);
    setModelProgress(null);
  }, []);

  const clearCache = useCallback(async () => {
    await clearBrowserModelCache();
    disposeModel();
    await refreshCacheStats();
  }, [disposeModel, refreshCacheStats]);

  const resetGenerationState = useCallback(() => {
    setGeneration({ phase: 'idle', message: '', progress: 0 });
  }, []);

  return {
    capabilities,
    voices,
    voicesFromModel,
    modelStatus,
    activeBackend,
    activeDtype,
    modelError,
    modelProgress,
    generation,
    cacheStats,
    isBusy:
      generation.phase === 'loading-model' ||
      generation.phase === 'synthesizing' ||
      generation.phase === 'encoding',
    loadModel,
    synthesize,
    cancelGeneration,
    disposeModel,
    clearCache,
    refreshCacheStats,
    resetGenerationState,
  };
}
