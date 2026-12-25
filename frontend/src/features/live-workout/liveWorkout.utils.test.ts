import { describe, expect, test } from "bun:test";
import type {
  PlanExercise,
  SessionPrescription,
} from "@/features/coach/coach.types";
import type { ExerciseLatestSummary } from "@/lib/api/workouts";
import type { ActiveWorkout, LiveExercise, LiveSet } from "./types";
import {
  ACTIVE_WORKOUT_STORAGE_KEY,
  DEFAULT_REST_PREFS,
  REST_PREFS_STORAGE_KEY,
  adjustRestTimerState,
  buildConfirmPayload,
  buildLatestExerciseMap,
  clearActiveWorkout,
  computeRemainingSeconds,
  computeRestProgress,
  createBlankWorkout,
  createExerciseEntry,
  createNextSetFromPrevious,
  createWorkoutFromPlan,
  createWorkoutFromPrescription,
  formatClock,
  loadActiveWorkout,
  loadRestPrefs,
  lookupLatestExercise,
  saveActiveWorkout,
  saveRestPrefs,
  summarizeWorkout,
  toggleSetCompletion,
} from "./liveWorkout.utils";

function makePlanRow(overrides: Partial<PlanExercise> = {}): PlanExercise {
  return {
    position: 1,
    exercise_name: "Bench Press",
    is_bodyweight: false,
    target_weight: 80,
    sets: 3,
    rep_low: 8,
    rep_high: 10,
    rpe_low: 7,
    rpe_high: 8,
    exercise_role: "compound",
    progression_ladder: "double_12",
    notes: "",
    ...overrides,
  };
}

function makeLatest(
  overrides: Partial<ExerciseLatestSummary> = {},
): ExerciseLatestSummary {
  return {
    exercise_name: "Bench Press",
    muscle_group: "Chest",
    is_bodyweight: false,
    is_assisted: false,
    last_performed_at: "2024-01-01T10:00:00Z",
    sets: [
      { weight: 70, reps: 10, rpe: 8 },
      { weight: 75, reps: 8, rpe: 9 },
      { weight: 80, reps: 6, rpe: 0 },
    ],
    ...overrides,
  };
}

function makeSet(overrides: Partial<LiveSet> = {}): LiveSet {
  return {
    id: `set-${Math.random()}`,
    weightKg: null,
    reps: null,
    rpe: null,
    completed: false,
    completedAt: null,
    isBodyweight: false,
    isAssisted: false,
    pain: false,
    note: "",
    ...overrides,
  };
}

function makeExercise(
  overrides: Partial<LiveExercise> = {},
): LiveExercise {
  return {
    id: "exercise-1",
    exerciseName: "Bench Press",
    muscleGroup: "Chest",
    unit: "kg",
    restSeconds: null,
    notes: "",
    sets: [],
    ...overrides,
  };
}

function makeWorkout(overrides: Partial<ActiveWorkout> = {}): ActiveWorkout {
  return {
    id: "workout-1",
    title: "Push Day",
    source: { kind: "blank" },
    startedAt: 1000,
    exercises: [],
    restTimer: null,
    ...overrides,
  };
}

interface MemoryStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  data: Map<string, string>;
}

function createMemoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    data,
  };
}

describe("buildLatestExerciseMap / lookupLatestExercise", () => {
  test("exact match first, then trimmed case-insensitive fallback", () => {
    const bench = makeLatest({ exercise_name: "Bench Press" });
    const row = makeLatest({ exercise_name: "Row" });
    const map = buildLatestExerciseMap([bench, row]);

    expect(lookupLatestExercise(map, "Bench Press")).toBe(bench);
    expect(lookupLatestExercise(map, "  bench press ")).toBe(bench);
    expect(lookupLatestExercise(map, "row")).toBe(row);
    expect(lookupLatestExercise(map, "Squat")).toBeUndefined();
    expect(lookupLatestExercise(undefined, "Bench Press")).toBeUndefined();
  });
});

describe("createWorkoutFromPlan", () => {
  test("seeds sets, targets, latest muscle group, and source/title", () => {
    const now = 123456;
    const latest = makeLatest({ muscle_group: "Chest" });
    const map = buildLatestExerciseMap([latest]);

    const workout = createWorkoutFromPlan(
      "Push",
      [
        makePlanRow({ sets: 2 }),
        makePlanRow({
          exercise_name: "Pull-up",
          is_bodyweight: true,
          target_weight: 20,
          sets: 1,
        }),
      ],
      map,
      now,
    );

    expect(workout.title).toBe("Push Day");
    expect(workout.source).toEqual({ kind: "plan", dayType: "Push" });
    expect(workout.startedAt).toBe(now);
    expect(workout.restTimer).toBeNull();

    const bench = workout.exercises[0]!;
    expect(bench.exerciseName).toBe("Bench Press");
    expect(bench.muscleGroup).toBe("Chest");
    expect(bench.sets).toHaveLength(2);
    expect(bench.sets[0]).toMatchObject({
      weightKg: 80,
      reps: 8,
      rpe: 7,
      isBodyweight: false,
      isAssisted: false,
      targetWeightKg: 80,
      targetRepLow: 8,
      targetRepHigh: 10,
      targetRpeLow: 7,
      targetRpeHigh: 8,
      completed: false,
    });

    const pullup = workout.exercises[1]!;
    expect(pullup.sets).toHaveLength(1);
    expect(pullup.sets[0]).toMatchObject({
      weightKg: 0,
      isBodyweight: true,
      isAssisted: false,
    });
    expect(pullup.muscleGroup).toBe("Other");
  });

  test("Upper Flex title, minimum 1 set, latest fallbacks for missing targets", () => {
    const latest = makeLatest({
      exercise_name: "Machine Incline Press / Converging",
      muscle_group: "Chest",
      sets: [
        { weight: 50, reps: 12, rpe: 8 },
        { weight: 55, reps: 10, rpe: 9 },
      ],
    });
    const map = buildLatestExerciseMap([latest]);

    const workout = createWorkoutFromPlan(
      "Upper Flex",
      [
        makePlanRow({
          exercise_name: "Machine Incline Press / Converging",
          target_weight: null,
          sets: 0,
          rep_low: 0,
          rpe_low: 0,
        }),
        makePlanRow({
          exercise_name: "machine incline press / converging ",
          target_weight: null,
          sets: 3,
          rep_low: 0,
          rpe_low: 0,
        }),
      ],
      map,
      500,
    );

    expect(workout.title).toBe("Upper Flex");
    expect(workout.source).toEqual({ kind: "plan", dayType: "Upper Flex" });
    expect(workout.exercises[0]!.sets).toHaveLength(3);
    expect(workout.exercises[0]!.sets[0]).toMatchObject({
      weightKg: 50,
      reps: 12,
      rpe: null,
    });
    expect(workout.exercises[1]!.muscleGroup).toBe("Chest");
    expect(workout.exercises[1]!.sets.map((s) => s.weightKg)).toEqual([
      50, 55, 50,
    ]);
    expect(workout.exercises[1]!.sets.map((s) => s.reps)).toEqual([12, 10, null]);
  });
});

describe("createWorkoutFromPrescription", () => {
  test("uses prescription title or Coach Session fallback and seeds rows", () => {
    const latest = makeLatest({
      exercise_name: "Dumbbell Hammer Curl",
      muscle_group: "Arms",
      sets: [{ weight: 14, reps: 12, rpe: 0 }],
    });
    const map = buildLatestExerciseMap([latest]);
    const prescription: SessionPrescription = {
      kind: "upper_flex",
      title: "Upper Flex A",
      exercises: [
        {
          ...makePlanRow({
            exercise_name: "Dumbbell Hammer Curl",
            target_weight: null,
            sets: 2,
            rep_low: 10,
            rep_high: 12,
            rpe_low: 8,
            rpe_high: 9,
          }),
          source_day_type: "Pull",
        },
      ],
    };

    const workout = createWorkoutFromPrescription(prescription, map, 777);
    expect(workout.title).toBe("Upper Flex A");
    expect(workout.source).toEqual({
      kind: "prescription",
      title: "Upper Flex A",
    });
    expect(workout.startedAt).toBe(777);
    expect(workout.exercises[0]!.muscleGroup).toBe("Arms");
    expect(workout.exercises[0]!.sets).toHaveLength(2);
    expect(workout.exercises[0]!.sets[0]).toMatchObject({
      weightKg: 14,
      reps: 10,
      rpe: 8,
    });

    const untitled = createWorkoutFromPrescription(
      { ...prescription, title: "" },
      undefined,
      888,
    );
    expect(untitled.title).toBe("Coach Session");
    expect(untitled.exercises[0]!.sets[0]).toMatchObject({
      weightKg: null,
      reps: 10,
      rpe: 8,
    });
  });
});

describe("createBlankWorkout / createExerciseEntry", () => {
  test("blank workout defaults title and empty exercises", () => {
    const workout = createBlankWorkout(undefined, 42);
    expect(workout.title).toBe("Workout");
    expect(workout.source).toEqual({ kind: "blank" });
    expect(workout.startedAt).toBe(42);
    expect(workout.exercises).toEqual([]);
    expect(workout.restTimer).toBeNull();

    expect(createBlankWorkout("  Custom  ", 1).title).toBe("Custom");
  });

  test("seeds from latest history or falls back to 3 blank sets", () => {
    const latest = makeLatest({
      muscle_group: "Chest",
      is_bodyweight: true,
      is_assisted: true,
      sets: [
        { weight: 10, reps: 8, rpe: 9 },
        { weight: 12, reps: 6, rpe: 0 },
      ],
    });

    const fromHistory = createExerciseEntry("  Bench Press  ", latest, {
      muscleGroup: "  Chest  ",
    });
    expect(fromHistory.exerciseName).toBe("Bench Press");
    expect(fromHistory.muscleGroup).toBe("Chest");
    expect(fromHistory.sets).toHaveLength(2);
    expect(fromHistory.sets[0]).toMatchObject({
      weightKg: 10,
      reps: 8,
      rpe: 9,
      isBodyweight: true,
      isAssisted: false,
      completed: false,
    });
    expect(fromHistory.sets[1]!.rpe).toBeNull();

    const blank = createExerciseEntry("Squat");
    expect(blank.muscleGroup).toBe("Other");
    expect(blank.sets).toHaveLength(3);
    for (const set of blank.sets) {
      expect(set).toMatchObject({
        weightKg: null,
        reps: null,
        rpe: null,
        completed: false,
        isBodyweight: false,
        isAssisted: false,
      });
    }

    const fromPlanRow = createExerciseEntry("Bench Press", undefined, {
      planRow: makePlanRow({ sets: 1 }),
      muscleGroup: "Other",
    });
    expect(fromPlanRow.muscleGroup).toBe("Other");
    expect(fromPlanRow.sets).toHaveLength(1);
    expect(fromPlanRow.sets[0]!.weightKg).toBe(80);
  });

  test("createNextSetFromPrevious clones load/reps/rpe/flags/targets with fresh state", () => {
    const prev = makeSet({
      id: "old",
      weightKg: 100,
      reps: 5,
      rpe: 9,
      completed: true,
      completedAt: 999,
      isBodyweight: false,
      isAssisted: true,
      pain: true,
      note: "tough",
      targetWeightKg: 100,
      targetRepLow: 5,
      targetRepHigh: 6,
      targetRpeLow: 8,
      targetRpeHigh: 9,
    });

    const next = createNextSetFromPrevious(prev);
    expect(next.id).not.toBe("old");
    expect(next).toMatchObject({
      weightKg: 100,
      reps: 5,
      rpe: 9,
      completed: false,
      completedAt: null,
      isBodyweight: false,
      isAssisted: true,
      pain: false,
      note: "",
      targetWeightKg: 100,
      targetRepLow: 5,
      targetRepHigh: 6,
      targetRpeLow: 8,
      targetRpeHigh: 9,
    });
    expect(prev.completed).toBe(true);

    const blank = createNextSetFromPrevious();
    expect(blank).toMatchObject({
      weightKg: null,
      reps: null,
      rpe: null,
      completed: false,
    });
  });
});

describe("ID generation", () => {
  test("generates unique non-empty ids across reload-like repeated calls", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const workout = createBlankWorkout(`W${i}`, i);
      expect(workout.id.length).toBeGreaterThan(0);
      ids.add(workout.id);

      const exercise = createExerciseEntry(`Exercise ${i}`);
      expect(exercise.id.length).toBeGreaterThan(0);
      ids.add(exercise.id);

      for (const set of exercise.sets) {
        expect(set.id.length).toBeGreaterThan(0);
        ids.add(set.id);
      }

      const nextSet = createNextSetFromPrevious(exercise.sets[0]);
      expect(nextSet.id.length).toBeGreaterThan(0);
      ids.add(nextSet.id);
    }
    // 20 workouts + 20 exercises + 20*3 blank sets + 20 next sets
    expect(ids.size).toBe(120);
  });
});

describe("toggleSetCompletion", () => {
  test("auto-fills blank load/reps from prior set and starts rest timer", () => {
    const first = makeSet({ id: "s1", weightKg: 80, reps: 10, completed: true });
    const second = makeSet({ id: "s2" });
    const workout = makeWorkout({
      exercises: [makeExercise({ id: "e1", sets: [first, second] })],
    });

    const next = toggleSetCompletion(workout, "e1", "s2", 90, 5000);
    const nextExercise = next.exercises[0]!;
    const nextSecond = nextExercise.sets[1]!;
    expect(nextSecond).toMatchObject({
      weightKg: 80,
      reps: 10,
      completed: true,
      completedAt: 5000,
    });
    expect(next.restTimer).toEqual({
      startedAt: 5000,
      endsAt: 95000,
      durationSec: 90,
      exerciseName: "Bench Press",
    });

    // Inputs are never mutated.
    expect(second.completed).toBe(false);
    expect(second.weightKg).toBeNull();
    expect(workout.restTimer).toBeNull();
  });

  test("auto-fill prefers target values and bodyweight clears weight to 0", () => {
    const first = makeSet({ id: "s1", weightKg: 50, reps: 12 });
    const target = makeSet({
      id: "s2",
      targetWeightKg: 60,
      targetRepLow: 8,
    });
    const bodyweight = makeSet({
      id: "s3",
      isBodyweight: true,
      weightKg: null,
      targetWeightKg: 999,
    });
    const workout = makeWorkout({
      exercises: [
        makeExercise({ id: "e1", sets: [first, target, bodyweight] }),
      ],
    });

    const afterTarget = toggleSetCompletion(workout, "e1", "s2", 60, 100);
    expect(afterTarget.exercises[0]!.sets[1]).toMatchObject({
      weightKg: 60,
      reps: 8,
    });

    const afterBodyweight = toggleSetCompletion(workout, "e1", "s3", 60, 100);
    expect(afterBodyweight.exercises[0]!.sets[2]).toMatchObject({
      weightKg: 0,
      completed: true,
    });
  });

  test("respects per-exercise rest override and 0 Off", () => {
    const setOverride = makeSet({ id: "s1", weightKg: 20, reps: 10 });
    const setOff = makeSet({ id: "s2", weightKg: 20, reps: 10 });
    const workout = makeWorkout({
      exercises: [
        makeExercise({
          id: "e1",
          restSeconds: 45,
          sets: [setOverride],
        }),
        makeExercise({
          id: "e2",
          exerciseName: "Row",
          restSeconds: 0,
          sets: [setOff],
        }),
      ],
    });

    const override = toggleSetCompletion(workout, "e1", "s1", 90, 1000);
    expect(override.restTimer).toEqual({
      startedAt: 1000,
      endsAt: 46000,
      durationSec: 45,
      exerciseName: "Bench Press",
    });

    const off = toggleSetCompletion(workout, "e2", "s2", 90, 1000);
    expect(off.restTimer).toBeNull();
  });

  test("unticking does not start or change the rest timer", () => {
    const activeTimer = {
      startedAt: 1000,
      endsAt: 61000,
      durationSec: 60,
      exerciseName: "Bench Press",
    };
    const set = makeSet({
      id: "s1",
      weightKg: 80,
      reps: 8,
      completed: true,
      completedAt: 2000,
    });
    const workout = makeWorkout({
      restTimer: activeTimer,
      exercises: [makeExercise({ id: "e1", sets: [set] })],
    });

    const next = toggleSetCompletion(workout, "e1", "s1", 90, 9000);
    expect(next.exercises[0]!.sets[0]).toMatchObject({
      completed: false,
      completedAt: null,
    });
    expect(next.restTimer).toBe(activeTimer);

    const noTimerWorkout = makeWorkout({
      restTimer: null,
      exercises: [makeExercise({ id: "e1", sets: [set] })],
    });
    const nextNoTimer = toggleSetCompletion(
      noTimerWorkout,
      "e1",
      "s1",
      90,
      9000,
    );
    expect(nextNoTimer.restTimer).toBeNull();
  });
});

describe("rest timer utilities", () => {
  const timer = {
    startedAt: 1000,
    endsAt: 11000,
    durationSec: 10,
    exerciseName: "Bench Press",
  };

  test("computeRemainingSeconds accounts for background jumps and clamps to 0", () => {
    expect(computeRemainingSeconds(null, 5000)).toBe(0);
    expect(computeRemainingSeconds(timer, 1000)).toBe(10);
    expect(computeRemainingSeconds(timer, 4000)).toBe(7);
    expect(computeRemainingSeconds(timer, 9500)).toBe(2);
    expect(computeRemainingSeconds(timer, 11000)).toBe(0);
    expect(computeRemainingSeconds(timer, 250000)).toBe(0);
  });

  test("computeRestProgress returns clamped fraction remaining", () => {
    expect(computeRestProgress(null, 5000)).toBe(0);
    expect(computeRestProgress(timer, 1000)).toBe(1);
    expect(computeRestProgress(timer, 6000)).toBe(0.5);
    expect(computeRestProgress(timer, 0)).toBe(1);
    expect(computeRestProgress(timer, 12000)).toBe(0);
  });

  test("adjustRestTimerState adds/subtracts time and returns null when elapsed", () => {
    expect(adjustRestTimerState(null, 15, 5000)).toBeNull();

    const extended = adjustRestTimerState(timer, 15, 6000);
    expect(extended).toEqual({
      startedAt: 1000,
      endsAt: 26000,
      durationSec: 20,
      exerciseName: "Bench Press",
    });

    const reduced = adjustRestTimerState(timer, -5, 4000);
    expect(reduced).toEqual({
      startedAt: 1000,
      endsAt: 6000,
      durationSec: 10,
      exerciseName: "Bench Press",
    });

    expect(adjustRestTimerState(timer, -5, 6000)).toBeNull();
    expect(adjustRestTimerState(timer, -10, 6000)).toBeNull();
  });

  test("formatClock formats M:SS and H:MM:SS with clamping", () => {
    expect(formatClock(-15)).toBe("0:00");
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(5)).toBe("0:05");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(599)).toBe("9:59");
    expect(formatClock(3599)).toBe("59:59");
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3661)).toBe("1:01:01");
  });
});

describe("summarizeWorkout / buildConfirmPayload", () => {
  const thaiNote = "หนักมาก";
  const workout = makeWorkout({
    title: "Push Day",
    exercises: [
      makeExercise({
        id: "e1",
        exerciseName: "Bench Press",
        muscleGroup: "Chest",
        unit: "kg",
        sets: [
          makeSet({
            id: "s1",
            weightKg: 80,
            reps: 8,
            rpe: 12,
            completed: true,
            completedAt: 1000,
            note: thaiNote,
          }),
          makeSet({
            id: "s2",
            weightKg: 60.126,
            reps: -5,
            rpe: -3,
            completed: true,
            completedAt: 2000,
            note: "felt heavy",
            pain: true,
          }),
          makeSet({
            id: "s3",
            weightKg: 100,
            reps: 5,
            rpe: 9,
            completed: false,
          }),
        ],
      }),
      makeExercise({
        id: "e2",
        exerciseName: "Pull-up",
        muscleGroup: "",
        sets: [
          makeSet({
            id: "s4",
            weightKg: 0,
            reps: 12,
            rpe: 8,
            completed: true,
            completedAt: 3000,
            isBodyweight: true,
            isAssisted: true,
          }),
        ],
      }),
    ],
  });

  test("summarizeWorkout counts sets, active exercises, and non-bodyweight volume", () => {
    expect(summarizeWorkout(workout)).toEqual({
      completedSets: 3,
      totalSets: 4,
      uncheckedSets: 1,
      activeExercises: 2,
      totalVolumeKg: 640,
    });

    const bodyweightOnly = makeWorkout({
      exercises: [
        makeExercise({
          sets: [
            makeSet({
              weightKg: 10,
              reps: 10,
              completed: true,
              isBodyweight: true,
            }),
          ],
        }),
      ],
    });
    expect(summarizeWorkout(bodyweightOnly).totalVolumeKg).toBe(0);
  });

  test("handles empty workouts, zero completed sets, and non-finite numbers", () => {
    expect(summarizeWorkout(makeWorkout())).toEqual({
      completedSets: 0,
      totalSets: 0,
      uncheckedSets: 0,
      activeExercises: 0,
      totalVolumeKg: 0,
    });

    const allUnchecked = makeWorkout({
      exercises: [makeExercise({ sets: [makeSet({ weightKg: 50, reps: 10 })] })],
    });
    expect(summarizeWorkout(allUnchecked)).toEqual({
      completedSets: 0,
      totalSets: 1,
      uncheckedSets: 1,
      activeExercises: 0,
      totalVolumeKg: 0,
    });

    const nonFinite = makeWorkout({
      exercises: [
        makeExercise({
          sets: [
            makeSet({
              weightKg: Infinity,
              reps: 10,
              completed: true,
            }),
            makeSet({
              weightKg: 80,
              reps: Infinity,
              completed: true,
            }),
            makeSet({
              weightKg: NaN,
              reps: NaN,
              completed: true,
            }),
            makeSet({
              weightKg: 20,
              reps: 5,
              completed: true,
            }),
          ],
        }),
      ],
    });
    expect(summarizeWorkout(nonFinite)).toEqual({
      completedSets: 4,
      totalSets: 4,
      uncheckedSets: 0,
      activeExercises: 1,
      totalVolumeKg: 100,
    });
  });

  test("summarizes and builds empty and non-finite payloads safely", () => {
    const activity = {
      walked_10k: false,
      did_liss: false,
      did_stretch: false,
      notes: "",
    };
    const empty = makeWorkout({ title: "Empty" });
    expect(summarizeWorkout(empty)).toMatchObject({
      completedSets: 0,
      totalSets: 0,
      totalVolumeKg: 0,
    });
    const emptyPayload = buildConfirmPayload(empty, activity, 0);
    expect(emptyPayload.items).toEqual([]);
    expect(emptyPayload.raw_text).toBe("[live workout: Empty]");

    const nonFinite = makeWorkout({
      title: "Bad numbers",
      exercises: [
        makeExercise({
          sets: [
            makeSet({
              weightKg: NaN,
              reps: Infinity,
              rpe: NaN,
              completed: true,
              note: "ok",
            }),
            makeSet({
              weightKg: Infinity,
              reps: NaN,
              rpe: Infinity,
              completed: true,
            }),
          ],
        }),
      ],
    });
    const payload = buildConfirmPayload(nonFinite, activity, 0);
    expect(payload.items).toHaveLength(2);
    for (const item of payload.items) {
      expect(item.weight).toBe(0);
      expect(item.reps).toBe(0);
      expect(item.rpe).toBe(0);
    }
  });

  test("buildConfirmPayload maps only completed sets into strict confirm contract", () => {
    const activity = {
      walked_10k: false,
      did_liss: false,
      did_stretch: false,
      notes: "",
    };
    const now = Date.UTC(2024, 0, 2, 3, 4, 5);
    const payload = buildConfirmPayload(workout, activity, now);

    expect(payload.activity).toEqual(activity);
    expect(payload.created_at).toBe("2024-01-02 03:04:05");
    expect(payload.raw_text.startsWith("[live workout: Push Day]\n")).toBe(true);
    expect(payload.raw_text).toContain("Bench Press:");
    expect(payload.raw_text).toContain("Pull-up:");
    expect(payload.items).toHaveLength(3);

    expect(payload.items[0]).toEqual({
      exercise_name: "Bench Press",
      weight: 80,
      reps: 8,
      rpe: 10,
      is_bodyweight: false,
      is_assisted: false,
      pain: false,
      variant_details: "",
      notes_thai: thaiNote,
      notes_english: "",
      tags: [],
      muscle_group: "Chest",
    });

    // Canonical kg preserved even when the exercise display unit is lb;
    // weight rounded to 2 decimals, reps/rpe clamped >= 0, English note routed.
    const lbWorkout = makeWorkout({
      title: "Arms",
      exercises: [
        makeExercise({
          exerciseName: "Curl",
          muscleGroup: "",
          unit: "lb",
          sets: [
            makeSet({
              id: "u1",
              weightKg: 22.226,
              reps: -2,
              rpe: -4,
              completed: true,
              note: "felt heavy",
            }),
          ],
        }),
      ],
    });
    const lbPayload = buildConfirmPayload(lbWorkout, activity, now);
    expect(lbPayload.items[0]).toMatchObject({
      exercise_name: "Curl",
      weight: 22.23,
      reps: 0,
      rpe: 0,
      variant_details: "",
      notes_thai: "",
      notes_english: "felt heavy",
      muscle_group: "Other",
    });

    // Pain flag, bodyweight flags, and variant_details remain a string.
    expect(payload.items[1]).toMatchObject({
      weight: 60.13,
      reps: 0,
      rpe: 0,
      pain: true,
      variant_details: "",
      notes_thai: "",
      notes_english: "felt heavy",
    });
    expect(payload.items[2]).toMatchObject({
      exercise_name: "Pull-up",
      weight: 0,
      reps: 12,
      rpe: 8,
      is_bodyweight: true,
      is_assisted: true,
      muscle_group: "Other",
    });
  });
});

describe("storage helpers", () => {
  test("active workout save/load/clear round-trip and corrupt JSON recovery", () => {
    const storage = createMemoryStorage();
    const workout = createWorkoutFromPlan(
      "Push",
      [makePlanRow({ sets: 1 })],
      undefined,
      999,
    );

    expect(loadActiveWorkout(storage)).toBeNull();
    saveActiveWorkout(workout, storage);
    expect(storage.getItem(ACTIVE_WORKOUT_STORAGE_KEY)).not.toBeNull();
    expect(loadActiveWorkout(storage)).toEqual(workout);

    clearActiveWorkout(storage);
    expect(loadActiveWorkout(storage)).toBeNull();

    const corrupt = createMemoryStorage({
      [ACTIVE_WORKOUT_STORAGE_KEY]: "{not valid json",
    });
    expect(loadActiveWorkout(corrupt)).toBeNull();

    const badShape = createMemoryStorage({
      [ACTIVE_WORKOUT_STORAGE_KEY]: JSON.stringify({
        id: "w1",
        title: "Bad",
        startedAt: "not-a-number",
        exercises: [],
      }),
    });
    expect(loadActiveWorkout(badShape)).toBeNull();

    const badExercises = createMemoryStorage({
      [ACTIVE_WORKOUT_STORAGE_KEY]: JSON.stringify({
        id: "w1",
        title: "Bad",
        startedAt: 1,
        exercises: "nope",
      }),
    });
    expect(loadActiveWorkout(badExercises)).toBeNull();
  });

  test("rejects malformed persisted source, exercise, set, and restTimer fields", () => {
    function validPersisted(): ActiveWorkout {
      const workout = createBlankWorkout("Stored", 100);
      workout.exercises = [
        {
          id: "ex-1",
          exerciseName: "Bench Press",
          muscleGroup: "Chest",
          unit: "kg",
          restSeconds: null,
          notes: "",
          sets: [
            {
              id: "set-1",
              weightKg: 80,
              reps: 8,
              rpe: 8,
              completed: false,
              completedAt: null,
              isBodyweight: false,
              isAssisted: false,
              pain: false,
              note: "",
            },
          ],
        },
      ];
      return workout;
    }

    const storeOf = (value: unknown) =>
      createMemoryStorage({
        [ACTIVE_WORKOUT_STORAGE_KEY]: JSON.stringify(value),
      });

    const persisted = validPersisted();
    expect(loadActiveWorkout(storeOf(persisted))).toEqual(persisted);

    // Malformed source shapes.
    for (const source of [
      null,
      { kind: "unknown" },
      { kind: "plan", dayType: "Cardio" },
      { kind: "plan" },
      { kind: "prescription", title: 7 },
    ]) {
      const bad = validPersisted() as unknown as Record<string, unknown>;
      bad.source = source;
      expect(loadActiveWorkout(storeOf(bad))).toBeNull();
    }

    // Invalid unit.
    const badUnit = validPersisted();
    (badUnit.exercises[0] as { unit: string }).unit = "stone";
    expect(loadActiveWorkout(storeOf(badUnit))).toBeNull();

    // Malformed sets[i]: non-boolean completed or missing note.
    const badCompleted = validPersisted();
    (badCompleted.exercises[0]!.sets[0] as unknown as Record<string, unknown>)
      .completed = "yes";
    expect(loadActiveWorkout(storeOf(badCompleted))).toBeNull();

    const missingNote = validPersisted();
    delete (missingNote.exercises[0]!.sets[0] as unknown as Record<string, unknown>)
      .note;
    expect(loadActiveWorkout(storeOf(missingNote))).toBeNull();

    // restSeconds undefined is rejected (must be null or finite >= 0).
    const undefinedRest = validPersisted();
    delete (undefinedRest.exercises[0] as unknown as Record<string, unknown>)
      .restSeconds;
    expect(loadActiveWorkout(storeOf(undefinedRest))).toBeNull();

    const negativeRest = validPersisted();
    negativeRest.exercises[0]!.restSeconds = -1;
    expect(loadActiveWorkout(storeOf(negativeRest))).toBeNull();

    // restTimer durationSec must be > 0.
    const badTimer = validPersisted();
    badTimer.restTimer = {
      startedAt: 100,
      endsAt: 200,
      durationSec: 0,
      exerciseName: "Bench Press",
    };
    expect(loadActiveWorkout(storeOf(badTimer))).toBeNull();

    const validTimer = validPersisted();
    validTimer.restTimer = {
      startedAt: 100,
      endsAt: 200,
      durationSec: 1,
      exerciseName: "Bench Press",
    };
    expect(loadActiveWorkout(storeOf(validTimer))).toEqual(validTimer);
  });

  test("rest prefs round-trip, fallback to defaults, and swallow storage errors", () => {
    const storage = createMemoryStorage();
    expect(loadRestPrefs(storage)).toEqual(DEFAULT_REST_PREFS);

    const prefs = {
      defaultSeconds: 120,
      soundEnabled: false,
      wakeLockEnabled: false,
    };
    saveRestPrefs(prefs, storage);
    expect(JSON.parse(storage.getItem(REST_PREFS_STORAGE_KEY)!)).toEqual(prefs);
    expect(loadRestPrefs(storage)).toEqual(prefs);

    const corrupt = createMemoryStorage({
      [REST_PREFS_STORAGE_KEY]: "not json",
    });
    expect(loadRestPrefs(corrupt)).toEqual(DEFAULT_REST_PREFS);

    const invalid = createMemoryStorage({
      [REST_PREFS_STORAGE_KEY]: JSON.stringify({
        defaultSeconds: -5,
        soundEnabled: "yes",
      }),
    });
    expect(loadRestPrefs(invalid)).toEqual(DEFAULT_REST_PREFS);

    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };

    expect(loadActiveWorkout(throwingStorage)).toBeNull();
    expect(loadRestPrefs(throwingStorage)).toEqual(DEFAULT_REST_PREFS);
    expect(() => saveActiveWorkout(workoutFixture(), throwingStorage)).not.toThrow();
    expect(() => clearActiveWorkout(throwingStorage)).not.toThrow();
    expect(() => saveRestPrefs(prefs, throwingStorage)).not.toThrow();
  });
});

function workoutFixture(): ActiveWorkout {
  return makeWorkout();
}
