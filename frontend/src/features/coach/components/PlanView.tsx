import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { coachApi } from "@/lib/api/coach";
import { workoutsApi } from "@/lib/api/workouts";
import { queryKeys } from "@/lib/query-keys";
import { formatWeightNum, kgToLb } from "@/lib/weight-unit";
import { PLAN_DAY_TYPES, type PlanDayType, type PlanRow } from "../coach.types";
import { PLAN_KEY, buildUpperFlexRows, type UpperFlexRow } from "../upper-flex";
import { useActiveWorkout, type PendingWorkoutLaunch } from "@/features/live-workout/active-workout-context";
import { buildLatestExerciseMap } from "@/features/live-workout/liveWorkout.utils";

function WeightCell({ row }: { row: PlanRow }) {
  if (row.is_bodyweight) return <>BW</>;
  if (row.target_weight == null) return <>—</>;
  return (
    <span className="tabular-nums">
      <span>{formatWeightNum(row.target_weight, 2)} kg</span>
      {row.target_weight > 0 ? (
        <span className="text-[11px] text-[var(--muted-foreground)] ml-1">
          ({formatWeightNum(kgToLb(row.target_weight), 1)} lb)
        </span>
      ) : null}
    </span>
  );
}

function formatUpdated(rows: PlanRow[]): string | null {
  const stamps = rows.map((r) => r.updated_at).filter((d): d is string => !!d);
  if (!stamps.length) return null;
  const latest = stamps.reduce((a, b) => (a > b ? a : b));
  const d = new Date(latest);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function DayCard({
  day,
  rows,
  onStart,
}: {
  day: PlanDayType;
  rows: PlanRow[];
  onStart: () => void;
}) {
  const updated = formatUpdated(rows);
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden min-w-0">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-[var(--foreground)]">{day} Day</span>
          {updated && (
            <span className="text-[12px] text-[var(--muted-foreground)] truncate">อัปเดต {updated}</span>
          )}
        </div>
        {rows.length > 0 && (
          <button
            type="button"
            onClick={onStart}
            className="shrink-0 min-h-11 px-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Start
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-sm text-[var(--muted-foreground)]">ยังไม่มีแพลน — ขอให้โค้ชวางแผนให้ในแชท</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="text-[var(--muted-foreground)]">
                <th className="text-left font-semibold px-4 py-2">Exercise</th>
                <th className="text-left font-semibold px-2 py-2 whitespace-nowrap">Weight</th>
                <th className="text-left font-semibold px-2 py-2 whitespace-nowrap">Sets × Reps</th>
                <th className="text-left font-semibold px-2 py-2 pr-4 whitespace-nowrap">RPE</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-[var(--border)]">
                  <td className="px-4 py-2 text-[var(--foreground)]">{r.exercise_name}</td>
                  <td className="px-2 py-2 whitespace-nowrap"><WeightCell row={r} /></td>
                  <td className="px-2 py-2 whitespace-nowrap">{r.sets} × {r.rep_low}{r.rep_high !== r.rep_low ? `–${r.rep_high}` : ""}</td>
                  <td className="px-2 py-2 pr-4 whitespace-nowrap">{r.rpe_low}{r.rpe_high !== r.rpe_low ? `–${r.rpe_high}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function UpperFlexCard({
  rows,
  onStart,
}: {
  rows: UpperFlexRow[];
  onStart: () => void;
}) {
  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-[oklch(0.68_0.14_230)]/45 bg-[var(--card)] overflow-hidden min-w-0">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border)]">
        <div className="min-w-0">
          <span className="font-bold text-[var(--foreground)]">Upper Flex</span>
          <p className="text-xs text-[var(--muted-foreground)] mt-0.5">One-off template from Push/Pull source tracks</p>
        </div>
        <button
          type="button"
          onClick={onStart}
          className="shrink-0 min-h-11 px-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          Start
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px] border-collapse">
          <thead>
            <tr className="text-[var(--muted-foreground)]">
              <th className="text-left font-semibold px-4 py-2">Source</th>
              <th className="text-left font-semibold px-2 py-2">Exercise</th>
              <th className="text-left font-semibold px-2 py-2 whitespace-nowrap">Weight</th>
              <th className="text-left font-semibold px-2 py-2 whitespace-nowrap">Sets × Reps</th>
              <th className="text-left font-semibold px-2 py-2 pr-4 whitespace-nowrap">RPE</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ source, row }) => (
              <tr key={`${source}-${row.id}`} className="border-t border-[var(--border)]">
                <td className="px-4 py-2 whitespace-nowrap">
                  <span className="px-2 py-0.5 rounded-full bg-white/5 text-[11px] font-semibold text-[var(--muted-foreground)]">
                    {source}
                  </span>
                </td>
                <td className="px-2 py-2 text-[var(--foreground)]">{row.exercise_name}</td>
                <td className="px-2 py-2 whitespace-nowrap"><WeightCell row={row} /></td>
                <td className="px-2 py-2 whitespace-nowrap">{row.sets} × {row.rep_low}{row.rep_high !== row.rep_low ? `–${row.rep_high}` : ""}</td>
                <td className="px-2 py-2 pr-4 whitespace-nowrap">{row.rpe_low}{row.rpe_high !== row.rpe_low ? `–${row.rpe_high}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PlanView() {
  const navigate = useNavigate();
  const { requestStartWorkout } = useActiveWorkout();
  const { data, isLoading, isError } = useQuery({
    queryKey: PLAN_KEY,
    queryFn: async () => {
      const res = await coachApi.getPlan();
      if (res.success && res.data) return res.data;
      throw new Error(res.error || "Failed to load plan");
    },
  });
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

  const handleStart = (launch: PendingWorkoutLaunch) => {
    const started = requestStartWorkout(launch, latestMap);
    if (started) navigate("/workout/live");
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-2 grid grid-cols-[minmax(0,1fr)] gap-4 min-w-0">
      {isLoading && <p className="text-[var(--muted-foreground)] text-sm">Loading plan…</p>}
      {isError && <p className="text-[oklch(0.72_0.14_25)] text-sm">Couldn’t load the plan.</p>}

      {data && (
        <>
          {PLAN_DAY_TYPES.map((day) => {
            const rows = data[day] ?? [];
            return (
              <DayCard
                key={day}
                day={day}
                rows={rows}
                onStart={() =>
                  handleStart({ kind: "plan", dayType: day, rows })
                }
              />
            );
          })}
          <UpperFlexCard
            rows={buildUpperFlexRows(data)}
            onStart={() =>
              handleStart({
                kind: "plan",
                dayType: "Upper Flex",
                rows: buildUpperFlexRows(data).map((entry) => entry.row),
              })
            }
          />
        </>
      )}
    </div>
  );
}
