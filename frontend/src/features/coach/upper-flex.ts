import type { CoachPlanGrouped, PlanRow, UpperSourceDayType } from "./coach.types";

export const PLAN_KEY = ["coach", "plan"] as const;

export interface UpperFlexRow {
  source: UpperSourceDayType;
  row: PlanRow;
}

const UPPER_DEFAULTS = {
  pushCompounds: ["Machine Incline Press / Converging", "Shoulder Press Machine"],
  pullCompounds: ["Pull Up / Assisted Pull Up", "One Arm Dumbbell Row"],
  pushIsolation: ["Dumbbell Lateral Raise", "Tricep Extension Machine", "Elbow Pectoral Fly"],
  pullIsolation: ["Machine Reverse Fly", "Dumbbell Bicep Curl", "Dumbbell Hammer Curl"],
} as const;

function pickRows(rows: PlanRow[], preferredNames: readonly string[], count: number): PlanRow[] {
  const byName = new Map(rows.map((row) => [row.exercise_name, row]));
  const picked: PlanRow[] = [];
  for (const name of preferredNames) {
    const row = byName.get(name);
    if (row && !picked.includes(row)) picked.push(row);
    if (picked.length === count) return picked;
  }

  const pickedIds = new Set(picked.map((row) => row.id));
  const fallback = rows
    .filter((row) => !pickedIds.has(row.id))
    .sort((a, b) => a.position - b.position)
    .slice(0, count - picked.length);
  return [...picked, ...fallback];
}

export function buildUpperFlexRows(data: CoachPlanGrouped): UpperFlexRow[] {
  const pushCompounds = pickRows(
    (data.Push ?? []).filter((row) => row.exercise_role === "compound"),
    UPPER_DEFAULTS.pushCompounds,
    2,
  ).map((row) => ({ source: "Push" as const, row }));

  const pullCompounds = pickRows(
    (data.Pull ?? []).filter((row) => row.exercise_role === "compound"),
    UPPER_DEFAULTS.pullCompounds,
    2,
  ).map((row) => ({ source: "Pull" as const, row }));

  const pushIsolation = pickRows(
    (data.Push ?? []).filter((row) => row.exercise_role === "isolation"),
    UPPER_DEFAULTS.pushIsolation,
    1,
  ).map((row) => ({ source: "Push" as const, row }));

  const pullIsolation = pickRows(
    (data.Pull ?? []).filter((row) => row.exercise_role === "isolation"),
    UPPER_DEFAULTS.pullIsolation,
    1,
  ).map((row) => ({ source: "Pull" as const, row }));

  return [...pushCompounds, ...pullCompounds, ...pushIsolation, ...pullIsolation];
}
