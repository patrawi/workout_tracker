import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { workoutsApi } from "@/lib/api/workouts";
import { queryKeys } from "@/lib/query-keys";
import { useWakeLock } from "@/features/live-workout/useWakeLock";
import { useActiveWorkout } from "@/features/live-workout/active-workout-context";
import {
  REST_PRESET_SECONDS,
  type ActiveWorkout,
} from "@/features/live-workout/types";
import {
  buildLatestExerciseMap,
  formatClock,
  lookupLatestExercise,
  summarizeWorkout,
} from "@/features/live-workout/liveWorkout.utils";
import { LiveExerciseCard } from "@/features/live-workout/components/LiveExerciseCard";
import { RestTimerBar } from "@/features/live-workout/components/RestTimerBar";
import { AddExerciseSheet } from "@/features/live-workout/components/AddExerciseSheet";
import { FinishWorkoutSheet } from "@/features/live-workout/components/FinishWorkoutSheet";
import { StartWorkoutSheet } from "@/features/live-workout/components/StartWorkoutSheet";

export default function LiveWorkoutPage() {
  const navigate = useNavigate();
  const {
    workout,
    prefs,
    updateTitle,
    addExercise,
    removeExercise,
    moveExercise,
    setExerciseUnit,
    setExerciseRest,
    addSet,
    removeSet,
    updateSet,
    toggleSetComplete,
    copyPrevToSet,
    startRestTimer,
    adjustRestTimer,
    skipRestTimer,
    updatePrefs,
    discardWorkout,
  } = useActiveWorkout();

  const { data: latestData } = useQuery({
    queryKey: queryKeys.workouts.latestByExercise(),
    queryFn: async () => {
      const res = await workoutsApi.getLatestByExercise();
      return res.success ? (res.data ?? null) : null;
    },
    refetchOnMount: "always",
  });
  const latestMap = useMemo(
    () => buildLatestExerciseMap(latestData ?? []),
    [latestData],
  );

  const { isSupported: wakeLockSupported, isActive: wakeLockActive } =
    useWakeLock(Boolean(workout) && prefs.wakeLockEnabled);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [startOpen, setStartOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [discardConfirm, setDiscardConfirm] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  const hasWorkout = workout !== null;
  useEffect(() => {
    if (!hasWorkout) return;
    const update = () => setNowMs(Date.now());
    const intervalId = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", update);
    };
  }, [hasWorkout]);

  if (workout === null) {
    return (
      <main className="max-w-lg mx-auto px-4 sm:px-6 pt-4">
        <div className="glass-card mx-auto p-6 text-center space-y-4">
          <h1 className="text-xl font-semibold text-[var(--foreground)]">
            No active workout
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Start a fresh session from a Coach plan or log exercises on the
            fly while you train.
          </p>
          <button
            type="button"
            onClick={() => setStartOpen(true)}
            className="btn-primary min-h-12 px-6 text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
          >
            Start Workout
          </button>
          <div>
            <Link
              to="/"
              className="inline-flex items-center justify-center min-h-11 px-4 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              Back to Home
            </Link>
          </div>
        </div>
        <StartWorkoutSheet
          open={startOpen}
          onClose={() => setStartOpen(false)}
        />
      </main>
    );
  }

  const summary = summarizeWorkout(workout);
  const effectiveNow = Math.max(nowMs, workout.startedAt);
  const elapsedSeconds = Math.max(
    0,
    Math.floor((effectiveNow - workout.startedAt) / 1000),
  );

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    updateTitle(trimmed || workout.title);
    setEditingTitle(false);
  };

  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 pt-1 pb-32 sm:pb-24">
      <div className="sticky top-[calc(env(safe-area-inset-top,0px)+4.25rem)] sm:top-[calc(env(safe-area-inset-top,0px)+5rem)] z-30 -mx-4 px-4 sm:-mx-6 sm:px-6 bg-[var(--background)]/95 backdrop-blur-md border-b border-[var(--border)] py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full bg-[var(--color-accent-400)] motion-safe:animate-pulse shrink-0"
                aria-hidden="true"
              />
              {editingTitle ? (
                <input
                  type="text"
                  autoFocus
                  value={titleDraft}
                  onChange={(event) => setTitleDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitTitle();
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      setEditingTitle(false);
                      setTitleDraft(workout.title);
                    }
                  }}
                  onBlur={commitTitle}
                  aria-label="Workout title"
                  className="glass-input min-w-0 flex-1 min-h-11 px-2 text-base font-semibold text-[var(--foreground)]"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(workout.title);
                    setEditingTitle(true);
                  }}
                  className="min-w-0 min-h-11 text-left text-base font-semibold text-[var(--foreground)] truncate cursor-pointer"
                  aria-label="Edit workout title"
                >
                  {workout.title}
                </button>
              )}
            </div>
            <p className="text-xs text-[var(--muted-foreground)] tabular-nums mt-0.5">
              {formatClock(elapsedSeconds)} · {summary.completedSets} /{" "}
              {summary.totalSets} sets
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-expanded={settingsOpen}
              aria-label="Workout settings"
              onClick={() => {
                setSettingsOpen((prev) => !prev);
                setDiscardConfirm(false);
              }}
              className="w-11 h-11 min-w-11 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] grid place-items-center text-lg leading-none"
            >
              ⋯
            </button>
            <button
              type="button"
              onClick={() => setFinishOpen(true)}
              className="btn-primary min-h-11 px-4 py-2 text-sm"
            >
              Finish
            </button>
          </div>
        </div>

        {settingsOpen && (
          <div className="rounded-2xl bg-[var(--card)] border border-[var(--border)] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={prefs.wakeLockEnabled}
                disabled={!wakeLockSupported}
                onClick={() =>
                  updatePrefs({ wakeLockEnabled: !prefs.wakeLockEnabled })
                }
                className={`min-h-11 px-3 rounded-xl border text-xs font-semibold ${
                  prefs.wakeLockEnabled && wakeLockSupported
                    ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                    : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                Wake Lock {prefs.wakeLockEnabled ? "On" : "Off"}
              </button>
              <button
                type="button"
                aria-pressed={prefs.soundEnabled}
                onClick={() =>
                  updatePrefs({ soundEnabled: !prefs.soundEnabled })
                }
                className={`min-h-11 px-3 rounded-xl border text-xs font-semibold ${
                  prefs.soundEnabled
                    ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                    : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
                }`}
              >
                Sound Chime {prefs.soundEnabled ? "On" : "Off"}
              </button>
            </div>
            {!wakeLockSupported && (
              <p className="text-xs text-[var(--muted-foreground)]">
                Screen Wake Lock is not supported on this browser.
              </p>
            )}

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1.5">
                Default Rest
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {REST_PRESET_SECONDS.map((sec) => {
                  const active = prefs.defaultSeconds === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updatePrefs({ defaultSeconds: sec })}
                      className={`min-h-11 px-2.5 rounded-xl border text-xs font-semibold tabular-nums ${
                        active
                          ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                          : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
                      }`}
                    >
                      {sec === 0 ? "Off" : `${sec}s`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border)]">
              {discardConfirm ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      discardWorkout();
                      setDiscardConfirm(false);
                      setSettingsOpen(false);
                      navigate("/");
                    }}
                    className="min-h-11 px-3 rounded-xl border border-[oklch(0.55_0.2_25_/_0.5)] bg-[oklch(0.55_0.2_25_/_0.18)] text-xs font-semibold text-[oklch(0.82_0.12_25)]"
                  >
                    Confirm Discard
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscardConfirm(false)}
                    className="min-h-11 px-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-xs font-semibold text-[var(--muted-foreground)]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setDiscardConfirm(true)}
                  className="min-h-11 px-3 rounded-xl border border-[oklch(0.55_0.2_25_/_0.4)] bg-[oklch(0.55_0.2_25_/_0.12)] text-xs font-semibold text-[oklch(0.82_0.12_25)]"
                >
                  Discard Workout
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3 mt-4">
        {workout.exercises.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)]/50 px-4 py-8 text-center text-sm text-[var(--muted-foreground)]">
            No exercises yet — tap Add Exercise below to get started.
          </div>
        ) : (
          workout.exercises.map((exercise, index) => (
            <LiveExerciseCard
              key={exercise.id}
              exercise={exercise}
              exerciseIndex={index}
              totalExercises={workout.exercises.length}
              latestSummary={lookupLatestExercise(
                latestMap,
                exercise.exerciseName,
              )}
              defaultRestSeconds={prefs.defaultSeconds}
              onUnitChange={(unit) => setExerciseUnit(exercise.id, unit)}
              onRestChange={(restSeconds) =>
                setExerciseRest(exercise.id, restSeconds)
              }
              onMove={(direction) => moveExercise(exercise.id, direction)}
              onRemove={() => removeExercise(exercise.id)}
              onAddSet={() => addSet(exercise.id)}
              onRemoveSet={(setId) => removeSet(exercise.id, setId)}
              onUpdateSet={(setId, patch) =>
                updateSet(exercise.id, setId, patch)
              }
              onToggleComplete={(setId) =>
                toggleSetComplete(exercise.id, setId)
              }
              onCopyPrev={(setId, weightKg, reps, rpe) =>
                copyPrevToSet(exercise.id, setId, weightKg, reps, rpe)
              }
            />
          ))
        )}

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="w-full min-h-12 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)] font-semibold text-sm flex items-center justify-center gap-2"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Exercise
        </button>

        <p className="text-center text-xs text-[var(--muted-foreground)] pt-1">
          Saved locally on every tick · works offline in the gym
        </p>
      </div>

      <RestTimerBar
        restTimer={workout.restTimer}
        prefs={prefs}
        wakeLockActive={wakeLockActive}
        onAdjust={adjustRestTimer}
        onSkip={skipRestTimer}
        onStartManual={(seconds) => startRestTimer(seconds)}
        onSelectDefaultSeconds={(seconds) =>
          updatePrefs({ defaultSeconds: seconds })
        }
        onToggleSound={() =>
          updatePrefs({ soundEnabled: !prefs.soundEnabled })
        }
      />

      <AddExerciseSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={(name, latest, opts) => addExercise(name, latest, opts)}
      />

      <FinishWorkoutSheet
        open={finishOpen}
        workout={workout as ActiveWorkout}
        onClose={() => setFinishOpen(false)}
        onSaved={(sessionId) => {
          setFinishOpen(false);
          navigate("/", {
            replace: true,
            state: { savedSessionId: sessionId },
          });
        }}
      />

      <StartWorkoutSheet
        open={startOpen}
        onClose={() => setStartOpen(false)}
      />
    </main>
  );
}
