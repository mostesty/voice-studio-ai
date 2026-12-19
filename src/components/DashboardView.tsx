import {
  ArrowRight,
  AudioLines,
  Download,
  Loader2,
  Play,
} from 'lucide-react';
import { formatBytes, formatDuration, triggerWavDownload } from '../lib/wav';
import { MODEL_SIZE_ESTIMATES } from '../lib/voices';
import { resolveEffectiveDtype } from '../lib/capabilities';
import type {
  AudioRecord,
  BrowserCapabilities,
  CacheStats,
  ComputeBackend,
  ModelStatus,
  NavRoute,
  QuantizationDtype,
  VoiceInfo,
} from '../types/tts';

interface DashboardViewProps {
  history: AudioRecord[];
  voices: VoiceInfo[];
  capabilities: BrowserCapabilities;
  modelStatus: ModelStatus;
  activeBackend: ComputeBackend | null;
  activeDtype: Exclude<QuantizationDtype, 'auto'> | null;
  dtypePreference: QuantizationDtype;
  cacheStats: CacheStats;
  onNavigate: (route: NavRoute) => void;
  onPlayClip: (clip: AudioRecord) => void;
  onSelectVoiceAndGo: (voiceId: string) => void;
  onPreviewVoice: (voice: VoiceInfo) => void;
  previewingVoiceId: string | null;
}

export function DashboardView({
  history,
  voices,
  capabilities,
  modelStatus,
  activeBackend,
  activeDtype,
  dtypePreference,
  cacheStats,
  onNavigate,
  onPlayClip,
  onSelectVoiceAndGo,
  onPreviewVoice,
  previewingVoiceId,
}: DashboardViewProps) {
  const totalDuration = history.reduce((acc, item) => acc + item.duration, 0);
  const totalBytes = history.reduce((acc, item) => acc + item.sizeBytes, 0);
  const recentClips = history.slice(0, 5);
  const nativeVoices = voices.filter((v) => !v.isPreset);
  const presetVoices = voices.filter((v) => v.isPreset);
  const featuredNative = nativeVoices.filter(
    (v) => v.id === 'am_michael' || v.id === 'af_heart'
  );
  const featuredVoices = [
    ...presetVoices,
    ...(featuredNative.length > 0 ? featuredNative : nativeVoices.slice(0, 2)),
  ];

  const effectiveBackend = activeBackend || capabilities.recommendedBackend;
  const effectiveDtype =
    activeDtype || resolveEffectiveDtype(dtypePreference, effectiveBackend);
  const sizeEstimate = MODEL_SIZE_ESTIMATES[effectiveDtype] || '~86 MB';

  return (
    <div className="space-y-8">
      {/* Studio Welcome / Primary CTA */}
      <section className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 pb-8 border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-2xl space-y-2.5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Local speech studio · Kokoro-82M open-weight model
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 leading-tight">
            Generate natural speech directly in your browser
          </h1>
          <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
            Convert scripts into studio-quality WAV audio using WebGPU acceleration with automatic WebAssembly fallback. No API keys, no subscriptions, and nothing leaves your device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('tts')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <AudioLines className="w-4 h-4" />
            <span>Open Text to Speech</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('voices')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 dark:text-zinc-200 dark:bg-zinc-900 dark:border-zinc-800 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span>Browse Voices</span>
          </button>
        </div>
      </section>

      {/* Real Local Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Saved audio clips
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
            {history.length}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {formatBytes(totalBytes)} stored locally
          </div>
        </div>

        <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Total generated audio
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
            {formatDuration(totalDuration)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            24 kHz mono WAV
          </div>
        </div>

        <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Available voices
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
            {nativeVoices.length}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            US &amp; UK English
            {presetVoices.length > 0
              ? ` · ${presetVoices.length} ${presetVoices.length === 1 ? 'preset' : 'presets'}`
              : ''}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Detected runtime
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
            {effectiveBackend.toUpperCase()}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {modelStatus === 'ready'
              ? `${effectiveDtype} ready`
              : cacheStats.modelBytes > 0
              ? `${formatBytes(cacheStats.modelBytes)} cached`
              : `${effectiveDtype} · ${sizeEstimate} first run`}
          </div>
        </div>
      </section>

      {/* Main 2-column content: Recent Audio + Featured Voices */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-8 items-start">
        {/* Recent Audio */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Recent audio
            </h2>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {recentClips.length === 0 ? (
            <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 text-center space-y-3">
              <div className="mx-auto w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-500 dark:text-zinc-400">
                <AudioLines className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  No audio generated yet
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                  Synthesize your first script in Text to Speech. Generated WAV files are saved automatically in your browser&apos;s IndexedDB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tts')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-colors cursor-pointer"
              >
                <span>Create first clip</span>
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y divide-zinc-200 dark:divide-zinc-800/80 overflow-hidden">
              {recentClips.map((clip) => (
                <div
                  key={clip.id}
                  className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onPlayClip(clip)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {clip.text}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {clip.voiceName} · {formatDuration(clip.duration)} ·{' '}
                        <span className="font-mono tabular-nums">
                          {clip.speed.toFixed(2)}×
                        </span>
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      triggerWavDownload(clip.blob, `${clip.voiceName}-${clip.text.slice(0, 20)}`)
                    }
                    aria-label={`Download WAV for ${clip.voiceName}`}
                    className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Featured Voices */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Featured voices
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('voices')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>All {nativeVoices.length}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y divide-zinc-200 dark:divide-zinc-800/80 overflow-hidden">
            {featuredVoices.map((voice) => {
              const isPreviewing = previewingVoiceId === voice.id;
              return (
                <div
                  key={voice.id}
                  className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {voice.name}
                      </span>
                      <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {voice.isPreset ? 'Preset' : `Grade ${voice.overallGrade}`}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {voice.gender} · {voice.accent}
                      {voice.modelVoiceId ? ` · via ${voice.modelVoiceId}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreviewVoice(voice)}
                      disabled={previewingVoiceId !== null}
                      aria-label={`Preview ${voice.name}`}
                      className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {isPreviewing ? (
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectVoiceAndGo(voice.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Use
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
