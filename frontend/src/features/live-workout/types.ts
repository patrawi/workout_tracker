import type { WeightUnit } from "@/lib/weight-unit";
import type { PlanDayType } from "@/features/coach/coach.types";

export type LiveWorkoutSource =
  | { kind: "blank" }
  | { kind: "plan"; dayType: PlanDayType | "Upper Flex" }
  | { kind: "prescription"; title: string };

export interface LiveSet {
  id: string;
  weightKg: number | null;
  reps: number | null;
  rpe: number | null;
  completed: boolean;
  completedAt: number | null;
  isBodyweight: boolean;
  isAssisted: boolean;
  pain: boolean;
  note: string;
  targetWeightKg?: number | null;
  targetRepLow?: number;
  targetRepHigh?: number;
  targetRpeLow?: number;
  targetRpeHigh?: number;
}

export interface LiveExercise {
  id: string;
  exerciseName: string;
  muscleGroup: string;
  unit: WeightUnit;
  restSeconds: number | null;
  notes: string;
  sets: LiveSet[];
}

export interface RestTimerState {
  startedAt: number;
  endsAt: number;
  durationSec: number;
  exerciseName: string;
}

export interface ActiveWorkout {
  id: string;
  title: string;
  source: LiveWorkoutSource;
  startedAt: number;
  exercises: LiveExercise[];
  restTimer: RestTimerState | null;
}

export interface RestTimerPrefs {
  defaultSeconds: number;
  soundEnabled: boolean;
  wakeLockEnabled: boolean;
}

export const REST_PRESET_SECONDS = [0, 15, 60, 90, 120, 180] as const;

export const MUSCLE_GROUPS = [
  "Chest",
  "Back",
  "Shoulders",
  "Legs",
  "Arms",
  "Core",
  "Other",
] as const;
