import { useEffect, useState } from "react";
import { Clock, Play, Sun, Volume2, VolumeX } from "lucide-react";
import { useMobileKeyboardOpen } from "@/hooks/useMobileKeyboardOpen";
import {
  REST_PRESET_SECONDS,
  type RestTimerPrefs,
  type RestTimerState,
} from "../types";
import {
  computeRemainingSeconds,
  computeRestProgress,
  formatClock,
} from "../liveWorkout.utils";

export interface RestTimerBarProps {
  restTimer: RestTimerState | null;
  prefs: RestTimerPrefs;
  wakeLockActive: boolean;
  onAdjust: (deltaSec: number) => void;
  onSkip: () => void;
  onStartManual: (seconds: number) => void;
  onSelectDefaultSeconds: (seconds: number) => void;
  onToggleSound: () => void;
}

export function RestTimerBar({
  restTimer,
  prefs,
  wakeLockActive,
  onAdjust,
  onSkip,
  onStartManual,
  onSelectDefaultSeconds,
  onToggleSound,
}: RestTimerBarProps) {
  const keyboardOpen = useMobileKeyboardOpen("/workout/live");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasActiveTimer = restTimer !== null;

  useEffect(() => {
    if (!hasActiveTimer) return;
    const update = () => setNowMs(Date.now());
    const intervalId = window.setInterval(update, 250);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", update);
    };
  }, [hasActiveTimer]);

  if (keyboardOpen) return null;

  if (restTimer) {
    const effectiveNow = Math.max(nowMs, restTimer.startedAt);
    const remainingSec = computeRemainingSeconds(restTimer, effectiveNow);
    const progress = computeRestProgress(restTimer, effectiveNow);

    return (
      <div className="fixed left-0 right-0 bottom-[var(--mobile-tabbar-h)] sm:bottom-4 z-40 px-3 sm:px-4 pointer-events-none">
        <div className="pointer-events-auto max-w-4xl mx-auto rounded-2xl border border-[var(--accent-border)] bg-[var(--card)]/95 backdrop-blur-xl overflow-hidden">
          <div className="h-1 w-full bg-[var(--secondary)] overflow-hidden">
            <div
              className="h-full w-full origin-left bg-[var(--primary)]"
              style={{ transform: `scaleX(${progress})` }}
              aria-hidden="true"
            />
          </div>
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-accent-400)]">
                  REST
                </span>
                {wakeLockActive && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--secondary)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted-foreground)]">
                    <Sun className="h-3 w-3" aria-hidden="true" />
                    Awake
                  </span>
                )}
                <span className="hidden sm:block truncate text-xs text-[var(--muted-foreground)]">
                  {restTimer.exerciseName}
                </span>
              </div>
              <div className="text-2xl font-bold tabular-nums leading-none text-[var(--foreground)] mt-1">
                {formatClock(remainingSec)}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onAdjust(-15)}
                className="px-2.5 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-xs font-semibold tabular-nums text-[var(--foreground)]"
              >
                -15s
              </button>
              <button
                type="button"
                onClick={() => onAdjust(15)}
                className="px-2.5 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-xs font-semibold tabular-nums text-[var(--foreground)]"
              >
                +15s
              </button>
              <button
                type="button"
                onClick={onSkip}
                className="px-3 min-h-11 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-xs font-semibold text-[var(--color-accent-400)]"
              >
                Skip
              </button>
              <button
                type="button"
                aria-pressed={prefs.soundEnabled}
                aria-label={
                  prefs.soundEnabled
                    ? "Mute rest timer sound"
                    : "Enable rest timer sound"
                }
                onClick={onToggleSound}
                className="w-11 h-11 min-w-11 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--secondary)] grid place-items-center"
              >
                {prefs.soundEnabled ? (
                  <Volume2
                    className="h-4 w-4 text-[var(--primary)]"
                    aria-hidden="true"
                  />
                ) : (
                  <VolumeX
                    className="h-4 w-4 text-[var(--muted-foreground)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed left-0 right-0 bottom-[var(--mobile-tabbar-h)] sm:bottom-4 z-40 px-3 sm:px-4 pointer-events-none">
      <div className="pointer-events-auto max-w-4xl mx-auto rounded-2xl border border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-xl overflow-hidden">
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <Clock
              className="h-3.5 w-3.5 text-[var(--muted-foreground)]"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-[var(--muted-foreground)] shrink-0">
              Rest
            </span>
          </div>

          <div
            className="flex items-center gap-1.5 overflow-x-auto min-w-0"
            role="group"
            aria-label="Rest timer presets"
          >
            {REST_PRESET_SECONDS.map((sec) => {
              const active = prefs.defaultSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectDefaultSeconds(sec)}
                  className={`min-h-11 px-3 shrink-0 rounded-xl border text-xs font-semibold tabular-nums ${
                    active
                      ? "bg-[var(--accent-surface)] border-[var(--accent-border)] text-[var(--color-accent-400)]"
                      : "bg-[var(--secondary)] border-[var(--border)] text-[var(--muted-foreground)]"
                  }`}
                >
                  {sec === 0 ? "Off" : `${sec}s`}
                </button>
              );
            })}
          </div>

          {prefs.defaultSeconds > 0 && (
            <button
              type="button"
              onClick={() => onStartManual(prefs.defaultSeconds)}
              aria-label="Start rest timer"
              className="w-11 h-11 min-w-11 min-h-11 shrink-0 rounded-xl bg-[var(--accent-surface)] border border-[var(--accent-border)] text-[var(--color-accent-400)] grid place-items-center"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
