import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Info,
  Loader2,
  Play,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  estimateSpeechSeconds,
  resolveEffectiveDtype,
  splitTextIntoChunks,
} from '../lib/capabilities';
import { MODEL_SIZE_ESTIMATES, SAMPLE_PROMPTS } from '../lib/voices';
import { formatBytes, formatDuration } from '../lib/wav';
import { VoiceSelector } from './VoiceSelector';
import { WaveformPlayer } from './WaveformPlayer';
import type {
  AudioRecord,
  BrowserCapabilities,
  CacheStats,
  ComputeBackend,
  GenerationProgress,
  ModelLoadProgress,
  ModelStatus,
  QuantizationDtype,
  VoiceInfo,
} from '../types/tts';

interface TextToSpeechViewProps {
  text: string;
  onTextChange: (value: string) => void;
  voices: VoiceInfo[];
  selectedVoiceId: string;
  onVoiceChange: (voiceId: string) => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  capabilities: BrowserCapabilities;
  modelStatus: ModelStatus;
  activeBackend: ComputeBackend | null;
  activeDtype: Exclude<QuantizationDtype, 'auto'> | null;
  dtypePreference: QuantizationDtype;
  modelProgress: ModelLoadProgress | null;
  modelError: string | null;
  generation: GenerationProgress;
  cacheStats: CacheStats;
  isBusy: boolean;
  isDark: boolean;
  activeClip: AudioRecord | null;
  autoPlayClip: boolean;
  onAutoPlayHandled: () => void;
  onGenerate: () => void;
  onCancel: () => void;
  onPreviewVoice: (voice: VoiceInfo) => void;
  previewingVoiceId: string | null;
}

const SPEED_PRESETS = [0.75, 1.0, 1.25, 1.5];

export function TextToSpeechView({
  text,
  onTextChange,
  voices,
  selectedVoiceId,
  onVoiceChange,
  speed,
  onSpeedChange,
  capabilities,
  modelStatus,
  activeBackend,
  activeDtype,
  dtypePreference,
  modelProgress,
  modelError,
  generation,
  cacheStats,
  isBusy,
  isDark,
  activeClip,
  autoPlayClip,
  onAutoPlayHandled,
  onGenerate,
  onCancel,
  onPreviewVoice,
  previewingVoiceId,
}: TextToSpeechViewProps) {
  const [copied, setCopied] = useState(false);

  const selectedVoice = useMemo(
    () => voices.find((v) => v.id === selectedVoiceId) || voices[0],
    [voices, selectedVoiceId]
  );

  const wordCount = useMemo(
    () => text.trim().split(/\s+/).filter(Boolean).length,
    [text]
  );
  const chunkCount = useMemo(() => splitTextIntoChunks(text, 300).length, [text]);
  const estimatedDuration = useMemo(
    () => estimateSpeechSeconds(text, speed),
    [text, speed]
  );

  const effectiveBackend = activeBackend || capabilities.recommendedBackend;
  const effectiveDtype =
    activeDtype || resolveEffectiveDtype(dtypePreference, effectiveBackend);
  const sizeEstimate = MODEL_SIZE_ESTIMATES[effectiveDtype] || '~86 MB';
  const needsFirstDownload =
    modelStatus !== 'ready' && cacheStats.modelBytes === 0;

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may fail in restricted contexts
    }
  };

  const progressPercent =
    generation.phase === 'loading-model'
      ? modelProgress?.overallProgress ?? generation.progress
      : generation.progress;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Text to Speech
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Type or paste your script, pick a voice, and generate WAV audio locally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
          <span>{effectiveBackend.toUpperCase()}</span>
          <span aria-hidden="true">·</span>
          <span>{effectiveDtype}</span>
          {modelStatus === 'ready' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 dark:text-emerald-400">Model loaded</span>
            </>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        {/* Left: Text Editor & Output */}
        <div className="space-y-5 min-w-0">
          <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden flex flex-col">
            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800/80">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                {SAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onTextChange(sample.text)}
                    className="px-2.5 py-1 rounded-md text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!text}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onTextChange('')}
                  disabled={!text || isBusy}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-zinc-600 hover:text-red-600 hover:bg-red-50 dark:text-zinc-400 dark:hover:text-red-400 dark:hover:bg-red-950/30 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            {/* Textarea */}
            <textarea
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              placeholder="Enter or paste the text you want to convert into speech..."
              rows={10}
              aria-label="Text to synthesize"
              className="w-full min-h-[260px] sm:min-h-[300px] p-5 bg-transparent text-base leading-relaxed text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 resize-y focus:outline-none"
            />

            {/* Footer Metrics & Generate Action */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                <span>{text.length.toLocaleString()} chars</span>
                <span aria-hidden="true">·</span>
                <span>{wordCount.toLocaleString()} words</span>
                {wordCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>~{formatDuration(estimatedDuration)}</span>
                  </>
                )}
                {chunkCount > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{chunkCount} segments</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isBusy && (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-100 dark:text-zinc-200 dark:bg-zinc-800 dark:border-zinc-700 dark:hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Cancel</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onGenerate}
                  disabled={isBusy || !text.trim()}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-sm font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {generation.phase === 'loading-model'
                          ? 'Loading model...'
                          : generation.phase === 'encoding'
                          ? 'Encoding WAV...'
                          : 'Generating...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4" />
                      <span>Generate speech</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Real Generation & Model Download Progress */}
          {isBusy && (
            <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  {generation.message}
                </span>
                <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                  {progressPercent}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-500 transition-[width] duration-200 ease-out"
                  style={{ width: `${Math.max(2, Math.min(100, progressPercent))}%` }}
                />
              </div>
              {generation.phase === 'loading-model' && modelProgress && modelProgress.totalBytes > 0 && (
                <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  Downloaded {formatBytes(modelProgress.loadedBytes)} of{' '}
                  {formatBytes(modelProgress.totalBytes)} · Cached locally for future sessions
                </div>
              )}
              {generation.phase === 'synthesizing' && generation.currentText && (
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  Speaking: &ldquo;{generation.currentText}&rdquo;
                </div>
              )}
            </div>
          )}

          {/* Error state */}
          {(generation.phase === 'error' || modelError) && !isBusy && (
            <div
              role="alert"
              className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/25 dark:border-red-900/60 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1 min-w-0">
                <p className="font-medium">Speech generation could not finish</p>
                <p className="text-red-700/90 dark:text-red-300/90 break-words">
                  {generation.error || modelError}
                </p>
              </div>
            </div>
          )}

          {/* Active Audio Playback */}
          {activeClip && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 px-0.5">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  {activeClip.isPreview ? 'Voice preview' : 'Latest output'}
                </span>
                <span>{activeClip.isPreview ? 'Not saved to history' : 'Saved locally in My Audio'}</span>
              </div>
              <WaveformPlayer
                clip={activeClip}
                isDark={isDark}
                autoPlay={autoPlayClip}
                onAutoPlayHandled={onAutoPlayHandled}
              />
            </div>
          )}
        </div>

        {/* Right: Voice & Speed Controls */}
        <aside className="space-y-5">
          <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Voice
                </label>
                {selectedVoice && (
                  <button
                    type="button"
                    disabled={previewingVoiceId !== null || isBusy}
                    onClick={() => onPreviewVoice(selectedVoice)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer disabled:opacity-50"
                  >
                    {previewingVoiceId === selectedVoice.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Play className="w-3 h-3 fill-current" />
                    )}
                    <span>Preview</span>
                  </button>
                )}
              </div>

              <VoiceSelector
                voices={voices}
                selectedVoiceId={selectedVoiceId}
                onSelect={onVoiceChange}
                onPreview={onPreviewVoice}
                previewingVoiceId={previewingVoiceId}
                disabled={isBusy}
              />

              {selectedVoice?.isPreset && selectedVoice.description && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed pt-1">
                  {selectedVoice.description}
                </p>
              )}

              {(() => {
                const presets = voices.filter((v) => v.isPreset);
                if (presets.length === 0) return null;
                return (
                  <div className="pt-2 divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {presets.map((preset) => {
                      const isActive = preset.id === selectedVoiceId;
                      const isPreviewingPreset = previewingVoiceId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                              {preset.name}
                            </div>
                            <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                              via {preset.modelVoiceId}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={previewingVoiceId !== null || isBusy}
                              onClick={() => onPreviewVoice(preset)}
                              aria-label={`Preview ${preset.name}`}
                              className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isPreviewingPreset ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onVoiceChange(preset.id)}
                              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                isActive
                                  ? 'bg-blue-600 text-white dark:bg-blue-500'
                                  : 'text-zinc-700 bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700'
                              }`}
                            >
                              {isActive ? 'Selected' : 'Use'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="speech-speed-slider"
                  className="text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  Speech speed
                </label>
                <span className="font-mono text-xs tabular-nums font-medium text-zinc-700 dark:text-zinc-300">
                  {speed.toFixed(2)}×
                </span>
              </div>

              <input
                id="speech-speed-slider"
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={speed}
                disabled={isBusy}
                onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
                className="studio-slider w-full bg-zinc-200 dark:bg-zinc-700"
              />

              <div className="grid grid-cols-4 gap-1.5">
                {SPEED_PRESETS.map((preset) => {
                  const isActive = Math.abs(speed - preset) < 0.01;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={isBusy}
                      onClick={() => onSpeedChange(preset)}
                      className={`py-1.5 rounded-md font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {preset.toFixed(preset === 1 ? 1 : 2)}×
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedVoice && (
              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800/80 grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs">
                <span className="text-zinc-500 dark:text-zinc-400">
                  {selectedVoice.isPreset ? 'Base voice' : 'Voice ID'}
                </span>
                <span className="font-mono text-zinc-800 dark:text-zinc-200 text-right truncate">
                  {selectedVoice.modelVoiceId || selectedVoice.id}
                </span>
                <span className="text-zinc-500 dark:text-zinc-400">Gender</span>
                <span className="text-zinc-800 dark:text-zinc-200 text-right">
                  {selectedVoice.gender}
                </span>
                <span className="text-zinc-500 dark:text-zinc-400">Accent</span>
                <span className="text-zinc-800 dark:text-zinc-200 text-right">
                  {selectedVoice.accent === 'American English' ? 'US English' : 'UK English'}
                </span>
                <span className="text-zinc-500 dark:text-zinc-400">Quality grade</span>
                <span className="font-mono text-zinc-800 dark:text-zinc-200 text-right">
                  {selectedVoice.overallGrade}
                </span>
              </div>
            )}
          </div>

          {/* First-time model download notice */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-4 flex items-start gap-3">
            <Info className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0 mt-0.5" />
            <div className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed space-y-1">
              <p className="font-medium text-zinc-900 dark:text-zinc-200">
                {needsFirstDownload
                  ? `First-time model download (${sizeEstimate})`
                  : modelStatus === 'ready'
                  ? 'Running fully locally'
                  : 'Model cached in browser'}
              </p>
              <p>
                {needsFirstDownload
                  ? `Kokoro-82M (${effectiveDtype}) only downloads when you click Generate speech or Preview, then stays cached locally in your browser.`
                  : `Audio synthesis runs 100% locally via ${effectiveBackend.toUpperCase()} with zero server requests or usage limits.`}
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
