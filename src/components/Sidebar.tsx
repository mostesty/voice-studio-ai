import {
  AudioLines,
  FolderClock,
  LayoutDashboard,
  Mic,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type {
  BrowserCapabilities,
  ComputeBackend,
  ModelLoadProgress,
  ModelStatus,
  NavRoute,
} from '../types/tts';

interface SidebarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  historyCount: number;
  capabilities: BrowserCapabilities;
  modelStatus: ModelStatus;
  activeBackend: ComputeBackend | null;
  modelProgress: ModelLoadProgress | null;
}

const NAV_ITEMS: { id: NavRoute; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tts', label: 'Text to Speech', icon: AudioLines },
  { id: 'voices', label: 'Voice Library', icon: Mic },
  { id: 'history', label: 'My Audio', icon: FolderClock },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function BrandMark({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="8" width="3" height="8" rx="1.5" fill="currentColor" />
      <rect x="8.5" y="4" width="3" height="16" rx="1.5" fill="currentColor" />
      <rect x="14" y="6.5" width="3" height="11" rx="1.5" fill="currentColor" />
      <rect x="19.5" y="9.5" width="2.5" height="5" rx="1.25" fill="currentColor" />
    </svg>
  );
}

export function Sidebar({
  activeRoute,
  onNavigate,
  isOpenMobile,
  onCloseMobile,
  isDark,
  onToggleTheme,
  historyCount,
  capabilities,
  modelStatus,
  activeBackend,
  modelProgress,
}: SidebarProps) {
  const effectiveEngine = (activeBackend || capabilities.recommendedBackend).toUpperCase();
  const statusLabel =
    modelStatus === 'ready'
      ? 'Model cached'
      : modelStatus === 'loading'
      ? `Loading ${modelProgress?.overallProgress ?? 0}%`
      : modelStatus === 'error'
      ? 'Load error'
      : 'Lazy load ready';

  const handleSelect = (route: NavRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white dark:bg-[#0D0D10] border-r border-zinc-200 dark:border-zinc-800/80">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between px-5 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 text-zinc-900 dark:text-zinc-50 hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BrandMark className="w-5 h-5 text-zinc-900 dark:text-zinc-100" />
          <span className="font-display text-lg font-semibold tracking-tight">
            Resonance
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-2 -mr-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeRoute === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelect(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                isActive
                  ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800/90 dark:text-zinc-50'
                  : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isActive
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                />
                <span className="truncate">{label}</span>
              </span>

              {id === 'history' && historyCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                  {historyCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer Utilities */}
      <div className="mt-auto border-t border-zinc-200 dark:border-zinc-800/80 p-3 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 whitespace-nowrap"
        >
          <span className="flex items-center gap-2.5">
            {isDark ? (
              <Sun className="w-4 h-4 text-zinc-400" />
            ) : (
              <Moon className="w-4 h-4 text-zinc-500" />
            )}
            <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
          </span>
        </button>

        <div className="px-3 py-2 text-xs text-zinc-500 dark:text-zinc-500 space-y-0.5">
          <div className="font-medium text-zinc-700 dark:text-zinc-300 truncate">
            Kokoro-82M local
          </div>
          <div className="flex items-center gap-1.5 font-mono tabular-nums truncate">
            <span>{effectiveEngine}</span>
            <span aria-hidden="true">·</span>
            <span>{statusLabel}</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block lg:w-60 xl:w-64 lg:shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {/* Mobile drawer overlay */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
