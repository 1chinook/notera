import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Pause, Play } from 'lucide-react';
import {
  formatTimeClock,
  type AudioTimelineMarker,
} from '../utils/workspace.js';

export interface AudioPlayerHandle {
  seekTo: (seconds: number, autoPlay?: boolean) => void;
}

interface AudioPlayerBarProps {
  src: string;
  fileName: string;
  markers: readonly AudioTimelineMarker[];
  onTimeUpdate?: (seconds: number) => void;
}

const SPEEDS = [1, 1.25, 1.5, 2] as const;
const BAR_COUNT = 64;

export const AudioPlayerBar = forwardRef<AudioPlayerHandle, AudioPlayerBarProps>(
  ({ src, fileName, markers, onTimeUpdate }, ref) => {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [speedIdx, setSpeedIdx] = useState(0);
    const [peaks, setPeaks] = useState<number[] | null>(null);

    useEffect(() => {
      setPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setPeaks(null);

      let cancelled = false;
      const decodeWaveform = async () => {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) return;
          const resp = await fetch(src);
          if (!resp.ok) return;
          const buf = await resp.arrayBuffer();
          const ctx = new AudioCtx();
          try {
            const decoded = await ctx.decodeAudioData(buf);
            if (cancelled) return;
            const channel = decoded.getChannelData(0);
            const blockSize = Math.max(1, Math.floor(channel.length / BAR_COUNT));
            const nextPeaks: number[] = [];
            for (let i = 0; i < BAR_COUNT; i += 1) {
              const start = i * blockSize;
              const end = Math.min(channel.length, start + blockSize);
              let max = 0;
              for (let j = start; j < end; j += 1) {
                const amp = Math.abs(channel[j] ?? 0);
                if (amp > max) max = amp;
              }
              nextPeaks.push(Math.max(0.14, Math.min(1, max * 1.15)));
            }
            setPeaks(nextPeaks);
            if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
              setDuration((prev) => (prev > 0 ? prev : decoded.duration));
            }
          } finally {
            void ctx.close().catch(() => {});
          }
        } catch {
          // Graceful fallback to plain accurate timeline scrubber when AudioContext cannot decode
        }
      };

      void decodeWaveform();
      return () => {
        cancelled = true;
      };
    }, [src]);

    const seekTo = (seconds: number, autoPlay = true) => {
      const el = audioRef.current;
      if (!el) return;
      const target = Math.max(
        0,
        duration > 0 ? Math.min(duration, seconds) : seconds,
      );
      el.currentTime = target;
      setCurrentTime(target);
      onTimeUpdate?.(target);
      if (autoPlay) {
        void el.play().catch(() => {
          // Autoplay may be blocked without direct user gesture
        });
      }
    };

    useImperativeHandle(ref, () => ({ seekTo }), [duration]);

    const togglePlay = () => {
      const el = audioRef.current;
      if (!el) return;
      if (el.paused) {
        void el.play().catch(() => {});
      } else {
        el.pause();
      }
    };

    const cycleSpeed = () => {
      const nextIdx = (speedIdx + 1) % SPEEDS.length;
      setSpeedIdx(nextIdx);
      if (audioRef.current) {
        audioRef.current.playbackRate = SPEEDS[nextIdx]!;
      }
    };

    const safeDuration =
      duration > 0
        ? duration
        : markers.length > 0
          ? Math.max(...markers.map((m) => m.seconds), 1)
          : 1;

    const progressRatio = Math.max(0, Math.min(1, currentTime / safeDuration));

    return (
      <footer
        aria-label="Ses oynatıcı ve zaman çizelgesi"
        className="h-[72px] shrink-0 border-t border-[#D8E2F8] bg-white px-4 sm:px-6 flex items-center gap-3 sm:gap-5 z-20"
      >
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setCurrentTime(t);
            onTimeUpdate?.(t);
          }}
        />

        {/* Circular pure electric blue Play button */}
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Duraklat' : 'Oynat'}
          title={fileName}
          className="h-10 w-10 rounded-full bg-[#153EFF] hover:bg-[#0F31D9] text-white flex items-center justify-center shrink-0 transition-colors"
        >
          {playing ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4 ml-0.5" aria-hidden="true" />
          )}
        </button>

        {/* Time */}
        <span className="font-mono-tech text-xs text-[#0D0F14] tabular-nums shrink-0">
          {formatTimeClock(currentTime)} <span className="text-[#525B6B]">/ {formatTimeClock(safeDuration)}</span>
        </span>

        {/* Real Audio Waveform or Clean Timeline */}
        <div className="relative flex-1 min-w-0 h-10 flex items-center">
          {peaks ? (
            <div
              className="w-full h-8 flex items-center gap-[2px] cursor-pointer"
              aria-hidden="true"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                seekTo(ratio * safeDuration, playing);
              }}
            >
              {peaks.map((amp, idx) => {
                const barRatio = idx / peaks.length;
                const active = barRatio <= progressRatio;
                return (
                  <span
                    key={idx}
                    style={{ height: `${Math.round(amp * 100)}%` }}
                    className={`flex-1 rounded-[1px] ${
                      active ? 'bg-[#153EFF]' : 'bg-[#C7D6FF]'
                    }`}
                  />
                );
              })}
            </div>
          ) : (
            <div className="w-full h-1.5 bg-[#E6EEFF] relative">
              <div
                style={{ width: `${progressRatio * 100}%` }}
                className="h-full bg-[#153EFF]"
              />
            </div>
          )}

          {/* Accessible range input overlaid transparently for keyboard & assistive seeking */}
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.5}
            value={Math.min(currentTime, safeDuration)}
            onChange={(e) => seekTo(Number(e.target.value), playing)}
            aria-label="Ses zaman çizelgesi"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        {/* Clickable chapter / source markers */}
        {markers.length > 0 && (
          <div className="hidden md:flex items-center gap-2 max-w-[30%] overflow-x-auto shrink-0">
            {markers.slice(0, 4).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => seekTo(m.seconds, true)}
                title={m.label}
                className="shrink-0 text-[11px] text-[#525B6B] hover:text-[#153EFF] border-b border-[#D8E2F8] hover:border-[#153EFF] pb-0.5 tabular-nums transition-colors"
              >
                <span className="font-mono-tech text-[#153EFF] mr-1">
                  {formatTimeClock(m.seconds)}
                </span>
                <span className="max-w-[110px] truncate inline-block align-bottom">
                  {m.label}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Speed */}
        <button
          type="button"
          onClick={cycleSpeed}
          aria-label="Oynatma hızını değiştir"
          className="font-mono-tech text-xs font-semibold text-[#0D0F14] hover:text-[#153EFF] border border-[#D8E2F8] hover:border-[#153EFF] px-2.5 py-1 tabular-nums shrink-0 transition-colors"
        >
          {SPEEDS[speedIdx]}x
        </button>
      </footer>
    );
  },
);

AudioPlayerBar.displayName = 'AudioPlayerBar';
