import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, Clock } from "lucide-react";
import DropToast from "@/components/DropToast";
import { useMobileKeyboardOpen } from "@/hooks/useMobileKeyboardOpen";
import { preloadRoute } from "@/lib/route-preload";
import { useActiveWorkout } from "../active-workout-context";
import {
  computeRemainingSeconds,
  formatClock,
  summarizeWorkout,
} from "../liveWorkout.utils";

export function ActiveWorkoutBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const keyboardOpen = useMobileKeyboardOpen(location.pathname);
  const { workout, restDoneMessage, dismissRestDone } = useActiveWorkout();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasWorkout = workout !== null;
  const hasRestTimer = workout?.restTimer !== null && workout?.restTimer !== undefined;

  useEffect(() => {
    if (!hasWorkout) return;
    const update = () => setNowMs(Date.now());
    const intervalId = window.setInterval(update, hasRestTimer ? 250 : 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", update);
    };
  }, [hasWorkout, hasRestTimer]);

  const showBar =
    workout !== null &&
    location.pathname !== "/workout/live" &&
    !keyboardOpen;

  let elapsedSeconds = 0;
  let summary = null;
  let effectiveNow = nowMs;
  if (workout) {
    effectiveNow = Math.max(
      nowMs,
      workout.startedAt,
      workout.restTimer?.startedAt ?? 0,
    );
    elapsedSeconds = Math.max(
      0,
      Math.floor((effectiveNow - workout.startedAt) / 1000),
    );
    summary = summarizeWorkout(workout);
  }

  return (
    <>
      {restDoneMessage !== null && (
        <DropToast
          key={restDoneMessage}
          message={restDoneMessage}
          tone="emerald"
          onDone={dismissRestDone}
        />
      )}

      {showBar && workout && summary && (
        <div className="fixed left-3 right-3 bottom-[calc(var(--mobile-tabbar-h)+0.5rem)] sm:left-auto sm:right-5 sm:bottom-5 sm:w-80 z-40">
          <button
            type="button"
            onClick={() => navigate("/workout/live")}
            onMouseEnter={() => preloadRoute("/workout/live")}
            onFocus={() => preloadRoute("/workout/live")}
            onTouchStart={() => preloadRoute("/workout/live")}
            className="w-full rounded-2xl border border-[var(--accent-border)] bg-[var(--card)]/95 backdrop-blur-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left min-h-14"
          >
            <span className="min-w-0 flex items-center gap-2.5">
              <span
                className="w-2.5 h-2.5 rounded-full bg-[var(--color-accent-400)] motion-safe:animate-pulse shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[var(--foreground)] truncate">
                  {workout.title}
                </span>
                <span className="block text-xs text-[var(--muted-foreground)] tabular-nums">
                  {formatClock(elapsedSeconds)} · {summary.completedSets}/
                  {summary.totalSets} sets
                </span>
              </span>
            </span>

            <span className="flex items-center gap-1.5 shrink-0">
              {workout.restTimer !== null && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] px-2 py-1 text-xs font-semibold tabular-nums text-[var(--color-accent-400)]">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {formatClock(
                    computeRemainingSeconds(workout.restTimer, effectiveNow),
                  )}
                </span>
              )}
              <ChevronRight
                className="h-4 w-4 text-[var(--muted-foreground)]"
                aria-hidden="true"
              />
            </span>
          </button>
        </div>
      )}
    </>
  );
}
