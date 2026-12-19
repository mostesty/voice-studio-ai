import { useMemo, useState } from 'react';
import { Loader2, Play, Search } from 'lucide-react';
import { getGradeRank } from '../lib/voices';
import type { VoiceGender, VoiceInfo } from '../types/tts';

interface VoiceLibraryViewProps {
  voices: VoiceInfo[];
  voicesFromModel: boolean;
  selectedVoiceId: string;
  onUseVoice: (voiceId: string) => void;
  onPreviewVoice: (voice: VoiceInfo) => void;
  previewingVoiceId: string | null;
  isBusy: boolean;
}

export function VoiceLibraryView({
  voices,
  voicesFromModel,
  selectedVoiceId,
  onUseVoice,
  onPreviewVoice,
  previewingVoiceId,
  isBusy,
}: VoiceLibraryViewProps) {
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<'All' | VoiceGender>('All');
  const [accentFilter, setAccentFilter] = useState<'All' | 'en-us' | 'en-gb'>('All');
  const [sortBy, setSortBy] = useState<'grade' | 'name'>('grade');

  const counts = useMemo(() => {
    const native = voices.filter((v) => !v.isPreset);
    const presets = voices.filter((v) => v.isPreset);
    const female = native.filter((v) => v.gender === 'Female').length;
    const male = native.filter((v) => v.gender === 'Male').length;
    return { all: native.length, presetCount: presets.length, female, male };
  }, [voices]);

  const { presetList, nativeList } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = (v: VoiceInfo) => {
      if (genderFilter !== 'All' && v.gender !== genderFilter) return false;
      if (accentFilter !== 'All' && v.language !== accentFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q) ||
        (v.modelVoiceId?.toLowerCase().includes(q) ?? false) ||
        v.accent.toLowerCase().includes(q) ||
        (v.description?.toLowerCase().includes(q) ?? false)
      );
    };

    const sortList = (items: VoiceInfo[]) =>
      [...items].sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        const diff = getGradeRank(b.overallGrade) - getGradeRank(a.overallGrade);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });

    return {
      presetList: sortList(voices.filter((v) => v.isPreset && matches(v))),
      nativeList: sortList(voices.filter((v) => !v.isPreset && matches(v))),
    };
  }, [voices, search, genderFilter, accentFilter, sortBy]);

  const renderCard = (voice: VoiceInfo) => {
    const isSelected = voice.id === selectedVoiceId;
    const isPreviewing = previewingVoiceId === voice.id;
    return (
      <div
        key={voice.id}
        className={`bg-white dark:bg-[#111114] border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
          isSelected
            ? 'border-blue-500/70 dark:border-blue-500/60'
            : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
        }`}
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 truncate">
              {voice.name}
            </h3>
            <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
              {voice.isPreset ? 'Preset' : `Grade ${voice.overallGrade}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span>{voice.gender}</span>
            <span aria-hidden="true">·</span>
            <span>{voice.accent}</span>
            {voice.modelVoiceId && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px]">via {voice.modelVoiceId}</span>
              </>
            )}
          </div>

          {voice.description ? (
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed pt-1">
              {voice.description}
            </p>
          ) : (
            <div className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 pt-0.5">
              {voice.id}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/70">
          <button
            type="button"
            disabled={previewingVoiceId !== null || isBusy}
            onClick={() => onPreviewVoice(voice)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isPreviewing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                <span>Synthesizing...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Preview</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onUseVoice(voice.id)}
            className={`flex-1 inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              isSelected
                ? 'bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400'
                : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white'
            }`}
          >
            {isSelected ? 'Selected' : 'Use voice'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Voice Library
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Explore all {counts.all} open-source Kokoro-82M voices
            {counts.presetCount > 0
              ? ` and ${counts.presetCount} narration ${
                  counts.presetCount === 1 ? 'preset' : 'presets'
                }`
              : ''}
            {voicesFromModel ? ', loaded directly from the model registry.' : '.'}
          </p>
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Preview synthesizes a live sample locally in your browser
        </p>
      </header>

      {/* Filters Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, preset, ID, or accent..."
            aria-label="Search voices"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Gender segmented tabs */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800">
            {([
              { id: 'All', label: `All (${counts.all})` },
              { id: 'Female', label: `Female (${counts.female})` },
              { id: 'Male', label: `Male (${counts.male})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGenderFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  genderFilter === tab.id
                    ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={accentFilter}
            onChange={(e) => setAccentFilter(e.target.value as 'All' | 'en-us' | 'en-gb')}
            aria-label="Filter by accent"
            className="px-3 py-2 text-xs font-medium rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="All">All accents</option>
            <option value="en-us">American English</option>
            <option value="en-gb">British English</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'grade' | 'name')}
            aria-label="Sort voices"
            className="px-3 py-2 text-xs font-medium rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="grade">Sort: Quality grade</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
        </div>
      </div>

      {presetList.length === 0 && nativeList.length === 0 ? (
        <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No voices found
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Try clearing your search or switching the gender/accent filter.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {presetList.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Narration presets
                </h2>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Tuned from native open-source Kokoro voices
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {presetList.map(renderCard)}
              </div>
            </section>
          )}

          {nativeList.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Kokoro voices ({nativeList.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {nativeList.map(renderCard)}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
