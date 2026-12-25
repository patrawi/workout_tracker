import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import BottomSheet from "@/components/BottomSheet";
import { useGyms } from "@/features/workouts/hooks/useGyms";
import {
  NO_RECOVERY,
  RECOVERY_ACTIVITIES,
  type RecoveryState,
} from "@/features/workouts/recovery";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import { workoutsApi } from "@/lib/api/workouts";
import { queryKeys } from "@/lib/query-keys";
import {
  SESSION_TYPES,
  SESSION_TYPE_LABELS,
  type SessionActivityData,
  type SessionType,
} from "@/types";
import type { ActiveWorkout } from "../types";
import {
  buildConfirmPayload,
  formatClock,
  summarizeWorkout,
} from "../liveWorkout.utils";
import { useActiveWorkout } from "../active-workout-context";

export interface FinishWorkoutSheetProps {
  open: boolean;
  workout: ActiveWorkout;
  onClose: () => void;
  onSaved: (sessionId: number | null) => void;
}

interface FinishWorkoutSheetContentProps {
  workout: ActiveWorkout;
  onClose: () => void;
  onSaved: (sessionId: number | null) => void;
}

function FinishWorkoutSheetContent({
  workout,
  onClose,
  onSaved,
}: FinishWorkoutSheetContentProps) {
  const queryClient = useQueryClient();
  const { clearAfterSave } = useActiveWorkout();
  const { gyms, createGym, isCreating } = useGyms();

  const [openedAt] = useState(() => Date.now());
  const [recovery, setRecovery] = useState<RecoveryState>(NO_RECOVERY);
  const [sessionType, setSessionType] = useState<SessionType>("working");
  const [notes, setNotes] = useState("");
  const [gymId, setGymId] = useState<number | "">("");
  const [addingGym, setAddingGym] = useState(false);
  const [newGymName, setNewGymName] = useState("");
  const [gymError, setGymError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const summary = summarizeWorkout(workout);
  const elapsedSeconds = Math.max(
    0,
    Math.floor((openedAt - workout.startedAt) / 1000),
  );
  const effectiveGymId: number | "" = addingGym
    ? ""
    : gymId !== ""
      ? gymId
      : (gyms[0]?.id ?? "");

  const handleCreateGym = useCallback(async () => {
    const name = newGymName.trim();
    if (!name || isCreating) return;
    try {
      const row = await createGym.mutateAsync(name);
      setGymId(row.id);
      setAddingGym(false);
      setNewGymName("");
      setGymError(null);
    } catch (err) {
      setGymError(
        err instanceof Error ? err.message : "Failed to add the gym.",
      );
    }
  }, [newGymName, isCreating, createGym]);

  const handleSave = useCallback(async () => {
    if (summary.completedSets === 0 || isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const activity: SessionActivityData = {
        ...recovery,
        notes,
        session_type: sessionType,
        ...(effectiveGymId !== "" ? { gym_id: effectiveGymId } : {}),
      };
      const payload = buildConfirmPayload(workout, activity, Date.now());
      const res = await workoutsApi.create(
        payload.raw_text,
        payload.items,
        payload.created_at,
        payload.activity,
      );
      if (!res.success) {
        setSaveError(res.error || "Failed to save workout.");
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workouts.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.heatmap.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.history.all }),
      ]);
      clearAfterSave();
      onSaved(res.data?.[0]?.session_id ?? null);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Failed to save workout. Your workout is still saved on this device — try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }, [
    summary.completedSets,
    isSaving,
    recovery,
    notes,
    sessionType,
    effectiveGymId,
    workout,
    queryClient,
    clearAfterSave,
    onSaved,
  ]);

  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Finish Workout"
      subtitle={`${workout.title} · ${formatClock(elapsedSeconds)} elapsed`}
      maxWidthClass="max-w-[560px]"
      footer={(dismiss) => (
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={dismiss}
            className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
          >
            Keep Training
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={summary.completedSets === 0 || isSaving}
            className="btn-primary min-h-12 text-sm flex items-center gap-2"
          >
            {isSaving ? (
              <>
                <span
                  className="inline-block w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full"
                  style={{ animation: "spin 0.6s linear infinite" }}
                  aria-hidden="true"
                />
                Saving…
              </>
            ) : (
              <>Save Workout ({summary.completedSets})</>
            )}
          </button>
        </div>
      )}
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-[var(--background)]/70 border border-[var(--border)] p-3 grid grid-cols-3 gap-3">
          <div className="min-w-0">
            <div className="text-base font-bold tabular-nums text-[var(--foreground)]">
              {summary.completedSets}
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              Completed sets
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold tabular-nums text-[var(--foreground)]">
              {summary.activeExercises}
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              Exercises
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold tabular-nums text-[var(--foreground)]">
              {summary.totalVolumeKg.toLocaleString()} kg
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              Volume
            </div>
          </div>
        </div>

        {summary.uncheckedSets > 0 && summary.completedSets > 0 && (
          <div className="rounded-xl border border-[oklch(0.65_0.22_55_/_0.35)] bg-[var(--amber-surface)] px-3 py-2.5 text-xs text-[oklch(0.86_0.11_75)] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {summary.uncheckedSets} unchecked{" "}
              {summary.uncheckedSets === 1 ? "set" : "sets"} will be skipped on save
            </span>
          </div>
        )}

        {summary.completedSets === 0 && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)]/70 px-3 py-2.5 text-xs text-[var(--muted-foreground)]">
            Tick at least one completed set to save, or discard this workout from the menu.
          </div>
        )}

        {saveError && (
          <div
            role="alert"
            className="rounded-xl border border-[oklch(0.55_0.2_25_/_0.6)] bg-[oklch(0.55_0.2_25_/_0.14)] px-3 py-2.5 text-xs text-[oklch(0.82_0.12_25)]"
          >
            {saveError}
          </div>
        )}

        <div className="pt-3 border-t border-[var(--border)]">
          <h3 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wider mb-3">
            Session Context
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="finish-gym-picker"
                className="text-xs text-[var(--muted-foreground)] block mb-1"
              >
                Gym
              </label>
              {addingGym ? (
                <div className="flex gap-2">
                  <input
                    id="finish-gym-new"
                    type="text"
                    value={newGymName}
                    onChange={(event) => setNewGymName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void handleCreateGym();
                      }
                    }}
                    autoFocus
                    className="glass-input flex-1 min-w-0 px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                    placeholder="New gym name"
                    aria-label="New gym name"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateGym()}
                    disabled={!newGymName.trim() || isCreating}
                    className="min-h-11 min-w-11 px-3 rounded-xl text-xs font-semibold text-[var(--color-accent-400)] border border-[var(--color-accent-400)]/40 bg-[var(--color-accent-400)]/10 disabled:opacity-50"
                  >
                    {isCreating ? "…" : "Add"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingGym(false);
                      setNewGymName("");
                      setGymError(null);
                    }}
                    className="grid place-items-center w-11 h-11 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    aria-label="Cancel adding a new gym"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    id="finish-gym-picker"
                    value={effectiveGymId}
                    onChange={(event) =>
                      setGymId(
                        event.target.value === ""
                          ? ""
                          : Number(event.target.value),
                      )
                    }
                    className="glass-input w-full min-w-0 px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                  >
                    {gyms.length === 0 && <option value="">No gyms yet</option>}
                    {gyms.map((gym) => (
                      <option key={gym.id} value={gym.id}>
                        {gym.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setAddingGym(true)}
                    className="min-h-11 px-2 rounded-lg text-xs font-medium text-[var(--color-accent-400)] whitespace-nowrap hover:underline underline-offset-2"
                  >
                    + New
                  </button>
                </div>
              )}
              {gymError && (
                <p role="alert" className="text-xs text-[oklch(0.82_0.12_25)] mt-1">
                  {gymError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="finish-session-type"
                className="text-xs text-[var(--muted-foreground)] block mb-1"
              >
                Session type
              </label>
              <select
                id="finish-session-type"
                value={sessionType}
                onChange={(event) =>
                  setSessionType(event.target.value as SessionType)
                }
                className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
              >
                {SESSION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {SESSION_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--border)]">
          <h3 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wider mb-2">
            Daily Activity
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {RECOVERY_ACTIVITIES.map((activity) => {
              const active = recovery[activity.key];
              return (
                <button
                  key={activity.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setRecovery((prev) => ({
                      ...prev,
                      [activity.key]: !prev[activity.key],
                    }))
                  }
                  className={`min-h-11 px-3 rounded-full border text-xs font-semibold transition-colors ${
                    active
                      ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)]"
                      : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)]"
                  }`}
                >
                  {activity.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--border)]">
          <label
            htmlFor="finish-session-notes"
            className="text-xs text-[var(--muted-foreground)] block mb-1"
          >
            Session Notes
          </label>
          <textarea
            id="finish-session-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Optional session notes..."
            className="glass-input w-full px-3 py-2 text-base sm:text-sm text-[var(--foreground)]"
          />
        </div>
      </div>
    </BottomSheet>
  );
}

export function FinishWorkoutSheet({
  open,
  workout,
  onClose,
  onSaved,
}: FinishWorkoutSheetProps) {
  if (!open) return null;
  return (
    <FinishWorkoutSheetContent
      workout={workout}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
