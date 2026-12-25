import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Play, Plus } from "lucide-react";
import BottomSheet from "@/components/BottomSheet";
import { coachApi } from "@/lib/api/coach";
import { workoutsApi } from "@/lib/api/workouts";
import { queryKeys } from "@/lib/query-keys";
import { PLAN_DAY_TYPES } from "@/features/coach/coach.types";
import { PLAN_KEY, buildUpperFlexRows } from "@/features/coach/upper-flex";
import { buildLatestExerciseMap } from "../liveWorkout.utils";
import { useActiveWorkout, type PendingWorkoutLaunch } from "../active-workout-context";

export interface StartWorkoutSheetProps {
  open: boolean;
  onClose: () => void;
}

function totalSetsForRows(rows: Array<{ sets: number }>): number {
  return rows.reduce(
    (sum, row) => sum + Math.max(1, Math.round(row.sets || 3)),
    0,
  );
}

export function StartWorkoutSheet({ open, onClose }: StartWorkoutSheetProps) {
  const navigate = useNavigate();
  const { requestStartWorkout } = useActiveWorkout();

  const { data: planData, isLoading: isPlanLoading } = useQuery({
    queryKey: PLAN_KEY,
    queryFn: async () => {
      const res = await coachApi.getPlan();
      if (res.success && res.data) return res.data;
      throw new Error(res.error || "Failed to load plan");
    },
    enabled: open,
    refetchOnMount: "always",
  });

  const { data: latestData } = useQuery({
    queryKey: queryKeys.workouts.latestByExercise(),
    queryFn: async () => {
      const res = await workoutsApi.getLatestByExercise();
      return res.success ? (res.data ?? null) : null;
    },
    enabled: open,
    refetchOnMount: "always",
  });

  const latestMap = buildLatestExerciseMap(latestData ?? []);
  const dayCards = PLAN_DAY_TYPES.map((day) => ({
    day,
    rows: planData?.[day] ?? [],
  })).filter((entry) => entry.rows.length > 0);
  const upperRows = planData ? buildUpperFlexRows(planData) : [];
  const hasPlans = dayCards.length > 0 || upperRows.length > 0;

  const handleStart = (launch: PendingWorkoutLaunch) => {
    const started = requestStartWorkout(launch, latestMap);
    onClose();
    if (started) {
      navigate("/workout/live");
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Start Workout"
      subtitle="Pick a saved Coach plan or start blank"
      maxWidthClass="max-w-[520px]"
      footer={() => (
        <button
          type="button"
          onClick={() => handleStart({ kind: "blank" })}
          className="w-full min-h-12 rounded-xl border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 text-sm font-semibold text-[var(--foreground)] flex items-center justify-center gap-2 transition-colors"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Start Empty Workout
        </button>
      )}
    >
      <div className="space-y-4">
        <section>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-2">
            FROM COACH PLAN
          </h3>

          {isPlanLoading ? (
            <div className="space-y-2" aria-label="Loading plans">
              <div className="h-[76px] rounded-xl border border-[var(--border)] bg-[var(--secondary)]/50 animate-pulse" />
              <div className="h-[76px] rounded-xl border border-[var(--border)] bg-[var(--secondary)]/50 animate-pulse" />
            </div>
          ) : !hasPlans ? (
            <p className="text-xs text-[var(--muted-foreground)] rounded-xl border border-[var(--border)] bg-[var(--background)]/50 px-3 py-3">
              No saved Coach plans yet — start empty below or ask Coach to build one.
            </p>
          ) : (
            <div className="space-y-2">
              {dayCards.map(({ day, rows }) => {
                const preview = rows
                  .slice(0, 3)
                  .map((row) => row.exercise_name)
                  .join(" · ");
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() =>
                      handleStart({ kind: "plan", dayType: day, rows })
                    }
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)]/50 hover:bg-[var(--secondary)]/60 p-3.5 text-left flex items-center justify-between gap-3 transition-colors"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-[var(--foreground)]">
                        {day} Day
                      </span>
                      <span className="block text-xs text-[var(--color-accent-400)] tabular-nums mt-0.5">
                        {rows.length} exercises · {totalSetsForRows(rows)} sets
                      </span>
                      <span className="block text-xs text-[var(--muted-foreground)] truncate mt-0.5">
                        {preview}
                      </span>
                    </span>
                    <span className="shrink-0 w-11 h-11 min-w-11 min-h-11 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)] grid place-items-center">
                      <Play className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </button>
                );
              })}

              {upperRows.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleStart({
                      kind: "plan",
                      dayType: "Upper Flex",
                      rows: upperRows.map((entry) => entry.row),
                    })
                  }
                  className="w-full rounded-xl border border-[oklch(0.68_0.14_230)]/45 bg-[oklch(0.68_0.14_230)]/10 hover:bg-[oklch(0.68_0.14_230)]/15 p-3.5 text-left flex items-center justify-between gap-3 transition-colors"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[var(--foreground)]">
                      Upper Flex
                    </span>
                    <span className="block text-xs text-[var(--muted-foreground)] tabular-nums mt-0.5">
                      {upperRows.length} exercises · Push + Pull
                    </span>
                  </span>
                  <span className="shrink-0 w-11 h-11 min-w-11 min-h-11 rounded-xl border border-[oklch(0.68_0.14_230)]/45 bg-[oklch(0.68_0.14_230)]/15 text-[oklch(0.78_0.12_230)] grid place-items-center">
                    <Play className="h-4 w-4" aria-hidden="true" />
                  </span>
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </BottomSheet>
  );
}
