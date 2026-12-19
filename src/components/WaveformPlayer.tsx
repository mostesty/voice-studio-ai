import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatBytes, formatDuration, triggerWavDownload } from '../lib/wav';
import type { AudioRecord } from '../types/tts';

interface WaveformPlayerProps {
  clip: AudioRecord;
  isDark: boolean;
  autoPlay?: boolean;
  onAutoPlayHandled?: () => void;
  compact?: boolean;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

export function WaveformPlayer({
  clip,
  isDark,
  autoPlay = false,
  onAutoPlayHandled,
  compact = false,
}: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isSeekingRef = useRef(false);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(clip.duration || 0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Create & clean up object URL whenever the active clip changes
  useEffect(() => {
    const url = URL.createObjectURL(clip.blob);
    setAudioUrl(url);
    setCurrentTime(0);
    setDuration(clip.duration || 0);
    setIsPlaying(false);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [clip]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    audio.playbackRate = playbackRate;
    audio.volume = isMuted ? 0 : volume;
  }, [audioUrl, isMuted, playbackRate, volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl || !autoPlay) return;
    audio
      .play()
      .then(() => {
        setIsPlaying(true);
      })
      .catch(() => {
        // Browser may block autoplay without gesture
        setIsPlaying(false);
      })
      .finally(() => {
        onAutoPlayHandled?.();
      });
  }, [audioUrl, autoPlay, onAutoPlayHandled]);

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = container.clientWidth;
    const height = compact ? 44 : 60;
    if (width <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const peaks = clip.waveform.length > 0 ? clip.waveform : Array.from({ length: 80 }, () => 0.15);
    const barGap = 2;
    const barWidth = Math.max(2, (width - barGap * (peaks.length - 1)) / peaks.length);
    const totalBarCount = Math.max(
      1,
      Math.floor((width + barGap) / (barWidth + barGap))
    );
    const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

    const playedColor = isDark ? '#3B82F6' : '#2563EB';
    const unplayedColor = isDark ? '#3F3F46' : '#D4D4D8';
    const midY = height / 2;

    for (let i = 0; i < totalBarCount; i++) {
      const srcIdx = Math.min(
        peaks.length - 1,
        Math.floor((i / totalBarCount) * peaks.length)
      );
      const amp = Math.max(0.08, Math.min(1, peaks[srcIdx] || 0.08));
      const barHeight = Math.max(4, amp * (height - 8));
      const x = i * (barWidth + barGap);
      const y = midY - barHeight / 2;
      const ratio = i / totalBarCount;

      ctx.fillStyle = ratio <= progressRatio ? playedColor : unplayedColor;
      ctx.beginPath();
      const radius = Math.min(barWidth / 2, 2);
      ctx.roundRect(x, y, barWidth, barHeight, radius);
      ctx.fill();
    }
  }, [clip.waveform, compact, currentTime, duration, isDark]);

  useEffect(() => {
    drawWaveform();
  }, [drawWaveform]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => drawWaveform());
    ro.observe(container);
    return () => ro.disconnect();
  }, [drawWaveform]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (duration > 0 && audio.currentTime >= duration - 0.05) {
        audio.currentTime = 0;
      }
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const seekBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = Math.max(0, Math.min(duration || clip.duration, audio.currentTime + delta));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const seekAtClientX = (clientX: number) => {
    const container = containerRef.current;
    const audio = audioRef.current;
    if (!container || !audio) return;
    const rect = container.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetTime = ratio * (duration || clip.duration);
    audio.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const cycleRate = () => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(next);
  };

  const handleDownload = () => {
    const label = `${clip.voiceName}-${clip.text.slice(0, 24)}`;
    triggerWavDownload(clip.blob, label);
  };

  return (
    <div className="bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 sm:p-5 space-y-4">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setDuration(el.duration);
            }
          }}
          onTimeUpdate={(e) => {
            if (!isSeekingRef.current) {
              setCurrentTime(e.currentTarget.currentTime);
            }
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(duration || clip.duration);
          }}
        />
      )}

      {/* Header row with unboxed metadata */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
            {clip.text}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              {clip.voiceName}
            </span>
            <span aria-hidden="true">·</span>
            <span>{clip.accent}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{clip.speed.toFixed(2)}×</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{clip.sampleRate / 1000} kHz WAV</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatBytes(clip.sizeBytes)}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download WAV</span>
        </button>
      </div>

      {/* Interactive Waveform Scrubber */}
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Audio playback progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration || clip.duration)}
        aria-valuenow={Math.round(currentTime)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            seekBy(5);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            seekBy(-5);
          } else if (e.key === ' ') {
            e.preventDefault();
            togglePlay();
          }
        }}
        onPointerDown={(e) => {
          isSeekingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekAtClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (isSeekingRef.current) {
            seekAtClientX(e.clientX);
          }
        }}
        onPointerUp={(e) => {
          if (isSeekingRef.current) {
            isSeekingRef.current = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }
        }}
        className="w-full cursor-pointer select-none rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <canvas ref={canvasRef} className="block w-full" />
      </div>

      {/* Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => seekBy(-5)}
            aria-label="Skip back 5 seconds"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="w-10 h-10 inline-flex items-center justify-center rounded-full bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-transform active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => seekBy(5)}
            aria-label="Skip forward 5 seconds"
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <span className="ml-2 font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
            {formatDuration(currentTime)} / {formatDuration(duration || clip.duration)}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={cycleRate}
            aria-label={`Playback speed ${playbackRate}x`}
            className="px-2.5 py-1 rounded-md font-mono text-xs tabular-nums font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            {playbackRate}×
          </button>

          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              aria-label="Volume"
              onChange={(e) => {
                const next = parseFloat(e.target.value);
                setVolume(next);
                if (next > 0 && isMuted) setIsMuted(false);
              }}
              className="studio-slider w-20 bg-zinc-200 dark:bg-zinc-700"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
