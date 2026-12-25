import { createContext, useContext } from "react";
import type {
  PlanDayType,
  PlanExercise,
  SessionPrescription,
} from "@/features/coach/coach.types";
import type { ExerciseLatestSummary } from "@/lib/api/workouts";
import type { WeightUnit } from "@/lib/weight-unit";
import type { ActiveWorkout, LiveSet, RestTimerPrefs } from "./types";

export type PendingWorkoutLaunch =
  | { kind: "blank"; title?: string }
  | { kind: "plan"; dayType: PlanDayType | "Upper Flex"; rows: PlanExercise[] }
  | { kind: "prescription"; prescription: SessionPrescription };

export interface ActiveWorkoutContextValue {
  workout: ActiveWorkout | null;
  prefs: RestTimerPrefs;
  pendingLaunch: PendingWorkoutLaunch | null;
  restDoneMessage: string | null;
  dismissRestDone: () => void;
  requestStartWorkout: (
    launch: PendingWorkoutLaunch,
    latestMap?: Map<string, ExerciseLatestSummary>,
  ) => boolean;
  confirmReplaceWorkout: () => void;
  cancelReplaceWorkout: () => void;
  discardWorkout: () => void;
  clearAfterSave: () => void;
  updateTitle: (title: string) => void;
  addExercise: (
    name: string,
    latest?: ExerciseLatestSummary,
    opts?: { muscleGroup?: string; planRow?: PlanExercise },
  ) => void;
  removeExercise: (exerciseId: string) => void;
  moveExercise: (exerciseId: string, direction: "up" | "down") => void;
  setExerciseUnit: (exerciseId: string, unit: WeightUnit) => void;
  setExerciseRest: (
    exerciseId: string,
    restSeconds: number | null,
  ) => void;
  addSet: (exerciseId: string) => void;
  removeSet: (exerciseId: string, setId: string) => void;
  updateSet: (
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
  ) => void;
  toggleSetComplete: (exerciseId: string, setId: string) => void;
  copyPrevToSet: (
    exerciseId: string,
    setId: string,
    weightKg: number,
    reps: number,
    rpe?: number,
  ) => void;
  startRestTimer: (seconds: number, exerciseName?: string) => void;
  adjustRestTimer: (deltaSec: number) => void;
  skipRestTimer: () => void;
  updatePrefs: (patch: Partial<RestTimerPrefs>) => void;
}

export const ActiveWorkoutContext =
  createContext<ActiveWorkoutContextValue | null>(null);

export function useActiveWorkout(): ActiveWorkoutContextValue {
  const value = useContext(ActiveWorkoutContext);
  if (!value) {
    throw new Error(
      "useActiveWorkout must be used within an ActiveWorkoutProvider",
    );
  }
  return value;
}
