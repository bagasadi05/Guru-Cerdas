import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';

export interface CbtAudioPlayerProps {
  audioUrl: string;
  maxPlays?: number | null;
  storageKey?: string;
  isPreview?: boolean;
  className?: string;
}

function readPlayCount(storageKey?: string): number {
  if (!storageKey) return 0;
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writePlayCount(storageKey: string | undefined, count: number): void {
  if (!storageKey) return;
  try {
    sessionStorage.setItem(storageKey, String(Math.max(0, count)));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const CbtAudioPlayer: React.FC<CbtAudioPlayerProps> = ({
  audioUrl,
  maxPlays = 0,
  storageKey,
  isPreview = false,
  className = '',
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasCountedSessionRef = useRef(false);

  const normalizedMaxPlays =
    typeof maxPlays === 'number' && Number.isFinite(maxPlays) && maxPlays > 0
      ? Math.floor(maxPlays)
      : 0;

  const [playsUsed, setPlaysUsed] = useState<number>(() => readPlayCount(storageKey));
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Sync state when audio source or storageKey changes
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    hasCountedSessionRef.current = false;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setHasError(false);
    setIsLoading(false);
    setPlaysUsed(readPlayCount(storageKey));
  }, [audioUrl, storageKey]);

  // Pause audio cleanly on unmount
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
      }
    };
  }, []);

  const isLimited = normalizedMaxPlays > 0 && !isPreview;
  const remainingPlays = isLimited ? Math.max(0, normalizedMaxPlays - playsUsed) : null;
  const isExhausted = isLimited && playsUsed >= normalizedMaxPlays && !hasCountedSessionRef.current;

  const incrementPlaySession = useCallback(() => {
    if (hasCountedSessionRef.current) return;
    hasCountedSessionRef.current = true;
    if (!isPreview) {
      setPlaysUsed((prev) => {
        const next = prev + 1;
        writePlayCount(storageKey, next);
        return next;
      });
    }
  }, [isPreview, storageKey]);

  const handleTogglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || hasError) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    if (isLimited && playsUsed >= normalizedMaxPlays && !hasCountedSessionRef.current) {
      return;
    }

    try {
      setIsLoading(true);
      await audio.play();
      incrementPlaySession();
      setIsPlaying(true);
      setHasError(false);
    } catch {
      setIsPlaying(false);
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  }, [hasError, incrementPlaySession, isLimited, isPlaying, normalizedMaxPlays, playsUsed]);

  const handleRetry = useCallback(() => {
    const audio = audioRef.current;
    setHasError(false);
    setIsPlaying(false);
    setCurrentTime(0);
    hasCountedSessionRef.current = false;
    if (audio) {
      audio.load();
    }
  }, []);

  const progressPct =
    duration > 0 && Number.isFinite(duration)
      ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
      : 0;

  return (
    <div
      className={`rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/70 p-3.5 space-y-2.5 ${className}`.trim()}
    >
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          setDuration(Number.isFinite(dur) ? dur : 0);
          setHasError(false);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPause={() => {
          setIsPlaying(false);
        }}
        onEnded={() => {
          setIsPlaying(false);
          hasCountedSessionRef.current = false;
          if (audioRef.current) {
            setCurrentTime(audioRef.current.duration || 0);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setIsLoading(false);
          setHasError(true);
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Volume2 className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
          <span>Audio Soal</span>
        </div>

        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
            isPreview
              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
              : isExhausted
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : normalizedMaxPlays > 0
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
          }`}
        >
          {isPreview
            ? normalizedMaxPlays > 0
              ? `Pratinjau (Batas siswa: ${normalizedMaxPlays}x)`
              : 'Pratinjau (Putar tak terbatas)'
            : normalizedMaxPlays > 0
              ? `Sisa putar: ${remainingPlays} / ${normalizedMaxPlays}`
              : 'Putar tak terbatas'}
        </span>
      </div>

      {hasError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Audio gagal dimuat. Periksa koneksi lalu coba lagi.
          </span>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Coba Lagi
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            disabled={isExhausted || isLoading}
            aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition shadow-sm ${
              isExhausted
                ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                : 'bg-brand-600 hover:bg-brand-700 text-white cursor-pointer'
            }`}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          <div className="flex-1 min-w-0 space-y-1">
            <div
              role="progressbar"
              aria-label="Progres pemutaran audio"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-brand-600 dark:bg-brand-500 transition-[width] duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span>{formatAudioTime(currentTime)}</span>
              <span>{formatAudioTime(duration)}</span>
            </div>
          </div>
        </div>
      )}

      {isExhausted && !hasError && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
          Batas pemutaran audio sudah habis.
        </p>
      )}
    </div>
  );
};

export default CbtAudioPlayer;
