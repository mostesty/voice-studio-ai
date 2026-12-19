export type NavRoute = 'dashboard' | 'tts' | 'voices' | 'history' | 'settings';

export type ThemeMode = 'dark' | 'light' | 'system';

export type BackendPreference = 'auto' | 'webgpu' | 'wasm';

export type ComputeBackend = 'webgpu' | 'wasm';

export type QuantizationDtype = 'auto' | 'fp32' | 'fp16' | 'q8' | 'q4' | 'q4f16';

export type VoiceGender = 'Female' | 'Male';

export interface VoiceInfo {
  id: string;
  name: string;
  language: string;
  accent: string;
  gender: VoiceGender;
  traits?: string;
  targetQuality: string;
  overallGrade: string;
  /** Native Kokoro voice ID used during synthesis when this entry is a preset. */
  modelVoiceId?: string;
  isPreset?: boolean;
  description?: string;
  recommendedSpeed?: number;
  previewText?: string;
}

export interface RawVoiceEntry {
  name: string;
  language: string;
  gender: string;
  traits?: string;
  targetQuality: string;
  overallGrade: string;
}

export interface BrowserCapabilities {
  webgpuSupported: boolean;
  webgpuAdapterInfo?: string;
  wasmSupported: boolean;
  crossOriginIsolated: boolean;
  recommendedBackend: ComputeBackend;
  cacheStorageSupported: boolean;
  indexedDbSupported: boolean;
}

export type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';

export type GenerationPhase =
  | 'idle'
  | 'loading-model'
  | 'synthesizing'
  | 'encoding'
  | 'done'
  | 'error';

export interface FileProgress {
  file: string;
  loaded: number;
  total: number;
  status: string;
  progress: number;
}

export interface ModelLoadProgress {
  message: string;
  overallProgress: number; // 0..100
  activeFile?: string;
  loadedBytes: number;
  totalBytes: number;
  isFirstDownload: boolean;
  device?: ComputeBackend;
  dtype?: Exclude<QuantizationDtype, 'auto'>;
  files: Record<string, FileProgress>;
}

export interface GenerationProgress {
  phase: GenerationPhase;
  message: string;
  progress: number; // 0..100
  currentChunk?: number;
  totalChunks?: number;
  currentText?: string;
  error?: string;
}

export interface AudioRecord {
  id: string;
  text: string;
  voiceId: string;
  voiceName: string;
  voiceGender: VoiceGender;
  accent: string;
  speed: number;
  duration: number;
  sampleRate: number;
  sizeBytes: number;
  backend: ComputeBackend;
  dtype: Exclude<QuantizationDtype, 'auto'>;
  createdAt: number;
  waveform: number[];
  blob: Blob;
  isPreview?: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  backendPreference: BackendPreference;
  dtypePreference: QuantizationDtype;
  defaultVoiceId: string;
  defaultSpeed: number;
  autoSaveHistory: boolean;
}

export interface CacheStats {
  totalBytes: number;
  modelBytes: number;
  voiceBytes: number;
  entryCount: number;
  supported: boolean;
}
