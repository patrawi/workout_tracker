import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search, X } from "lucide-react";
import BottomSheet from "@/components/BottomSheet";
import { coachApi } from "@/lib/api/coach";
import { workoutsApi, type ExerciseLatestSummary } from "@/lib/api/workouts";
import { queryKeys } from "@/lib/query-keys";
import { formatWeightNum } from "@/lib/weight-unit";
import {
  PLAN_DAY_TYPES,
  type CoachPlanGrouped,
  type PlanDayType,
  type PlanExercise,
  type PlanRow,
} from "@/features/coach/coach.types";
import { PLAN_KEY } from "@/features/coach/upper-flex";
import { MUSCLE_GROUPS } from "../types";

export interface AddExerciseSheetProps {
  open: boolean;
  onClose: () => void;
  onAdd: (
    name: string,
    latest?: ExerciseLatestSummary,
    opts?: { muscleGroup?: string; planRow?: PlanExercise },
  ) => void;
}

interface AddExerciseContentProps {
  latestSummaries: ExerciseLatestSummary[];
  planData: CoachPlanGrouped | null;
  onClose: () => void;
  onAdd: AddExerciseSheetProps["onAdd"];
}

interface PlanOption {
  dayType: PlanDayType;
  row: PlanRow;
}

function createKey(name: string): string {
  return name.trim().toLowerCase();
}

function AddExerciseContent({
  latestSummaries,
  planData,
  onClose,
  onAdd,
}: AddExerciseContentProps) {
  const [query, setQuery] = useState("");
  const [selectedMuscleGroup, setSelectedMuscleGroup] = useState<string>("Other");

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const matchesQuery = (name: string, muscleGroup?: string) => {
    if (!normalizedQuery) return true;
    if (name.toLowerCase().includes(normalizedQuery)) return true;
    return muscleGroup
      ? muscleGroup.toLowerCase().includes(normalizedQuery)
      : false;
  };

  const allLatestKeys = new Set(
    latestSummaries.map((item) => createKey(item.exercise_name)),
  );
  const allPlanKeys = new Set<string>();
  const uniquePlanOptions: PlanOption[] = [];
  if (planData) {
    for (const dayType of PLAN_DAY_TYPES) {
      for (const row of planData[dayType] ?? []) {
        const key = createKey(row.exercise_name);
        if (!key) continue;
        allPlanKeys.add(key);
        if (allLatestKeys.has(key)) continue;
        if (uniquePlanOptions.some((option) => createKey(option.row.exercise_name) === key)) {
          continue;
        }
        uniquePlanOptions.push({ dayType, row });
      }
    }
  }

  const recentItems = latestSummaries.filter((item) =>
    matchesQuery(item.exercise_name, item.muscle_group),
  );

  const seenRecentKeys = new Set<string>();
  const dedupedRecentItems = recentItems.filter((item) => {
    const key = createKey(item.exercise_name);
    if (seenRecentKeys.has(key)) return false;
    seenRecentKeys.add(key);
    return true;
  });

  const planItems = uniquePlanOptions.filter((option) =>
    matchesQuery(option.row.exercise_name),
  );

  const hasExactMatch =
    trimmedQuery.length > 0 &&
    (allLatestKeys.has(normalizedQuery) || allPlanKeys.has(normalizedQuery));
  const showCreateNew = trimmedQuery.length > 0 && !hasExactMatch;

  const handleAddLatest = (item: ExerciseLatestSummary) => {
    onAdd(item.exercise_name, item);
    onClose();
  };

  const handleAddPlan = (option: PlanOption) => {
    onAdd(option.row.exercise_name, undefined, { planRow: option.row });
    onClose();
  };

  const handleCreateNew = () => {
    if (!trimmedQuery) return;
    onAdd(trimmedQuery, undefined, { muscleGroup: selectedMuscleGroup });
    onClose();
  };

  const sectionTitle =
    "text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-2";

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--muted-foreground)] pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search exercises..."
          aria-label="Search exercises"
          className="glass-input w-full min-h-11 pl-9 pr-12 text-sm text-[var(--foreground)]"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 grid place-items-center rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {dedupedRecentItems.length > 0 && (
        <section>
          <h3 className={sectionTitle}>RECENTLY LOGGED</h3>
          <ul className="space-y-1.5">
            {dedupedRecentItems.map((item) => {
              const lastSet = item.sets[item.sets.length - 1];
              const loadLabel = item.is_bodyweight
                ? "BW"
                : lastSet
                  ? `${formatWeightNum(lastSet.weight, 2)} kg`
                  : "—";
              const lastSummary = lastSet
                ? `Last: ${loadLabel} × ${lastSet.reps} · ${item.sets.length} ${item.sets.length === 1 ? "set" : "sets"}`
                : "No sets logged yet";
              return (
                <li
                  key={`${item.exercise_name}-${item.last_performed_at ?? ""}`}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)]/40 p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold text-[var(--foreground)] break-words">
                        {item.exercise_name}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--card)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted-foreground)]">
                        {item.muscle_group || "Other"}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)] tabular-nums mt-0.5">
                      {lastSummary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddLatest(item)}
                    aria-label={`Add ${item.exercise_name}`}
                    className="shrink-0 w-11 h-11 min-w-11 min-h-11 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)] grid place-items-center"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {planItems.length > 0 && (
        <section>
          <h3 className={sectionTitle}>FROM COACH PLAN</h3>
          <ul className="space-y-1.5">
            {planItems.map(({ dayType, row }) => {
              const sets = Math.max(1, Math.round(row.sets || 3));
              return (
                <li
                  key={`${dayType}-${row.position}-${row.exercise_name}`}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)]/40 p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[var(--foreground)] break-words">
                      {row.exercise_name}
                    </span>
                    <p className="text-xs text-[var(--muted-foreground)] tabular-nums mt-0.5">
                      {dayType} Plan · Target {sets}×{row.rep_low}–{row.rep_high}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddPlan({ dayType, row })}
                    aria-label={`Add ${row.exercise_name}`}
                    className="shrink-0 w-11 h-11 min-w-11 min-h-11 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)] grid place-items-center"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {showCreateNew && (
        <section>
          <h3 className={sectionTitle}>Create new</h3>
          <div className="rounded-xl bg-[var(--background)]/70 border border-[var(--border)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[var(--foreground)] break-words min-w-0">
                Create new: &quot;{trimmedQuery}&quot;
              </p>
              <button
                type="button"
                onClick={handleCreateNew}
                className="shrink-0 min-h-11 px-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-xs font-semibold text-[var(--color-accent-400)] inline-flex items-center gap-1"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add New
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {MUSCLE_GROUPS.map((group) => {
                const active = selectedMuscleGroup === group;
                return (
                  <button
                    key={group}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedMuscleGroup(group)}
                    className={`min-h-11 px-3 rounded-full border text-xs font-semibold ${
                      active
                        ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                        : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
                    }`}
                  >
                    {group}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {!trimmedQuery &&
        dedupedRecentItems.length === 0 &&
        planItems.length === 0 && (
          <p className="text-xs text-[var(--muted-foreground)]">
            No logged exercises yet — type a name above to create a new one.
          </p>
        )}
    </div>
  );
}

export function AddExerciseSheet({
  open,
  onClose,
  onAdd,
}: AddExerciseSheetProps) {
  const { data: latestData } = useQuery({
    queryKey: queryKeys.workouts.latestByExercise(),
    queryFn: async () => {
      const res = await workoutsApi.getLatestByExercise();
      return res.success ? (res.data ?? null) : null;
    },
    enabled: open,
    refetchOnMount: "always",
  });

  const { data: planData } = useQuery({
    queryKey: PLAN_KEY,
    queryFn: async () => {
      const res = await coachApi.getPlan();
      if (res.success && res.data) return res.data;
      throw new Error(res.error || "Failed to load plan");
    },
    enabled: open,
    refetchOnMount: "always",
  });

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Add Exercise"
      subtitle="Search history, Coach plan, or type new"
      maxWidthClass="max-w-[520px]"
    >
      <AddExerciseContent
        latestSummaries={latestData ?? []}
        planData={planData ?? null}
        onClose={onClose}
        onAdd={onAdd}
      />
    </BottomSheet>
  );
}
