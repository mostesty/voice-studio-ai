import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  AudioLines,
  Download,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import { formatBytes, formatDuration, triggerWavDownload } from '../lib/wav';
import { WaveformPlayer } from './WaveformPlayer';
import type { AudioRecord, NavRoute } from '../types/tts';

interface MyAudioViewProps {
  history: AudioRecord[];
  isDark: boolean;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onReuseInEditor: (clip: AudioRecord) => void;
  onNavigate: (route: NavRoute) => void;
  activeClip: AudioRecord | null;
  onSelectClip: (clip: AudioRecord) => void;
  autoPlayClip: boolean;
  onAutoPlayHandled: () => void;
}

function formatDateTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function MyAudioView({
  history,
  isDark,
  onDelete,
  onClearAll,
  onReuseInEditor,
  onNavigate,
  activeClip,
  onSelectClip,
  autoPlayClip,
  onAutoPlayHandled,
}: MyAudioViewProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'longest'>('newest');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const totalBytes = useMemo(
    () => history.reduce((acc, c) => acc + c.sizeBytes, 0),
    [history]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = history.filter((item) => {
      if (!q) return true;
      return (
        item.text.toLowerCase().includes(q) ||
        item.voiceName.toLowerCase().includes(q) ||
        item.voiceId.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') return a.createdAt - b.createdAt;
      if (sortBy === 'longest') return b.duration - a.duration;
      return b.createdAt - a.createdAt;
    });
  }, [history, search, sortBy]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            My Audio
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Stored locally in your browser via IndexedDB ·{' '}
            <span className="font-mono tabular-nums">
              {history.length} {history.length === 1 ? 'clip' : 'clips'}
            </span>{' '}
            · <span className="font-mono tabular-nums">{formatBytes(totalBytes)}</span>
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-red-600 dark:text-red-400 font-medium">
                  Delete all clips?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-zinc-600 hover:text-red-600 hover:bg-red-50 dark:text-zinc-400 dark:hover:text-red-400 dark:hover:bg-red-950/30 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear history</span>
              </button>
            )}
          </div>
        )}
      </header>

      {/* Active Player Dock inside My Audio */}
      {activeClip && (
        <WaveformPlayer
          clip={activeClip}
          isDark={isDark}
          autoPlay={autoPlayClip}
          onAutoPlayHandled={onAutoPlayHandled}
          compact
        />
      )}

      {history.length === 0 ? (
        <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-12 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-500 dark:text-zinc-400">
            <AudioLines className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-medium text-zinc-900 dark:text-zinc-100">
              Your local audio library is empty
            </p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              Every WAV clip you generate in Text to Speech is saved automatically on this device so you can replay or download it anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tts')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-colors cursor-pointer"
          >
            <span>Go to Text to Speech</span>
          </button>
        </div>
      ) : (
        <>
          {/* Filter Row */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search scripts or voices..."
                aria-label="Search saved audio"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'newest' | 'oldest' | 'longest')
              }
              aria-label="Sort saved audio"
              className="px-3 py-2 text-xs font-medium rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="newest">Sort: Newest first</option>
              <option value="oldest">Sort: Oldest first</option>
              <option value="longest">Sort: Longest duration</option>
            </select>
          </div>

          {/* List */}
          <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y divide-zinc-200 dark:divide-zinc-800/80 overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                No saved audio clips match your search.
              </div>
            ) : (
              filtered.map((clip) => {
                const isActive = activeClip?.id === clip.id;
                const isConfirming = confirmDeleteId === clip.id;
                return (
                  <div
                    key={clip.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 transition-colors ${
                      isActive
                        ? 'bg-blue-50/50 dark:bg-blue-950/15'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectClip(clip)}
                      className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className={`mt-0.5 w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                          isActive
                            ? 'bg-blue-600 text-white dark:bg-blue-500'
                            : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>

                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                          {clip.text}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">
                            {clip.voiceName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDuration(clip.duration)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {clip.speed.toFixed(2)}×
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatBytes(clip.sizeBytes)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {clip.backend.toUpperCase()}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateTime(clip.createdAt)}</span>
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => onReuseInEditor(clip)}
                        title="Load text and voice in editor"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Edit</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          triggerWavDownload(
                            clip.blob,
                            `${clip.voiceName}-${clip.text.slice(0, 24)}`
                          )
                        }
                        aria-label="Download WAV"
                        className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                      </button>

                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDelete(clip.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 rounded text-xs font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded text-xs font-medium bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200 cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(clip.id)}
                          aria-label="Delete clip"
                          className="p-2 rounded-lg text-zinc-500 hover:text-red-600 hover:bg-red-50 dark:text-zinc-400 dark:hover:text-red-400 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
