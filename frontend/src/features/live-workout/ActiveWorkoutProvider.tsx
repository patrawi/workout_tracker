import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuthContext } from "@/context/useAuthContext";
import type { ExerciseLatestSummary } from "@/lib/api/workouts";
import type { WeightUnit } from "@/lib/weight-unit";
import type { PlanExercise } from "@/features/coach/coach.types";
import type { ActiveWorkout, LiveSet, RestTimerPrefs } from "./types";
import {
  adjustRestTimerState,
  clearActiveWorkout,
  createBlankWorkout,
  createExerciseEntry,
  createNextSetFromPrevious,
  createWorkoutFromPlan,
  createWorkoutFromPrescription,
  loadActiveWorkout,
  loadRestPrefs,
  saveActiveWorkout,
  saveRestPrefs,
  toggleSetCompletion,
} from "./liveWorkout.utils";
import {
  ActiveWorkoutContext,
  type ActiveWorkoutContextValue,
  type PendingWorkoutLaunch,
} from "./active-workout-context";
import { playRestCompleteChime, unlockAudio } from "./audio";

interface PendingLaunchEntry {
  launch: PendingWorkoutLaunch;
  latestMap?: Map<string, ExerciseLatestSummary>;
}

function buildWorkoutFromLaunch(
  launch: PendingWorkoutLaunch,
  latestMap?: Map<string, ExerciseLatestSummary>,
  now: number = Date.now(),
): ActiveWorkout {
  switch (launch.kind) {
    case "blank":
      return createBlankWorkout(launch.title, now);
    case "plan":
      return createWorkoutFromPlan(launch.dayType, launch.rows, latestMap, now);
    case "prescription":
      return createWorkoutFromPrescription(
        launch.prescription,
        latestMap,
        now,
      );
  }
}

export function ActiveWorkoutProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuthContext();
  const [workout, setWorkout] = useState<ActiveWorkout | null>(() =>
    loadActiveWorkout(),
  );
  const [prefs, setPrefs] = useState<RestTimerPrefs>(() => loadRestPrefs());
  const [pending, setPending] = useState<PendingLaunchEntry | null>(null);
  const [restDoneMessage, setRestDoneMessage] = useState<string | null>(null);

  const workoutRef = useRef<ActiveWorkout | null>(workout);
  const prefsRef = useRef<RestTimerPrefs>(prefs);
  const pendingRef = useRef<PendingLaunchEntry | null>(null);
  const firedEndsAtRef = useRef<number | null>(null);
  const wasAuthenticatedRef = useRef(false);

  const commitWorkout = useCallback(
    (updater: (prev: ActiveWorkout | null) => ActiveWorkout | null) => {
      const next = updater(workoutRef.current);
      if (next === workoutRef.current) return;
      workoutRef.current = next;
      if (next) {
        saveActiveWorkout(next);
      } else {
        clearActiveWorkout();
      }
      setWorkout(next);
    },
    [],
  );

  const commitPrefs = useCallback((next: RestTimerPrefs) => {
    prefsRef.current = next;
    saveRestPrefs(next);
    setPrefs(next);
  }, []);

  // Clear any active workout on an actual logout transition, never on the
  // initial mount while auth is still being checked.
  useEffect(() => {
    if (isAuthenticated) {
      wasAuthenticatedRef.current = true;
      return;
    }
    if (!wasAuthenticatedRef.current) return;
    wasAuthenticatedRef.current = false;
    workoutRef.current = null;
    pendingRef.current = null;
    clearActiveWorkout();
    queueMicrotask(() => {
      setWorkout(null);
      setPending(null);
      setRestDoneMessage(null);
    });
  }, [isAuthenticated]);

  // Global timestamp-anchored rest-timer completion watcher.
  const restTimerEndsAt = workout?.restTimer?.endsAt ?? null;
  useEffect(() => {
    if (restTimerEndsAt === null) return;
    const endsAt = restTimerEndsAt;

    const check = () => {
      const current = workoutRef.current;
      const timer = current?.restTimer;
      if (!timer || timer.endsAt !== endsAt) return;
      const now = Date.now();
      if (now < timer.endsAt) return;
      if (firedEndsAtRef.current === timer.endsAt) return;
      firedEndsAtRef.current = timer.endsAt;
      const recent = now - timer.endsAt < 60_000;

      commitWorkout((prev) =>
        prev && prev.restTimer?.endsAt === endsAt
          ? { ...prev, restTimer: null }
          : prev,
      );

      if (recent) {
        playRestCompleteChime(prefsRef.current.soundEnabled);
        setRestDoneMessage("Rest complete — time for next set");
      }
    };

    const timeoutId = window.setTimeout(check, 0);
    const intervalId = window.setInterval(check, 250);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", check);
    };
  }, [restTimerEndsAt, commitWorkout]);

  const dismissRestDone = useCallback(() => {
    setRestDoneMessage(null);
  }, []);

  const requestStartWorkout = useCallback(
    (
      launch: PendingWorkoutLaunch,
      latestMap?: Map<string, ExerciseLatestSummary>,
    ): boolean => {
      if (workoutRef.current === null) {
        const next = buildWorkoutFromLaunch(launch, latestMap);
        firedEndsAtRef.current = null;
        commitWorkout(() => next);
        setRestDoneMessage(null);
        return true;
      }
      const entry: PendingLaunchEntry = { launch, latestMap };
      pendingRef.current = entry;
      setPending(entry);
      return false;
    },
    [commitWorkout],
  );

  const confirmReplaceWorkout = useCallback(() => {
    const entry = pendingRef.current;
    if (!entry) return;
    pendingRef.current = null;
    setPending(null);
    const next = buildWorkoutFromLaunch(entry.launch, entry.latestMap);
    firedEndsAtRef.current = null;
    commitWorkout(() => next);
    setRestDoneMessage(null);
  }, [commitWorkout]);

  const cancelReplaceWorkout = useCallback(() => {
    pendingRef.current = null;
    setPending(null);
  }, []);

  const clearWorkout = useCallback(() => {
    pendingRef.current = null;
    setPending(null);
    firedEndsAtRef.current = null;
    setRestDoneMessage(null);
    commitWorkout(() => null);
  }, [commitWorkout]);

  const discardWorkout = clearWorkout;
  const clearAfterSave = clearWorkout;

  const updateTitle = useCallback(
    (title: string) => {
      commitWorkout((prev) => (prev ? { ...prev, title } : prev));
    },
    [commitWorkout],
  );

  const addExercise = useCallback(
    (
      name: string,
      latest?: ExerciseLatestSummary,
      opts?: { muscleGroup?: string; planRow?: PlanExercise },
    ) => {
      commitWorkout((prev) => {
        if (!prev) return prev;
        const exercise = createExerciseEntry(name, latest, opts);
        return { ...prev, exercises: [...prev.exercises, exercise] };
      });
    },
    [commitWorkout],
  );

  const removeExercise = useCallback(
    (exerciseId: string) => {
      commitWorkout((prev) =>
        prev
          ? {
              ...prev,
              exercises: prev.exercises.filter((e) => e.id !== exerciseId),
            }
          : prev,
      );
    },
    [commitWorkout],
  );

  const moveExercise = useCallback(
    (exerciseId: string, direction: "up" | "down") => {
      commitWorkout((prev) => {
        if (!prev) return prev;
        const index = prev.exercises.findIndex((e) => e.id === exerciseId);
        if (index === -1) return prev;
        const targetIndex = direction === "up" ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= prev.exercises.length) {
          return prev;
        }
        const exercises = [...prev.exercises];
        const current = exercises[index]!;
        const neighbor = exercises[targetIndex]!;
        exercises[index] = neighbor;
        exercises[targetIndex] = current;
        return { ...prev, exercises };
      });
    },
    [commitWorkout],
  );

  const setExerciseUnit = useCallback(
    (exerciseId: string, unit: WeightUnit) => {
      commitWorkout((prev) =>
        prev
          ? {
              ...prev,
              exercises: prev.exercises.map((e) =>
                e.id === exerciseId ? { ...e, unit } : e,
              ),
            }
          : prev,
      );
    },
    [commitWorkout],
  );

  const setExerciseRest = useCallback(
    (exerciseId: string, restSeconds: number | null) => {
      const normalized =
        restSeconds === null
          ? null
          : Number.isFinite(restSeconds)
            ? Math.max(0, Math.round(restSeconds))
            : null;
      commitWorkout((prev) =>
        prev
          ? {
              ...prev,
              exercises: prev.exercises.map((e) =>
                e.id === exerciseId
                  ? { ...e, restSeconds: normalized }
                  : e,
              ),
            }
          : prev,
      );
    },
    [commitWorkout],
  );

  const addSet = useCallback(
    (exerciseId: string) => {
      commitWorkout((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          exercises: prev.exercises.map((exercise) => {
            if (exercise.id !== exerciseId) return exercise;
            const previousSet =
              exercise.sets[exercise.sets.length - 1];
            const nextSet = createNextSetFromPrevious(previousSet);
            return { ...exercise, sets: [...exercise.sets, nextSet] };
          }),
        };
      });
    },
    [commitWorkout],
  );

  const removeSet = useCallback(
    (exerciseId: string, setId: string) => {
      commitWorkout((prev) =>
        prev
          ? {
              ...prev,
              exercises: prev.exercises.map((exercise) =>
                exercise.id === exerciseId
                  ? {
                      ...exercise,
                      sets: exercise.sets.filter((s) => s.id !== setId),
                    }
                  : exercise,
              ),
            }
          : prev,
      );
    },
    [commitWorkout],
  );

  const updateSet = useCallback(
    (
      exerciseId: string,
      setId: string,
      patch: Partial<
        Pick<
          LiveSet,
          | "weightKg"
          | "reps"
          | "rpe"
          | "isBodyweight"
          | "isAssisted"
          | "pain"
          | "note"
        >
      >,
    ) => {
      commitWorkout((prev) =>
        prev
          ? {
              ...prev,
              exercises: prev.exercises.map((exercise) => {
                if (exercise.id !== exerciseId) return exercise;
                return {
                  ...exercise,
                  sets: exercise.sets.map((set) => {
                    if (set.id !== setId) return set;
                    const next: LiveSet = { ...set, ...patch };
                    if (patch.isBodyweight === true) {
                      next.isAssisted = false;
                    } else if (patch.isAssisted === true) {
                      next.isBodyweight = false;
                    }
                    return next;
                  }),
                };
              }),
            }
          : prev,
      );
    },
    [commitWorkout],
  );

  const toggleSetComplete = useCallback(
    (exerciseId: string, setId: string) => {
      unlockAudio();
      setRestDoneMessage(null);
      commitWorkout((prev) =>
        prev
          ? toggleSetCompletion(
              prev,
              exerciseId,
              setId,
              prefsRef.current.defaultSeconds,
              Date.now(),
            )
          : prev,
      );
    },
    [commitWorkout],
  );

  const copyPrevToSet = useCallback(
    (exerciseId: string, setId: string, weightKg: number, reps: number, rpe?: number) => {
      commitWorkout((prev) =>
        prev
          ? {
              ...prev,
              exercises: prev.exercises.map((exercise) =>
                exercise.id === exerciseId
                  ? {
                      ...exercise,
                      sets: exercise.sets.map((set) =>
                        set.id === setId
                          ? {
                              ...set,
                              weightKg,
                              reps,
                              ...(rpe !== undefined ? { rpe } : {}),
                            }
                          : set,
                      ),
                    }
                  : exercise,
              ),
            }
          : prev,
      );
    },
    [commitWorkout],
  );

  const startRestTimer = useCallback(
    (seconds: number, exerciseName?: string) => {
      unlockAudio();
      const now = Date.now();
      if (!Number.isFinite(seconds) || seconds <= 0) {
        commitWorkout((prev) =>
          prev ? { ...prev, restTimer: null } : prev,
        );
        return;
      }
      const durationSec = Math.max(1, Math.round(seconds));
      commitWorkout((prev) =>
        prev
          ? {
              ...prev,
              restTimer: {
                startedAt: now,
                endsAt: now + durationSec * 1000,
                durationSec,
                exerciseName: exerciseName || prev.title,
              },
            }
          : prev,
      );
      setRestDoneMessage(null);
    },
    [commitWorkout],
  );

  const adjustRestTimer = useCallback(
    (deltaSec: number) => {
      commitWorkout((prev) =>
        prev
          ? {
              ...prev,
              restTimer: adjustRestTimerState(
                prev.restTimer,
                deltaSec,
                Date.now(),
              ),
            }
          : prev,
      );
    },
    [commitWorkout],
  );

  const skipRestTimer = useCallback(() => {
    commitWorkout((prev) =>
      prev ? { ...prev, restTimer: null } : prev,
    );
  }, [commitWorkout]);

  const updatePrefs = useCallback(
    (patch: Partial<RestTimerPrefs>) => {
      commitPrefs({ ...prefsRef.current, ...patch });
    },
    [commitPrefs],
  );

  const value = useMemo<ActiveWorkoutContextValue>(
    () => ({
      workout,
      prefs,
      pendingLaunch: pending?.launch ?? null,
      restDoneMessage,
      dismissRestDone,
      requestStartWorkout,
      confirmReplaceWorkout,
      cancelReplaceWorkout,
      discardWorkout,
      clearAfterSave,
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
    }),
    [
      workout,
      prefs,
      pending,
      restDoneMessage,
      dismissRestDone,
      requestStartWorkout,
      confirmReplaceWorkout,
      cancelReplaceWorkout,
      discardWorkout,
      clearAfterSave,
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
    ],
  );

  return (
    <ActiveWorkoutContext.Provider value={value}>
      {children}
    </ActiveWorkoutContext.Provider>
  );
}
