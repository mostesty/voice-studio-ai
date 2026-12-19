import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2, Play, Search } from 'lucide-react';
import type { VoiceGender, VoiceInfo } from '../types/tts';

interface VoiceSelectorProps {
  voices: VoiceInfo[];
  selectedVoiceId: string;
  onSelect: (voiceId: string) => void;
  onPreview: (voice: VoiceInfo) => void;
  previewingVoiceId: string | null;
  disabled?: boolean;
}

export function VoiceSelector({
  voices,
  selectedVoiceId,
  onSelect,
  onPreview,
  previewingVoiceId,
  disabled = false,
}: VoiceSelectorProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<'All' | VoiceGender>('All');
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selectedVoice = useMemo(
    () => voices.find((v) => v.id === selectedVoiceId) || voices[0],
    [voices, selectedVoiceId]
  );

  const { presetMatches, nativeMatches } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchesQuery = (v: VoiceInfo) => {
      if (genderFilter !== 'All' && v.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q) ||
        (v.modelVoiceId?.toLowerCase().includes(q) ?? false) ||
        v.accent.toLowerCase().includes(q) ||
        (v.description?.toLowerCase().includes(q) ?? false)
      );
    };
    return {
      presetMatches: voices.filter((v) => v.isPreset && matchesQuery(v)),
      nativeMatches: voices.filter((v) => !v.isPreset && matchesQuery(v)),
    };
  }, [voices, search, genderFilter]);

  const totalMatches = presetMatches.length + nativeMatches.length;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  if (!selectedVoice) return null;

  const renderVoiceRow = (voice: VoiceInfo) => {
    const isSelected = voice.id === selectedVoiceId;
    const isPreviewing = previewingVoiceId === voice.id;
    return (
      <div
        key={voice.id}
        className={`flex items-start justify-between gap-2 px-3 py-2.5 transition-colors ${
          isSelected
            ? 'bg-blue-50/70 dark:bg-blue-950/25'
            : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/70'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelect(voice.id);
            setOpen(false);
          }}
          className="flex-1 min-w-0 text-left flex items-start gap-2.5 cursor-pointer py-0.5"
        >
          <span
            className={`w-4 h-4 mt-0.5 flex items-center justify-center shrink-0 ${
              isSelected
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-transparent'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
              {voice.name}{' '}
              <span className="font-mono text-zinc-400 dark:text-zinc-500 font-normal">
                · {voice.isPreset ? 'Preset' : voice.overallGrade}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              {voice.gender} · {voice.accent === 'American English' ? 'US' : 'UK'}
              {voice.modelVoiceId ? ` · via ${voice.modelVoiceId}` : ''}
            </div>
            {voice.isPreset && voice.description && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug mt-1 line-clamp-2">
                {voice.description}
              </p>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPreview(voice);
          }}
          disabled={previewingVoiceId !== null || disabled}
          aria-label={`Preview ${voice.name}`}
          className="p-1.5 mt-0.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
        >
          {isPreviewing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
          ) : (
            <Play className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    );
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg bg-zinc-50 hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-800 transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {selectedVoice.name}
            </span>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
              {selectedVoice.isPreset ? 'Preset' : selectedVoice.overallGrade}
            </span>
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
            {selectedVoice.gender} · {selectedVoice.accent}
            {selectedVoice.modelVoiceId ? ` · ${selectedVoice.modelVoiceId}` : ''}
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="mt-2 rounded-xl bg-white dark:bg-[#141417] border border-zinc-200 dark:border-zinc-800 shadow-lg overflow-hidden z-30"
        >
          <div className="p-2.5 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search voices or presets..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900">
              {(['All', 'Female', 'Male'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setGenderFilter(tab)}
                  className={`flex-1 py-1 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    genderFilter === tab
                      ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {totalMatches === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No voices match your filter.
              </div>
            ) : (
              <>
                {presetMatches.length > 0 && (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    <div className="px-3 py-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-50/80 dark:bg-zinc-900/60">
                      Narration presets
                    </div>
                    {presetMatches.map(renderVoiceRow)}
                  </div>
                )}

                {nativeMatches.length > 0 && (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    <div className="px-3 py-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-50/80 dark:bg-zinc-900/60">
                      Kokoro voices ({nativeMatches.length})
                    </div>
                    {nativeMatches.map(renderVoiceRow)}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
