import type {
  PlanDayType,
  PlanExercise,
  SessionPrescription,
} from "@/features/coach/coach.types";
import type { ExerciseLatestSummary } from "@/lib/api/workouts";
import type { SessionActivityData, WorkoutData } from "@/types";
import type {
  ActiveWorkout,
  LiveExercise,
  LiveSet,
  RestTimerPrefs,
  RestTimerState,
} from "./types";

export const ACTIVE_WORKOUT_STORAGE_KEY = "frictionless:active-workout:v1";
export const REST_PREFS_STORAGE_KEY = "frictionless:rest-timer-prefs:v1";

export const DEFAULT_REST_PREFS: RestTimerPrefs = {
  defaultSeconds: 90,
  soundEnabled: true,
  wakeLockEnabled: true,
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

let idSequence = 0;

function makeId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  idSequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${idSequence}`;
}

function defaultStorage(): StorageLike | undefined {
  try {
    return typeof window !== "undefined" ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

function resolveStorage(storage?: StorageLike): StorageLike | undefined {
  return storage ?? defaultStorage();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

// ─── Latest history lookup ──────────────────────────────────────────────────

export function buildLatestExerciseMap(
  summaries: ExerciseLatestSummary[],
): Map<string, ExerciseLatestSummary> {
  const map = new Map<string, ExerciseLatestSummary>();
  for (const summary of summaries) {
    map.set(summary.exercise_name, summary);
  }
  return map;
}

export function lookupLatestExercise(
  map: Map<string, ExerciseLatestSummary> | undefined,
  name: string,
): ExerciseLatestSummary | undefined {
  if (!map) return undefined;
  const exact = map.get(name);
  if (exact) return exact;

  const target = name.trim().toLowerCase();
  if (!target) return undefined;
  for (const [key, summary] of map) {
    if (
      key.trim().toLowerCase() === target ||
      summary.exercise_name.trim().toLowerCase() === target
    ) {
      return summary;
    }
  }
  return undefined;
}

// ─── Workout / exercise factories ──────────────────────────────────────────

function buildSetsFromPlanRow(
  row: PlanExercise,
  latest: ExerciseLatestSummary | undefined,
): LiveSet[] {
  const count = Math.max(1, Math.round(row.sets || 3));
  const sets: LiveSet[] = [];
  for (let idx = 0; idx < count; idx += 1) {
    const latestSet = latest?.sets[idx];
    const weightKg = row.is_bodyweight
      ? 0
      : (row.target_weight ??
        latest?.sets[idx]?.weight ??
        latest?.sets[0]?.weight ??
        null);
    const reps =
      row.rep_low > 0 ? row.rep_low : (latestSet?.reps ?? null);
    const rpe = row.rpe_low > 0 ? row.rpe_low : null;
    sets.push({
      id: makeId("set"),
      weightKg,
      reps,
      rpe,
      completed: false,
      completedAt: null,
      isBodyweight: row.is_bodyweight,
      isAssisted: row.is_bodyweight ? false : (latest?.is_assisted ?? false),
      pain: false,
      note: "",
      targetWeightKg: row.target_weight,
      targetRepLow: row.rep_low,
      targetRepHigh: row.rep_high,
      targetRpeLow: row.rpe_low,
      targetRpeHigh: row.rpe_high,
    });
  }
  return sets;
}

function buildExerciseFromPlanRow(
  name: string,
  row: PlanExercise,
  latest: ExerciseLatestSummary | undefined,
  muscleGroupOverride?: string,
): LiveExercise {
  return {
    id: makeId("exercise"),
    exerciseName: name,
    muscleGroup:
      muscleGroupOverride?.trim() || latest?.muscle_group || "Other",
    unit: "kg",
    restSeconds: null,
    notes: row.notes ?? "",
    sets: buildSetsFromPlanRow(row, latest),
  };
}

export function createWorkoutFromPlan(
  dayType: PlanDayType | "Upper Flex",
  rows: PlanExercise[],
  latestMap?: Map<string, ExerciseLatestSummary>,
  now: number = Date.now(),
): ActiveWorkout {
  const title = dayType === "Upper Flex" ? "Upper Flex" : `${dayType} Day`;
  const exercises = rows.map((row) =>
    buildExerciseFromPlanRow(
      row.exercise_name.trim(),
      row,
      lookupLatestExercise(latestMap, row.exercise_name),
    ),
  );
  return {
    id: makeId("workout"),
    title,
    source: { kind: "plan", dayType },
    startedAt: now,
    exercises,
    restTimer: null,
  };
}

export function createWorkoutFromPrescription(
  prescription: SessionPrescription,
  latestMap?: Map<string, ExerciseLatestSummary>,
  now: number = Date.now(),
): ActiveWorkout {
  const title = prescription.title || "Coach Session";
  const exercises = (prescription.exercises ?? []).map((row) =>
    buildExerciseFromPlanRow(
      row.exercise_name.trim(),
      row,
      lookupLatestExercise(latestMap, row.exercise_name),
    ),
  );
  return {
    id: makeId("workout"),
    title,
    source: { kind: "prescription", title },
    startedAt: now,
    exercises,
    restTimer: null,
  };
}

export function createBlankWorkout(
  title?: string,
  now: number = Date.now(),
): ActiveWorkout {
  return {
    id: makeId("workout"),
    title: title?.trim() || "Workout",
    source: { kind: "blank" },
    startedAt: now,
    exercises: [],
    restTimer: null,
  };
}

function createBlankSet(isBodyweight: boolean, isAssisted: boolean): LiveSet {
  return {
    id: makeId("set"),
    weightKg: null,
    reps: null,
    rpe: null,
    completed: false,
    completedAt: null,
    isBodyweight,
    isAssisted,
    pain: false,
    note: "",
  };
}

export function createExerciseEntry(
  name: string,
  latest?: ExerciseLatestSummary,
  opts?: { muscleGroup?: string; planRow?: PlanExercise },
): LiveExercise {
  const exerciseName = name.trim();
  const muscleGroup =
    opts?.muscleGroup?.trim() || latest?.muscle_group || "Other";

  if (opts?.planRow) {
    return buildExerciseFromPlanRow(
      exerciseName,
      opts.planRow,
      latest,
      opts.muscleGroup,
    );
  }

  if (latest && latest.sets.length > 0) {
    return {
      id: makeId("exercise"),
      exerciseName,
      muscleGroup,
      unit: "kg",
      restSeconds: null,
      notes: "",
      sets: latest.sets.map((s) => ({
        id: makeId("set"),
        weightKg: s.weight,
        reps: s.reps,
        rpe: s.rpe > 0 ? s.rpe : null,
        completed: false,
        completedAt: null,
        isBodyweight: latest.is_bodyweight,
        isAssisted: latest.is_bodyweight ? false : latest.is_assisted,
        pain: false,
        note: "",
      })),
    };
  }

  return {
    id: makeId("exercise"),
    exerciseName,
    muscleGroup,
    unit: "kg",
    restSeconds: null,
    notes: "",
    sets: [0, 1, 2].map(() => createBlankSet(false, false)),
  };
}

export function createNextSetFromPrevious(prev?: LiveSet): LiveSet {
  const base: LiveSet = prev
    ? {
        id: makeId("set"),
        weightKg: prev.weightKg,
        reps: prev.reps,
        rpe: prev.rpe,
        completed: false,
        completedAt: null,
        isBodyweight: prev.isBodyweight,
        isAssisted: prev.isAssisted,
        pain: false,
        note: "",
        ...(prev.targetWeightKg !== undefined
          ? { targetWeightKg: prev.targetWeightKg }
          : {}),
        ...(prev.targetRepLow !== undefined
          ? { targetRepLow: prev.targetRepLow }
          : {}),
        ...(prev.targetRepHigh !== undefined
          ? { targetRepHigh: prev.targetRepHigh }
          : {}),
        ...(prev.targetRpeLow !== undefined
          ? { targetRpeLow: prev.targetRpeLow }
          : {}),
        ...(prev.targetRpeHigh !== undefined
          ? { targetRpeHigh: prev.targetRpeHigh }
          : {}),
      }
    : createBlankSet(false, false);
  return base;
}

// ─── Set completion + rest timer ───────────────────────────────────────────

function findPriorNumber(
  sets: LiveSet[],
  beforeIndex: number,
  pick: (set: LiveSet) => number | null,
): number | null {
  for (let i = beforeIndex - 1; i >= 0; i -= 1) {
    const value = pick(sets[i]!);
    if (value !== null && value !== undefined && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

export function toggleSetCompletion(
  workout: ActiveWorkout,
  exerciseId: string,
  setId: string,
  defaultRestSeconds: number,
  now: number = Date.now(),
): ActiveWorkout {
  let restTimer = workout.restTimer;
  let changed = false;

  const exercises = workout.exercises.map((exercise) => {
    if (exercise.id !== exerciseId) return exercise;
    const setIndex = exercise.sets.findIndex((s) => s.id === setId);
    if (setIndex === -1) return exercise;

    const target = exercise.sets[setIndex]!;
    changed = true;
    let nextSet: LiveSet;

    if (!target.completed) {
      const priorWeight = findPriorNumber(
        exercise.sets,
        setIndex,
        (s) => s.weightKg,
      );
      const priorReps = findPriorNumber(
        exercise.sets,
        setIndex,
        (s) => s.reps,
      );

      const weightKg =
        target.weightKg ??
        (target.isBodyweight
          ? 0
          : (target.targetWeightKg ?? priorWeight ?? 0));
      const reps =
        target.reps ??
        ((target.targetRepLow && target.targetRepLow > 0
          ? target.targetRepLow
          : null) ??
          priorReps ??
          0);

      nextSet = {
        ...target,
        weightKg,
        reps,
        completed: true,
        completedAt: now,
      };

      const effectiveRest =
        exercise.restSeconds !== null
          ? exercise.restSeconds
          : defaultRestSeconds;
      if (effectiveRest > 0) {
        restTimer = {
          startedAt: now,
          endsAt: now + effectiveRest * 1000,
          durationSec: effectiveRest,
          exerciseName: exercise.exerciseName,
        };
      }
    } else {
      nextSet = {
        ...target,
        completed: false,
        completedAt: null,
      };
    }

    const sets = exercise.sets.map((s, idx) =>
      idx === setIndex ? nextSet : s,
    );
    return { ...exercise, sets };
  });

  if (!changed) return workout;
  return { ...workout, exercises, restTimer };
}

export function adjustRestTimerState(
  restTimer: RestTimerState | null,
  deltaSec: number,
  now: number = Date.now(),
): RestTimerState | null {
  if (!restTimer) return null;
  const remainingMs = restTimer.endsAt - now + deltaSec * 1000;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return null;
  return {
    ...restTimer,
    endsAt: now + remainingMs,
    durationSec: Math.max(
      restTimer.durationSec,
      Math.ceil(remainingMs / 1000),
    ),
  };
}

export function computeRemainingSeconds(
  restTimer: RestTimerState | null,
  now: number = Date.now(),
): number {
  if (!restTimer) return 0;
  const remainingMs = restTimer.endsAt - now;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 1000);
}

export function computeRestProgress(
  restTimer: RestTimerState | null,
  now: number = Date.now(),
): number {
  if (!restTimer) return 0;
  const totalMs = restTimer.durationSec * 1000;
  if (!Number.isFinite(totalMs) || totalMs <= 0) return 0;
  const remainingMs = restTimer.endsAt - now;
  const progress = remainingMs / totalMs;
  if (!Number.isFinite(progress)) return 0;
  return Math.min(1, Math.max(0, progress));
}

export function formatClock(totalSeconds: number): string {
  const safeSeconds = Math.max(
    0,
    Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0),
  );
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  if (hours >= 1) {
    return `${hours}:${two(minutes)}:${two(seconds)}`;
  }
  return `${minutes}:${two(seconds)}`;
}

// ─── Summary + confirm payload ─────────────────────────────────────────────

export interface WorkoutSummary {
  completedSets: number;
  totalSets: number;
  uncheckedSets: number;
  activeExercises: number;
  totalVolumeKg: number;
}

export function summarizeWorkout(workout: ActiveWorkout): WorkoutSummary {
  let completedSets = 0;
  let totalSets = 0;
  let activeExercises = 0;
  let volume = 0;

  for (const exercise of workout.exercises) {
    let hasCompleted = false;
    for (const set of exercise.sets) {
      totalSets += 1;
      if (!set.completed) continue;
      completedSets += 1;
      hasCompleted = true;
      const weight = set.weightKg ?? 0;
      const reps = set.reps ?? 0;
      if (
        !set.isBodyweight &&
        Number.isFinite(weight) &&
        Number.isFinite(reps) &&
        weight > 0 &&
        reps > 0
      ) {
        volume += weight * reps;
      }
    }
    if (hasCompleted) activeExercises += 1;
  }

  return {
    completedSets,
    totalSets,
    uncheckedSets: totalSets - completedSets,
    activeExercises,
    totalVolumeKg: Math.round(volume * 10) / 10,
  };
}

export interface LiveWorkoutConfirmPayload {
  raw_text: string;
  items: WorkoutData[];
  created_at: string;
  activity: SessionActivityData;
}

function roundTo(value: number, decimals: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  const factor = 10 ** decimals;
  return Math.round(safe * factor) / factor;
}

const THAI_CHAR_PATTERN = /[\u0E00-\u0E7F]/;

export function buildConfirmPayload(
  workout: ActiveWorkout,
  activity: SessionActivityData,
  now: number = Date.now(),
): LiveWorkoutConfirmPayload {
  const items: WorkoutData[] = [];
  const lines: string[] = [`[live workout: ${workout.title}]`];

  for (const exercise of workout.exercises) {
    const completedSets = exercise.sets.filter((s) => s.completed);
    if (completedSets.length === 0) continue;
    lines.push(`${exercise.exerciseName}:`);

    for (const set of completedSets) {
      const rawWeight = set.weightKg ?? 0;
      const weight = roundTo(
        Math.max(0, Number.isFinite(rawWeight) ? rawWeight : 0),
        2,
      );
      const rawReps = set.reps ?? 0;
      const reps = Math.max(
        0,
        Math.round(Number.isFinite(rawReps) ? rawReps : 0),
      );
      const rawRpe = set.rpe ?? 0;
      const rpe = Math.min(
        10,
        Math.max(0, Math.round(Number.isFinite(rawRpe) ? rawRpe : 0)),
      );
      const note = set.note ?? "";
      const isThai = THAI_CHAR_PATTERN.test(note);

      items.push({
        exercise_name: exercise.exerciseName,
        weight,
        reps,
        rpe,
        is_bodyweight: set.isBodyweight,
        is_assisted: set.isAssisted,
        pain: set.pain,
        variant_details: "",
        notes_thai: isThai ? note : "",
        notes_english: isThai ? "" : note,
        tags: [],
        muscle_group: exercise.muscleGroup || "Other",
      });

      const setParts = [`${weight} kg x ${reps}`];
      if (rpe > 0) setParts.push(`@RPE ${rpe}`);
      if (set.isBodyweight) setParts.push("[bodyweight]");
      if (set.pain) setParts.push("[pain]");
      if (note) setParts.push(note);
      lines.push(`- ${setParts.join(" ")}`);
    }
  }

  return {
    raw_text: lines.join("\n"),
    items,
    created_at: new Date(now).toISOString().replace("T", " ").slice(0, 19),
    activity,
  };
}

// ─── Storage ────────────────────────────────────────────────────────────────

const PLAN_DAY_TYPES_WITH_UPPER_FLEX = new Set([
  "Push",
  "Pull",
  "Legs",
  "Upper Flex",
]);

function isNullableFiniteNumber(value: unknown): boolean {
  return value === null || isFiniteNumber(value);
}

function isValidSource(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === "blank") return true;
  if (value.kind === "plan") {
    return (
      typeof value.dayType === "string" &&
      PLAN_DAY_TYPES_WITH_UPPER_FLEX.has(value.dayType)
    );
  }
  if (value.kind === "prescription") {
    return typeof value.title === "string";
  }
  return false;
}

function isValidOptionalTarget(value: unknown): boolean {
  return value === undefined || value === null || isFiniteNumber(value);
}

function isValidSetShape(value: unknown): value is LiveSet {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    isNullableFiniteNumber(value.weightKg) &&
    isNullableFiniteNumber(value.reps) &&
    isNullableFiniteNumber(value.rpe) &&
    typeof value.completed === "boolean" &&
    isNullableFiniteNumber(value.completedAt) &&
    typeof value.isBodyweight === "boolean" &&
    typeof value.isAssisted === "boolean" &&
    typeof value.pain === "boolean" &&
    typeof value.note === "string" &&
    isValidOptionalTarget(value.targetWeightKg) &&
    isValidOptionalTarget(value.targetRepLow) &&
    isValidOptionalTarget(value.targetRepHigh) &&
    isValidOptionalTarget(value.targetRpeLow) &&
    isValidOptionalTarget(value.targetRpeHigh)
  );
}

function isValidExerciseShape(value: unknown): value is LiveExercise {
  if (!isRecord(value)) return false;
  const restSeconds = value.restSeconds;
  const restSecondsValid =
    restSeconds === null ||
    (isFiniteNumber(restSeconds) && restSeconds >= 0);
  return (
    typeof value.id === "string" &&
    typeof value.exerciseName === "string" &&
    typeof value.muscleGroup === "string" &&
    (value.unit === "kg" || value.unit === "lb") &&
    restSecondsValid &&
    typeof value.notes === "string" &&
    Array.isArray(value.sets) &&
    value.sets.every(isValidSetShape)
  );
}

function parseActiveWorkout(raw: string | null): ActiveWorkout | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (typeof parsed.id !== "string" || parsed.id.length === 0) return null;
    if (typeof parsed.title !== "string") return null;
    if (!isValidSource(parsed.source)) return null;
    if (!isFiniteNumber(parsed.startedAt)) return null;
    if (!Array.isArray(parsed.exercises)) return null;
    if (!parsed.exercises.every(isValidExerciseShape)) return null;

    const restTimer = parsed.restTimer;
    if (restTimer !== undefined && restTimer !== null) {
      if (!isRecord(restTimer)) return null;
      if (
        !isFiniteNumber(restTimer.startedAt) ||
        !isFiniteNumber(restTimer.endsAt) ||
        !isFiniteNumber(restTimer.durationSec) ||
        restTimer.durationSec <= 0 ||
        typeof restTimer.exerciseName !== "string"
      ) {
        return null;
      }
    }

    return {
      ...(parsed as unknown as ActiveWorkout),
      restTimer: (restTimer as RestTimerState | null | undefined) ?? null,
    };
  } catch {
    return null;
  }
}

export function loadActiveWorkout(storage?: StorageLike): ActiveWorkout | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    return parseActiveWorkout(target.getItem(ACTIVE_WORKOUT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveActiveWorkout(
  workout: ActiveWorkout,
  storage?: StorageLike,
): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(ACTIVE_WORKOUT_STORAGE_KEY, JSON.stringify(workout));
  } catch {
    // Quota / security errors are non-fatal — the live session stays in memory.
  }
}

export function clearActiveWorkout(storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(ACTIVE_WORKOUT_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function loadRestPrefs(storage?: StorageLike): RestTimerPrefs {
  const target = resolveStorage(storage);
  if (!target) return { ...DEFAULT_REST_PREFS };
  try {
    const raw = target.getItem(REST_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_REST_PREFS };
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return { ...DEFAULT_REST_PREFS };
    if (
      !isFiniteNumber(parsed.defaultSeconds) ||
      parsed.defaultSeconds < 0 ||
      typeof parsed.soundEnabled !== "boolean" ||
      typeof parsed.wakeLockEnabled !== "boolean"
    ) {
      return { ...DEFAULT_REST_PREFS };
    }
    return {
      defaultSeconds: parsed.defaultSeconds,
      soundEnabled: parsed.soundEnabled,
      wakeLockEnabled: parsed.wakeLockEnabled,
    };
  } catch {
    return { ...DEFAULT_REST_PREFS };
  }
}

export function saveRestPrefs(
  prefs: RestTimerPrefs,
  storage?: StorageLike,
): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(REST_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage failures.
  }
}
