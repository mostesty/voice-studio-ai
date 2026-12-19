import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Loader2,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
} from 'lucide-react';
import { KOKORO_MODEL_ID, MODEL_SIZE_ESTIMATES } from '../lib/voices';
import { formatBytes } from '../lib/wav';
import type {
  AppSettings,
  BackendPreference,
  BrowserCapabilities,
  CacheStats,
  ComputeBackend,
  ModelLoadProgress,
  ModelStatus,
  QuantizationDtype,
  ThemeMode,
  VoiceInfo,
} from '../types/tts';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  voices: VoiceInfo[];
  capabilities: BrowserCapabilities;
  modelStatus: ModelStatus;
  activeBackend: ComputeBackend | null;
  activeDtype: Exclude<QuantizationDtype, 'auto'> | null;
  modelProgress: ModelLoadProgress | null;
  modelError: string | null;
  cacheStats: CacheStats;
  historyCount: number;
  historyBytes: number;
  onLoadModel: () => void;
  onClearModelCache: () => Promise<void>;
  onRefreshCacheStats: () => Promise<void>;
  onClearAllHistory: () => Promise<void>;
}

const BACKEND_OPTIONS: { id: BackendPreference; label: string; desc: string }[] = [
  {
    id: 'auto',
    label: 'Auto (Recommended)',
    desc: 'Uses WebGPU when available, falls back to WebAssembly automatically.',
  },
  {
    id: 'webgpu',
    label: 'WebGPU',
    desc: 'GPU-accelerated synthesis in modern Chromium and Safari browsers.',
  },
  {
    id: 'wasm',
    label: 'WebAssembly (CPU)',
    desc: 'Broadest browser compatibility using quantized weights.',
  },
];

const DTYPE_OPTIONS: { id: QuantizationDtype; label: string; size: string }[] = [
  { id: 'auto', label: 'Auto (fp32 on WebGPU, q8 on WASM)', size: 'Recommended' },
  { id: 'fp32', label: 'Full Precision (fp32)', size: MODEL_SIZE_ESTIMATES.fp32 },
  { id: 'fp16', label: 'Half Precision (fp16)', size: MODEL_SIZE_ESTIMATES.fp16 },
  { id: 'q8', label: '8-bit Quantized (q8)', size: MODEL_SIZE_ESTIMATES.q8 },
  { id: 'q4', label: '4-bit Quantized (q4)', size: MODEL_SIZE_ESTIMATES.q4 },
];

export function SettingsView({
  settings,
  onUpdateSettings,
  voices,
  capabilities,
  modelStatus,
  activeBackend,
  activeDtype,
  modelProgress,
  modelError,
  cacheStats,
  historyCount,
  historyBytes,
  onLoadModel,
  onClearModelCache,
  onRefreshCacheStats,
  onClearAllHistory,
}: SettingsViewProps) {
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [refreshingCache, setRefreshingCache] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  const handleRefreshCache = async () => {
    setRefreshingCache(true);
    try {
      await onRefreshCacheStats();
    } finally {
      setRefreshingCache(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      await onClearModelCache();
      setConfirmClearCache(false);
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          Settings
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Configure appearance, local inference hardware, quantization, and browser storage.
        </p>
      </header>

      {/* Appearance */}
      <section className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="space-y-0.5">
          <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Appearance
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Choose how Resonance looks on your display.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 max-w-md">
          {([
            { id: 'dark', label: 'Dark', icon: Moon },
            { id: 'light', label: 'Light', icon: Sun },
            { id: 'system', label: 'System', icon: Monitor },
          ] as { id: ThemeMode; label: string; icon: typeof Moon }[]).map(
            ({ id, label, icon: Icon }) => {
              const active = settings.theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: id })}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-800 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            }
          )}
        </div>
      </section>

      {/* Speech Engine & Hardware */}
      <section className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 space-y-6">
        <div className="space-y-0.5">
          <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
            Local speech engine
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Repository: <span className="font-mono">{KOKORO_MODEL_ID}</span>
          </p>
        </div>

        {/* Browser Capability Readout */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800/80 text-xs">
          <div className="space-y-1">
            <div className="text-zinc-500 dark:text-zinc-400">WebGPU support</div>
            <div className="font-medium text-zinc-900 dark:text-zinc-100">
              {capabilities.webgpuSupported ? 'Available' : 'Not detected (using WASM)'}
            </div>
            {capabilities.webgpuAdapterInfo && (
              <div className="text-[11px] text-zinc-500 dark:text-zinc-500 truncate">
                {capabilities.webgpuAdapterInfo}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-zinc-500 dark:text-zinc-400">WebAssembly</div>
            <div className="font-medium text-zinc-900 dark:text-zinc-100">
              {capabilities.wasmSupported ? 'Supported' : 'Unsupported'}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-500">
              {capabilities.crossOriginIsolated
                ? 'Cross-origin isolated'
                : 'Single-thread mode compatible'}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-zinc-500 dark:text-zinc-400">Loaded instance</div>
            <div className="font-medium font-mono text-zinc-900 dark:text-zinc-100">
              {modelStatus === 'ready'
                ? `${activeBackend?.toUpperCase()} · ${activeDtype}`
                : modelStatus === 'loading'
                ? `Loading (${modelProgress?.overallProgress ?? 0}%)`
                : 'Not loaded yet'}
            </div>
          </div>
        </div>

        {/* Compute Backend Selector */}
        <div className="space-y-2.5">
          <label className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 block">
            Execution backend
          </label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {BACKEND_OPTIONS.map((opt) => {
              const active = settings.backendPreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ backendPreference: opt.id })}
                  className={`p-3.5 rounded-lg border text-left space-y-1 transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/25'
                      : 'border-zinc-200 bg-zinc-50/50 hover:bg-zinc-100/70 dark:border-zinc-800 dark:bg-zinc-900/40 dark:hover:bg-zinc-900'
                  }`}
                >
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {opt.label}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Model Precision */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="dtype-select"
              className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 block"
            >
              Model quantization
            </label>
            <select
              id="dtype-select"
              value={settings.dtypePreference}
              onChange={(e) =>
                onUpdateSettings({
                  dtypePreference: e.target.value as QuantizationDtype,
                })
              }
              className="w-full px-3 py-2 text-sm rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              {DTYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} — {opt.size}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="default-voice-select"
              className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 block"
            >
              Default voice
            </label>
            <select
              id="default-voice-select"
              value={settings.defaultVoiceId}
              onChange={(e) =>
                onUpdateSettings({ defaultVoiceId: e.target.value })
              }
              className="w-full px-3 py-2 text-sm rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              {voices.some((v) => v.isPreset) && (
                <optgroup label="Narration presets">
                  {voices
                    .filter((v) => v.isPreset)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} (Preset · {v.gender} · {v.language === 'en-us' ? 'US' : 'UK'} · via{' '}
                        {v.modelVoiceId})
                      </option>
                    ))}
                </optgroup>
              )}
              <optgroup label={`Kokoro voices (${voices.filter((v) => !v.isPreset).length})`}>
                {voices
                  .filter((v) => !v.isPreset)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.gender} · {v.language === 'en-us' ? 'US' : 'UK'} · Grade{' '}
                      {v.overallGrade})
                    </option>
                  ))}
              </optgroup>
            </select>
          </div>
        </div>

        <label className="flex items-center justify-between gap-4 pt-3 border-t border-zinc-200 dark:border-zinc-800/80 cursor-pointer">
          <div>
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Automatically save generated audio
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Keep every synthesized WAV clip in IndexedDB for replay and download.
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.autoSaveHistory}
            onChange={(e) =>
              onUpdateSettings({ autoSaveHistory: e.target.checked })
            }
            className="w-4 h-4 rounded accent-blue-600 cursor-pointer shrink-0"
          />
        </label>

        {/* Preload Model Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800/80">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">
            {modelStatus === 'ready' ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>Model is loaded in memory and ready for instant synthesis.</span>
              </span>
            ) : modelError ? (
              <span className="text-red-600 dark:text-red-400">{modelError}</span>
            ) : (
              <span>Preload the model now to avoid waiting on your first generation.</span>
            )}
          </div>

          <button
            type="button"
            disabled={modelStatus === 'loading'}
            onClick={onLoadModel}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {modelStatus === 'loading' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Loading {modelProgress?.overallProgress ?? 0}%</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>{modelStatus === 'ready' ? 'Reload model' : 'Download & load model'}</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Cache & Local Storage Management */}
      <section className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Database className="w-4 h-4 text-zinc-400" />
              <span>Browser storage &amp; cache</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              All model assets and saved WAV clips stay strictly inside your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefreshCache}
            disabled={refreshingCache}
            aria-label="Refresh storage stats"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshingCache ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
          {/* Model Cache Row */}
          <div className="py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Cached model &amp; voice weights
              </div>
              <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {cacheStats.supported
                  ? `${formatBytes(cacheStats.totalBytes)} total · ${formatBytes(cacheStats.modelBytes)} model · ${formatBytes(cacheStats.voiceBytes)} voices`
                  : 'Cache Storage unavailable in this context'}
              </div>
            </div>

            {confirmClearCache ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={clearingCache}
                  onClick={handleClearCache}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  {clearingCache ? 'Clearing...' : 'Confirm clear'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearCache(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={cacheStats.totalBytes === 0 && modelStatus !== 'ready'}
                onClick={() => setConfirmClearCache(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-red-50 hover:text-red-700 dark:text-zinc-300 dark:bg-zinc-800 dark:hover:bg-red-950/30 dark:hover:text-red-400 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear model cache</span>
              </button>
            )}
          </div>

          {/* IndexedDB Row */}
          <div className="py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Saved audio history (IndexedDB)
              </div>
              <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {historyCount} {historyCount === 1 ? 'clip' : 'clips'} · {formatBytes(historyBytes)}
              </div>
            </div>

            {confirmClearHistory ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onClearAllHistory();
                    setConfirmClearHistory(false);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                >
                  Confirm delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={historyCount === 0}
                onClick={() => setConfirmClearHistory(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-red-50 hover:text-red-700 dark:text-zinc-300 dark:bg-zinc-800 dark:hover:bg-red-950/30 dark:hover:text-red-400 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete saved audio</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Static Deployment Info */}
      <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-5 sm:p-6 space-y-2 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Static hosting ready
        </h2>
        <p>
          Resonance compiles to a static Vite bundle in <span className="font-mono text-zinc-800 dark:text-zinc-200">dist/</span> with zero backend dependencies or API keys. Deployment headers and Cloudflare Pages instructions are included in <span className="font-mono text-zinc-800 dark:text-zinc-200">public/_headers</span>, <span className="font-mono text-zinc-800 dark:text-zinc-200">public/_redirects</span>, and <span className="font-mono text-zinc-800 dark:text-zinc-200">DEPLOYMENT.md</span>.
        </p>
      </section>
    </div>
  );
}
