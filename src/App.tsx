import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, Moon, Sun, Loader2, X } from 'lucide-react';
import { BrandMark, Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { TextToSpeechView } from './components/TextToSpeechView';
import { VoiceLibraryView } from './components/VoiceLibraryView';
import { MyAudioView } from './components/MyAudioView';
import { SettingsView } from './components/SettingsView';
import { useKokoroEngine } from './hooks/useKokoroEngine';
import {
  clearAllAudioRecords,
  deleteAudioRecord,
  listAudioRecords,
  loadSettings,
  saveAudioRecord,
  saveSettings,
} from './lib/storage';
import { SAMPLE_PROMPTS, VOICE_PRESETS, getPreviewSentence } from './lib/voices';
import { formatBytes } from './lib/wav';
import type { AppSettings, AudioRecord, NavRoute, VoiceInfo } from './types/tts';

function resolveIsDark(theme: AppSettings['theme']): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [isDark, setIsDark] = useState<boolean>(() => resolveIsDark(settings.theme));
  const [activeRoute, setActiveRoute] = useState<NavRoute>('tts');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [text, setText] = useState<string>(SAMPLE_PROMPTS[0].text);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(
    settings.defaultVoiceId
  );
  const [speed, setSpeed] = useState<number>(settings.defaultSpeed);

  const [history, setHistory] = useState<AudioRecord[]>([]);
  const [activeClip, setActiveClip] = useState<AudioRecord | null>(null);
  const [autoPlayClip, setAutoPlayClip] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'info' | 'error';
  } | null>(null);

  const engine = useKokoroEngine({
    backendPreference: settings.backendPreference,
    dtypePreference: settings.dtypePreference,
  });

  // Sync dark mode class on <html>
  useEffect(() => {
    const applyTheme = () => {
      const dark = resolveIsDark(settings.theme);
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    };
    applyTheme();
    saveSettings(settings);

    if (settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => applyTheme();
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [settings]);

  // Load saved IndexedDB audio clips on mount
  useEffect(() => {
    let active = true;
    listAudioRecords().then((records) => {
      if (active) setHistory(records);
    });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'error' = 'info') => {
      setToast({ message, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      return next;
    });
    if (patch.defaultVoiceId) {
      setSelectedVoiceId(patch.defaultVoiceId);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    updateSettings({ theme: isDark ? 'light' : 'dark' });
  }, [isDark, updateSettings]);

  const allVoices = useMemo(
    () => [...VOICE_PRESETS, ...engine.voices],
    [engine.voices]
  );

  const selectedVoice = useMemo(
    () =>
      allVoices.find((v) => v.id === selectedVoiceId) || engine.voices[0],
    [allVoices, engine.voices, selectedVoiceId]
  );

  const handleSelectVoice = useCallback(
    (voiceId: string) => {
      setSelectedVoiceId(voiceId);
      const match = allVoices.find((v) => v.id === voiceId);
      if (match?.recommendedSpeed !== undefined) {
        setSpeed(match.recommendedSpeed);
      }
    },
    [allVoices]
  );

  const historyBytes = useMemo(
    () => history.reduce((sum, item) => sum + item.sizeBytes, 0),
    [history]
  );

  const handleGenerate = useCallback(async () => {
    if (!selectedVoice || !text.trim()) return;
    try {
      const record = await engine.synthesize({
        text,
        voice: selectedVoice,
        speed,
        isPreview: false,
      });

      setActiveClip(record);
      setAutoPlayClip(true);

      if (settings.autoSaveHistory) {
        try {
          await saveAudioRecord(record);
          setHistory((prev) => [record, ...prev]);
        } catch {
          showToast(
            'Audio generated, but saving to IndexedDB failed (storage may be full).',
            'error'
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation failed.';
      if (msg !== 'Generation cancelled.') {
        showToast(msg, 'error');
      }
    }
  }, [engine, selectedVoice, settings.autoSaveHistory, showToast, speed, text]);

  const handlePreviewVoice = useCallback(
    async (voice: VoiceInfo) => {
      if (engine.isBusy || previewingVoiceId) return;
      setPreviewingVoiceId(voice.id);
      try {
        const phrase = getPreviewSentence(voice);
        const record = await engine.synthesize({
          text: phrase,
          voice,
          speed: voice.recommendedSpeed ?? 1.0,
          isPreview: true,
        });

        // Show inside player if user is on Text to Speech; always play audio immediately
        setActiveClip(record);
        setAutoPlayClip(true);
        if (activeRoute !== 'tts') {
          const url = URL.createObjectURL(record.blob);
          const audio = new Audio(url);
          audio.onended = () => URL.revokeObjectURL(url);
          audio.onerror = () => URL.revokeObjectURL(url);
          await audio.play().catch(() => {
            showToast(`Preview ready for ${voice.name}. Open Text to Speech to play.`, 'info');
          });
          setAutoPlayClip(false);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Voice preview failed.';
        if (msg !== 'Generation cancelled.') {
          showToast(msg, 'error');
        }
      } finally {
        setPreviewingVoiceId(null);
      }
    },
    [activeRoute, engine, previewingVoiceId, showToast]
  );

  const handleDeleteClip = useCallback(
    async (id: string) => {
      try {
        await deleteAudioRecord(id);
        setHistory((prev) => prev.filter((item) => item.id !== id));
        setActiveClip((prev) => (prev?.id === id ? null : prev));
      } catch {
        showToast('Could not delete clip from local storage.', 'error');
      }
    },
    [showToast]
  );

  const handleClearAllHistory = useCallback(async () => {
    try {
      await clearAllAudioRecords();
      setHistory([]);
      setActiveClip((prev) => (prev && !prev.isPreview ? null : prev));
      showToast('All saved audio clips deleted.', 'info');
    } catch {
      showToast('Failed to clear audio history.', 'error');
    }
  }, [showToast]);

  const handleSelectVoiceAndGo = useCallback(
    (voiceId: string) => {
      handleSelectVoice(voiceId);
      setActiveRoute('tts');
    },
    [handleSelectVoice]
  );

  const handleReuseInEditor = useCallback((clip: AudioRecord) => {
    setText(clip.text);
    setSelectedVoiceId(clip.voiceId);
    setSpeed(clip.speed);
    setActiveClip(clip);
    setAutoPlayClip(false);
    setActiveRoute('tts');
  }, []);

  const handlePlayFromDashboard = useCallback((clip: AudioRecord) => {
    setActiveClip(clip);
    setAutoPlayClip(true);
    setActiveRoute('history');
  }, []);

  const handleLoadModel = useCallback(async () => {
    try {
      await engine.loadModel();
      showToast('Kokoro-82M model loaded and cached locally.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load model.',
        'error'
      );
    }
  }, [engine, showToast]);

  const handleClearModelCache = useCallback(async () => {
    await engine.clearCache();
    showToast('Model cache cleared from browser storage.', 'info');
  }, [engine, showToast]);

  const handleRefreshCacheStats = useCallback(async () => {
    await engine.refreshCacheStats();
  }, [engine]);

  const handleAutoPlayHandled = useCallback(() => {
    setAutoPlayClip(false);
  }, []);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-zinc-50 text-zinc-900 dark:bg-[#09090B] dark:text-zinc-100">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        historyCount={history.length}
        capabilities={engine.capabilities}
        modelStatus={engine.modelStatus}
        activeBackend={engine.activeBackend}
        modelProgress={engine.modelProgress}
      />

      {/* Mobile compact sticky header (56px, well under 15% mobile viewport cap) */}
      <header className="lg:hidden sticky top-0 z-40 h-14 flex items-center justify-between gap-4 px-4 bg-white/95 dark:bg-[#0D0D10]/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(true)}
          aria-label="Open navigation menu"
          className="p-2 -ml-2 rounded-lg text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('dashboard')}
          className="flex items-center gap-2 text-zinc-950 dark:text-zinc-50 font-display text-base font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandMark className="w-4 h-4" />
          <span>Resonance</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="p-2 -mr-2 rounded-lg text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        <div className="max-w-6xl mx-auto">
          {/* Global inline progress banner when previewing outside Text to Speech */}
          {activeRoute !== 'tts' && engine.isBusy && (
            <div className="mb-6 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{engine.generation.message}</span>
                </span>
                <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                  {engine.generation.phase === 'loading-model'
                    ? engine.modelProgress?.overallProgress ?? engine.generation.progress
                    : engine.generation.progress}
                  %
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-500 transition-[width] duration-200"
                  style={{
                    width: `${Math.max(
                      2,
                      Math.min(
                        100,
                        engine.generation.phase === 'loading-model'
                          ? engine.modelProgress?.overallProgress ??
                              engine.generation.progress
                          : engine.generation.progress
                      )
                    )}%`,
                  }}
                />
              </div>
              {engine.generation.phase === 'loading-model' &&
                engine.modelProgress &&
                engine.modelProgress.totalBytes > 0 && (
                  <p className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    Downloaded {formatBytes(engine.modelProgress.loadedBytes)} of{' '}
                    {formatBytes(engine.modelProgress.totalBytes)}
                  </p>
                )}
            </div>
          )}

          {activeRoute === 'dashboard' && (
            <DashboardView
              history={history}
              voices={allVoices}
              capabilities={engine.capabilities}
              modelStatus={engine.modelStatus}
              activeBackend={engine.activeBackend}
              activeDtype={engine.activeDtype}
              dtypePreference={settings.dtypePreference}
              cacheStats={engine.cacheStats}
              onNavigate={setActiveRoute}
              onPlayClip={handlePlayFromDashboard}
              onSelectVoiceAndGo={handleSelectVoiceAndGo}
              onPreviewVoice={handlePreviewVoice}
              previewingVoiceId={previewingVoiceId}
            />
          )}

          {activeRoute === 'tts' && (
            <TextToSpeechView
              text={text}
              onTextChange={setText}
              voices={allVoices}
              selectedVoiceId={selectedVoiceId}
              onVoiceChange={handleSelectVoice}
              speed={speed}
              onSpeedChange={setSpeed}
              capabilities={engine.capabilities}
              modelStatus={engine.modelStatus}
              activeBackend={engine.activeBackend}
              activeDtype={engine.activeDtype}
              dtypePreference={settings.dtypePreference}
              modelProgress={engine.modelProgress}
              modelError={engine.modelError}
              generation={engine.generation}
              cacheStats={engine.cacheStats}
              isBusy={engine.isBusy}
              isDark={isDark}
              activeClip={activeClip}
              autoPlayClip={autoPlayClip}
              onAutoPlayHandled={handleAutoPlayHandled}
              onGenerate={handleGenerate}
              onCancel={engine.cancelGeneration}
              onPreviewVoice={handlePreviewVoice}
              previewingVoiceId={previewingVoiceId}
            />
          )}

          {activeRoute === 'voices' && (
            <VoiceLibraryView
              voices={allVoices}
              voicesFromModel={engine.voicesFromModel}
              selectedVoiceId={selectedVoiceId}
              onUseVoice={handleSelectVoiceAndGo}
              onPreviewVoice={handlePreviewVoice}
              previewingVoiceId={previewingVoiceId}
              isBusy={engine.isBusy}
            />
          )}

          {activeRoute === 'history' && (
            <MyAudioView
              history={history}
              isDark={isDark}
              onDelete={handleDeleteClip}
              onClearAll={handleClearAllHistory}
              onReuseInEditor={handleReuseInEditor}
              onNavigate={setActiveRoute}
              activeClip={activeClip && !activeClip.isPreview ? activeClip : null}
              onSelectClip={(clip) => {
                setActiveClip(clip);
                setAutoPlayClip(true);
              }}
              autoPlayClip={autoPlayClip}
              onAutoPlayHandled={handleAutoPlayHandled}
            />
          )}

          {activeRoute === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={updateSettings}
              voices={allVoices}
              capabilities={engine.capabilities}
              modelStatus={engine.modelStatus}
              activeBackend={engine.activeBackend}
              activeDtype={engine.activeDtype}
              modelProgress={engine.modelProgress}
              modelError={engine.modelError}
              cacheStats={engine.cacheStats}
              historyCount={history.length}
              historyBytes={historyBytes}
              onLoadModel={handleLoadModel}
              onClearModelCache={handleClearModelCache}
              onRefreshCacheStats={handleRefreshCacheStats}
              onClearAllHistory={handleClearAllHistory}
            />
          )}
        </div>
      </main>

      {/* Transient toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 right-4 z-50 max-w-sm flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg text-xs font-medium transition-opacity ${
            toast.tone === 'error'
              ? 'bg-red-50 text-red-900 border-red-200 dark:bg-red-950 dark:text-red-100 dark:border-red-900'
              : 'bg-white text-zinc-900 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-100 dark:border-zinc-700'
          }`}
        >
          <span className="flex-1 leading-relaxed">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss message"
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
