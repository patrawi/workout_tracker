import { useNavigate } from "react-router-dom";
import BottomSheet from "@/components/BottomSheet";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import { summarizeWorkout } from "../liveWorkout.utils";
import {
  useActiveWorkout,
  type PendingWorkoutLaunch,
} from "../active-workout-context";

function pendingLaunchLabel(launch: PendingWorkoutLaunch): string {
  switch (launch.kind) {
    case "blank":
      return launch.title?.trim() || "Blank Workout";
    case "plan":
      return launch.dayType === "Upper Flex"
        ? "Upper Flex"
        : `${launch.dayType} Day`;
    case "prescription":
      return launch.prescription.title || "Coach Session";
  }
}

export function ReplaceWorkoutSheet() {
  const navigate = useNavigate();
  const {
    workout,
    pendingLaunch,
    confirmReplaceWorkout,
    cancelReplaceWorkout,
  } = useActiveWorkout();

  const open = pendingLaunch !== null && workout !== null;
  const summary = workout ? summarizeWorkout(workout) : null;
  const pendingLabel = pendingLaunch ? pendingLaunchLabel(pendingLaunch) : "";

  return (
    <BottomSheet
      open={open}
      onClose={cancelReplaceWorkout}
      title="Workout in Progress"
      subtitle="Choose whether to keep your current session"
      maxWidthClass="max-w-[460px]"
      footer={
        open
          ? () => (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    cancelReplaceWorkout();
                    navigate("/workout/live");
                  }}
                  className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                >
                  Resume Current
                </button>
                <button
                  type="button"
                  onClick={() => {
                    confirmReplaceWorkout();
                    navigate("/workout/live");
                  }}
                  className="min-h-12 px-4 rounded-xl border border-[oklch(0.55_0.2_25_/_0.5)] bg-[oklch(0.55_0.2_25_/_0.18)] text-[oklch(0.82_0.12_25)] font-semibold text-sm"
                >
                  Discard &amp; Start New
                </button>
              </div>
            )
          : undefined
      }
    >
      {workout && summary ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-[var(--background)]/70 border border-[var(--border)] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
              Current Workout
            </p>
            <p className="text-sm font-semibold text-[var(--foreground)] break-words">
              {workout.title}
            </p>
            <p className="text-xs text-[var(--muted-foreground)] tabular-nums mt-0.5">
              {summary.completedSets}/{summary.totalSets} sets done
            </p>
          </div>

          <div className="rounded-xl bg-[var(--background)]/70 border border-[var(--border)] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-1">
              Starting New Workout
            </p>
            <p className="text-sm font-semibold text-[var(--foreground)] break-words">
              {pendingLabel}
            </p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              Starting this will discard your current in-progress workout.
            </p>
          </div>
        </div>
      ) : null}
    </BottomSheet>
  );
}
