import { useState, type ChangeEvent } from "react";
import { Check, ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import type { ExerciseLatestSummary } from "@/lib/api/workouts";
import {
  formatWeightNum,
  isDecimalDraft,
  kgToLb,
  lbToKg,
  parseDecimalInput,
  type WeightUnit,
} from "@/lib/weight-unit";
import {
  REST_PRESET_SECONDS,
  type LiveExercise,
  type LiveSet,
} from "../types";

export interface LiveExerciseCardProps {
  exercise: LiveExercise;
  exerciseIndex: number;
  totalExercises: number;
  latestSummary?: ExerciseLatestSummary;
  defaultRestSeconds: number;
  onUnitChange: (unit: WeightUnit) => void;
  onRestChange: (restSeconds: number | null) => void;
  onMove: (direction: "up" | "down") => void;
  onRemove: () => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onUpdateSet: (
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
  onToggleComplete: (setId: string) => void;
  onCopyPrev: (
    setId: string,
    weightKg: number,
    reps: number,
    rpe?: number,
  ) => void;
}

function buildTargetLine(exercise: LiveExercise): string | null {
  const firstSet = exercise.sets[0];
  if (!firstSet) return null;

  const targetWeight =
    firstSet.targetWeightKg !== undefined && firstSet.targetWeightKg !== null
      ? firstSet.targetWeightKg
      : null;
  const repLow = firstSet.targetRepLow;
  const repHigh = firstSet.targetRepHigh;
  const rpeLow = firstSet.targetRpeLow;
  const rpeHigh = firstSet.targetRpeHigh;

  const hasWeight = targetWeight !== null && targetWeight > 0;
  const hasReps = repLow !== undefined && repLow > 0;
  const hasRpe = rpeLow !== undefined && rpeLow > 0;
  if (!hasWeight && !hasReps && !hasRpe) return null;

  const parts: string[] = [];
  if (hasWeight && targetWeight !== null) {
    if (exercise.unit === "lb") {
      const lb = formatWeightNum(kgToLb(targetWeight), 1);
      const kg = formatWeightNum(targetWeight, 2);
      parts.push(`${lb} lb = ${kg} kg saved`);
    } else {
      parts.push(`${formatWeightNum(targetWeight, 2)} kg`);
    }
  }
  if (hasReps && repLow !== undefined) {
    const repRange =
      repHigh !== undefined && repHigh > repLow
        ? `${repLow}–${repHigh}`
        : `${repLow}`;
    parts.push(`${exercise.sets.length}×${repRange}`);
  }
  if (hasRpe && rpeLow !== undefined) {
    const rpeRange =
      rpeHigh !== undefined && rpeHigh > rpeLow
        ? `${rpeLow}–${rpeHigh}`
        : `${rpeLow}`;
    parts.push(`@ RPE ${rpeRange}`);
  }
  return `Target: ${parts.join(" · ")}`;
}

interface SetRowProps {
  exercise: LiveExercise;
  set: LiveSet;
  setIdx: number;
  latestSummary?: ExerciseLatestSummary;
  onRemoveSet: (setId: string) => void;
  onUpdateSet: LiveExerciseCardProps["onUpdateSet"];
  onToggleComplete: (setId: string) => void;
  onCopyPrev: LiveExerciseCardProps["onCopyPrev"];
}

function SetRow({
  exercise,
  set,
  setIdx,
  latestSummary,
  onRemoveSet,
  onUpdateSet,
  onToggleComplete,
  onCopyPrev,
}: SetRowProps) {
  const [expanded, setExpanded] = useState(false);
  const [weightDraft, setWeightDraft] = useState<string | null>(null);
  const [repsDraft, setRepsDraft] = useState<string | null>(null);
  const [rpeDraft, setRpeDraft] = useState<string | null>(null);

  const weightDisplay =
    set.weightKg === null
      ? ""
      : exercise.unit === "lb"
        ? formatWeightNum(kgToLb(set.weightKg), 1)
        : formatWeightNum(set.weightKg, 2);
  const weightValue = weightDraft ?? weightDisplay;

  const repsDisplay = set.reps === null ? "" : String(set.reps);
  const repsValue = repsDraft ?? repsDisplay;

  const rpeDisplay = set.rpe === null ? "" : String(set.rpe);
  const rpeValue = rpeDraft ?? rpeDisplay;

  const prevSet = latestSummary?.sets[setIdx];
  let prevLabel = "—";
  if (prevSet) {
    if (latestSummary?.is_bodyweight && prevSet.weight === 0) {
      prevLabel = `BW×${prevSet.reps}`;
    } else if (exercise.unit === "lb") {
      prevLabel = `${formatWeightNum(kgToLb(prevSet.weight), 1)}×${prevSet.reps}`;
    } else {
      prevLabel = `${formatWeightNum(prevSet.weight, 2)}×${prevSet.reps}`;
    }
  }

  const handleWeightChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    if (!isDecimalDraft(value)) return;
    setWeightDraft(value);
    const parsed = parseDecimalInput(value);
    if (parsed === null) {
      onUpdateSet(set.id, { weightKg: null });
    } else {
      onUpdateSet(set.id, {
        weightKg: exercise.unit === "lb" ? lbToKg(parsed) : parsed,
      });
    }
  };

  const handleRepsChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    if (!/^\d*$/.test(value)) return;
    setRepsDraft(value);
    if (value === "") {
      onUpdateSet(set.id, { reps: null });
      return;
    }
    const parsed = Number(value);
    onUpdateSet(set.id, {
      reps: Number.isFinite(parsed) ? parsed : null,
    });
  };

  const handleRpeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    if (!/^\d*$/.test(value)) return;
    if (value === "") {
      setRpeDraft("");
      onUpdateSet(set.id, { rpe: null });
      return;
    }
    const parsed = Number(value);
    const clamped = Number.isFinite(parsed)
      ? Math.min(10, Math.max(0, parsed))
      : 0;
    setRpeDraft(String(clamped));
    onUpdateSet(set.id, { rpe: clamped });
  };

  const rowClassName = set.completed
    ? "rounded-xl px-1.5 py-1.5 border border-[var(--accent-border)] bg-[var(--accent-surface)]/45"
    : "rounded-xl px-1.5 py-1.5 border border-transparent";

  return (
    <div>
      <div
        className={`grid grid-cols-[36px_52px_minmax(0,1fr)_50px_42px_44px] sm:grid-cols-[44px_72px_minmax(0,1fr)_68px_56px_44px] gap-1.5 sm:gap-2 items-center ${rowClassName}`}
      >
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label={`Set ${setIdx + 1} details`}
          className={`min-h-11 rounded-lg border text-xs font-bold tabular-nums flex flex-col items-center justify-center gap-0.5 ${
            set.pain
              ? "border-[oklch(0.55_0.2_25_/_0.55)] bg-[oklch(0.55_0.2_25_/_0.14)] text-[oklch(0.75_0.15_25)]"
              : "border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]"
          }`}
        >
          <span>{setIdx + 1}</span>
          {set.note.trim() !== "" && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]"
              aria-hidden="true"
            />
          )}
        </button>

        {prevSet ? (
          <button
            type="button"
            onClick={() =>
              onCopyPrev(set.id, prevSet.weight, prevSet.reps, prevSet.rpe)
            }
            className="min-h-11 rounded-lg text-[11px] sm:text-xs tabular-nums text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
            aria-label={`Copy previous set ${setIdx + 1}: ${prevLabel}`}
          >
            {prevLabel}
          </button>
        ) : (
          <span className="text-center text-[11px] sm:text-xs tabular-nums text-[var(--muted-foreground)]">
            —
          </span>
        )}

        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={`Set ${setIdx + 1} weight in ${exercise.unit === "lb" ? "pounds" : "kilograms"}`}
          value={weightValue}
          placeholder={set.isBodyweight ? "BW" : "0"}
          onFocus={() => {
            if (weightDraft === null) setWeightDraft(weightDisplay);
          }}
          onChange={handleWeightChange}
          onBlur={() => setWeightDraft(null)}
          className="glass-input w-full min-h-11 px-1 text-center text-sm font-semibold tabular-nums text-[var(--foreground)]"
        />

        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={`Set ${setIdx + 1} reps`}
          value={repsValue}
          placeholder="0"
          onFocus={() => {
            if (repsDraft === null) setRepsDraft(repsDisplay);
          }}
          onChange={handleRepsChange}
          onBlur={() => setRepsDraft(null)}
          className="glass-input w-full min-h-11 px-1 text-center text-sm font-semibold tabular-nums text-[var(--foreground)]"
        />

        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={`Set ${setIdx + 1} RPE`}
          value={rpeValue}
          placeholder="—"
          onFocus={() => {
            if (rpeDraft === null) setRpeDraft(rpeDisplay);
          }}
          onChange={handleRpeChange}
          onBlur={() => setRpeDraft(null)}
          className="glass-input w-full min-h-11 px-1 text-center text-sm font-semibold tabular-nums text-[var(--foreground)]"
        />

        <button
          type="button"
          aria-pressed={set.completed}
          aria-label={
            set.completed
              ? `Mark set ${setIdx + 1} incomplete`
              : `Mark set ${setIdx + 1} complete`
          }
          onClick={() => onToggleComplete(set.id)}
          className={`w-11 h-11 min-w-11 min-h-11 rounded-xl border grid place-items-center transition-colors ${
            set.completed
              ? "bg-[var(--primary)] border-[var(--primary)] text-[var(--primary-foreground)]"
              : "bg-[var(--secondary)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          }`}
        >
          {set.completed && (
            <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="rounded-xl bg-[var(--background)]/70 border border-[var(--border)] p-2.5 mt-1.5 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={set.pain}
              onClick={() => onUpdateSet(set.id, { pain: !set.pain })}
              className={`min-h-11 px-3 rounded-full border text-xs font-semibold ${
                set.pain
                  ? "border-[oklch(0.55_0.2_25_/_0.55)] bg-[oklch(0.55_0.2_25_/_0.14)] text-[oklch(0.75_0.15_25)]"
                  : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
              }`}
            >
              Pain
            </button>
            <button
              type="button"
              aria-pressed={set.isBodyweight}
              onClick={() =>
                onUpdateSet(set.id, { isBodyweight: !set.isBodyweight })
              }
              className={`min-h-11 px-3 rounded-full border text-xs font-medium ${
                set.isBodyweight
                  ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                  : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
              }`}
            >
              Bodyweight
            </button>
            <button
              type="button"
              aria-pressed={set.isAssisted}
              onClick={() =>
                onUpdateSet(set.id, { isAssisted: !set.isAssisted })
              }
              className={`min-h-11 px-3 rounded-full border text-xs font-medium ${
                set.isAssisted
                  ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                  : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
              }`}
            >
              Assisted
            </button>
            <button
              type="button"
              onClick={() => onRemoveSet(set.id)}
              aria-label={`Delete set ${setIdx + 1}`}
              className="ml-auto w-11 h-11 min-w-11 min-h-11 rounded-xl bg-[oklch(0.55_0.2_25_/_0.14)] text-[oklch(0.75_0.15_25)] grid place-items-center"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <input
            type="text"
            value={set.note}
            onChange={(event) =>
              onUpdateSet(set.id, { note: event.target.value })
            }
            placeholder="Note (Thai or English)..."
            aria-label={`Set ${setIdx + 1} note`}
            className="glass-input w-full min-h-11 px-3 text-sm text-[var(--foreground)]"
          />
        </div>
      )}
    </div>
  );
}

const SET_GRID_CLASS =
  "grid grid-cols-[36px_52px_minmax(0,1fr)_50px_42px_44px] sm:grid-cols-[44px_72px_minmax(0,1fr)_68px_56px_44px] gap-1.5 sm:gap-2 items-center";

export function LiveExerciseCard({
  exercise,
  exerciseIndex,
  totalExercises,
  latestSummary,
  defaultRestSeconds,
  onUnitChange,
  onRestChange,
  onMove,
  onRemove,
  onAddSet,
  onRemoveSet,
  onUpdateSet,
  onToggleComplete,
  onCopyPrev,
}: LiveExerciseCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const targetLine = buildTargetLine(exercise);
  const unitLabel = exercise.unit === "lb" ? "LB" : "KG";

  return (
    <section className="glass-card p-3.5 sm:p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-[var(--foreground)] break-words">
            {exercise.exerciseName}
          </h3>
          {targetLine && (
            <p className="text-xs text-[var(--muted-foreground)] tabular-nums mt-0.5">
              {targetLine}
            </p>
          )}
          {exercise.notes.trim() !== "" && (
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5 break-words">
              {exercise.notes}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Weight unit"
            className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--secondary)] p-0.5"
          >
            {(["kg", "lb"] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                aria-pressed={exercise.unit === unit}
                onClick={() => {
                  if (exercise.unit !== unit) onUnitChange(unit);
                }}
                className={`min-h-11 min-w-11 px-2 rounded-lg border text-xs font-semibold ${
                  exercise.unit === unit
                    ? "bg-[var(--accent-surface)] border-[var(--accent-border)] text-[var(--color-accent-400)]"
                    : "border-transparent text-[var(--muted-foreground)]"
                }`}
              >
                {unit}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-label="Exercise options"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="w-11 h-11 min-w-11 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] grid place-items-center text-lg leading-none"
          >
            ⋯
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="rounded-xl bg-[var(--background)]/70 border border-[var(--border)] p-3 space-y-2.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)] mb-1.5">
              Rest Timer
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={exercise.restSeconds === null}
                onClick={() => onRestChange(null)}
                className={`min-h-11 px-2.5 rounded-xl border text-xs font-semibold tabular-nums ${
                  exercise.restSeconds === null
                    ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                    : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
                }`}
              >
                Default ({defaultRestSeconds === 0 ? "Off" : `${defaultRestSeconds}s`})
              </button>
              {REST_PRESET_SECONDS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  aria-pressed={exercise.restSeconds === sec}
                  onClick={() => onRestChange(sec)}
                  className={`min-h-11 px-2.5 rounded-xl border text-xs font-semibold tabular-nums ${
                    exercise.restSeconds === sec
                      ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                      : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
                  }`}
                >
                  {sec === 0 ? "Off" : `${sec}s`}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={exerciseIndex === 0}
              onClick={() => onMove("up")}
              className="min-h-11 px-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-xs font-semibold text-[var(--foreground)] inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
              Move Up
            </button>
            <button
              type="button"
              disabled={exerciseIndex === totalExercises - 1}
              onClick={() => onMove("down")}
              className="min-h-11 px-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-xs font-semibold text-[var(--foreground)] inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
              Move Down
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="ml-auto min-h-11 px-3 rounded-xl border border-[oklch(0.55_0.2_25_/_0.45)] bg-[oklch(0.55_0.2_25_/_0.14)] text-[oklch(0.75_0.15_25)] text-xs font-semibold inline-flex items-center gap-1"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remove
            </button>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div
          className={`${SET_GRID_CLASS} text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)] text-center px-1.5`}
        >
          <span>SET</span>
          <span>PREV</span>
          <span>{unitLabel}</span>
          <span>REPS</span>
          <span>RPE</span>
          <span>✓</span>
        </div>

        {exercise.sets.map((set, setIdx) => (
          <SetRow
            key={set.id}
            exercise={exercise}
            set={set}
            setIdx={setIdx}
            latestSummary={latestSummary}
            onRemoveSet={onRemoveSet}
            onUpdateSet={onUpdateSet}
            onToggleComplete={onToggleComplete}
            onCopyPrev={onCopyPrev}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={onAddSet}
        className="w-full min-h-11 rounded-xl bg-[var(--secondary)]/70 hover:bg-[var(--secondary)] border border-[var(--border)]/60 text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center gap-1.5"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add Set
      </button>
    </section>
  );
}
