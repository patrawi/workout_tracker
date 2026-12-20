import { useState, useCallback, useMemo } from "react";
import type { WorkoutData, SessionActivityData, SessionType } from "@/types";
import { SESSION_TYPES, SESSION_TYPE_LABELS } from "@/types";
import { useGyms } from "@/features/workouts/hooks/useGyms";
import { NO_RECOVERY, RECOVERY_ACTIVITIES, type RecoveryState } from "@/features/workouts/recovery";
import BottomSheet from "@/components/BottomSheet";
import WeightInput from "@/components/WeightInput";
import { SHEET_CANCEL_BTN_CLASS, WEIGHT_ROW_LABEL_CLASS } from "@/lib/sheet-styles";

/** Drop transient parse metadata so only canonical persisted fields reach onConfirm. */
function stripTransientWeightMeta(item: WorkoutData): WorkoutData {
    const clean = { ...item };
    delete clean.input_unit;
    delete clean.input_weight;
    return clean;
}

interface ReviewModalProps {
    items: WorkoutData[];
    rawText: string;
    workoutDate: string;
    onConfirm: (rawText: string, items: WorkoutData[], createdAt: string, activity: SessionActivityData) => Promise<void>;
    onCancel: () => void;
    isSubmitting: boolean;
}

/**
 * Human-in-the-loop review of the AI's parse (Row 3 `Interactive · AI Workout
 * Review Sheet`): a draggable bottom sheet on phones, centered glass modal on
 * desktop. Everything the parse produced is editable in place; the sticky CTA
 * confirms the whole batch.
 */
export default function ReviewModal({
    items: initialItems,
    rawText,
    workoutDate,
    onConfirm,
    onCancel,
    isSubmitting,
}: ReviewModalProps) {
    const [rows, setRows] = useState(() =>
        initialItems.map((data, uid) => ({ uid, data })),
    );
    const items = useMemo(() => rows.map((r) => r.data), [rows]);
    const [recovery, setRecovery] = useState<RecoveryState>(NO_RECOVERY);
    const [notes, setNotes] = useState("");
    const [sessionType, setSessionType] = useState<SessionType>("working");
    // Gym picker (PAT-56): default = most-recently-used gym (the list is
    // ordered last-used first); "" = no gym chosen yet.
    const { gyms, createGym, isCreating } = useGyms();
    const [gymId, setGymId] = useState<number | "">("");
    const [addingGym, setAddingGym] = useState(false);
    const [newGymName, setNewGymName] = useState("");
    const [gymError, setGymError] = useState<string | null>(null);

    // Derived, not synchronized: an untouched picker shows the most recent gym
    // without an effect-driven setState cascade (the query may land after mount).
    const effectiveGymId: number | "" = addingGym ? "" : gymId !== "" ? gymId : (gyms[0]?.id ?? "");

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
            setGymError(err instanceof Error ? err.message : "Failed to add the gym.");
        }
    }, [newGymName, isCreating, createGym]);

    const updateItem = useCallback(
        (index: number, field: keyof WorkoutData, value: string | number | boolean) => {
            setRows((prev) => {
                const copy = [...prev];
                const target = copy[index];
                if (!target) return prev;
                copy[index] = { ...target, data: { ...target.data, [field]: value } };
                return copy;
            });
        },
        []
    );

    const removeItem = useCallback((index: number) => {
        setRows((prev) => prev.filter((_, i) => i !== index));
    }, []);

    const handleConfirm = useCallback(() => {
        if (items.length === 0 || isSubmitting) return;
        // Convert local datetime-local value to UTC ISO string for storage
        const utcDate = new Date(workoutDate).toISOString().replace("T", " ").slice(0, 19);
        const cleanItems: WorkoutData[] = items.map(stripTransientWeightMeta);
        onConfirm(rawText, cleanItems, utcDate, {
            ...recovery,
            notes,
            session_type: sessionType,
            ...(effectiveGymId !== "" ? { gym_id: effectiveGymId } : {}),
        });
    }, [items, rawText, workoutDate, isSubmitting, onConfirm, recovery, notes, sessionType, effectiveGymId]);

    // Format the selected date for display — memoized
    const displayDate = useMemo(
        () =>
            new Intl.DateTimeFormat("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
            }).format(new Date(workoutDate)),
        [workoutDate],
    );

    return (
        <BottomSheet
            open={true}
            onClose={onCancel}
            title="Review AI Output"
            titleIcon="🤖"
            subtitle={`${items.length} ${items.length === 1 ? "set" : "sets"} parsed — edit anything before saving`}
            ariaLabel="Review parsed workouts"
            maxWidthClass="max-w-[640px]"
            footer={(dismiss) => (
                <div className="flex items-center justify-end gap-3">
                    <button
                        type="button"
                        onClick={dismiss}
                        className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={items.length === 0 || isSubmitting}
                        className="btn-primary min-h-12 text-sm flex items-center gap-2"
                    >
                        {isSubmitting ? (
                            <>
                                <span
                                    className="inline-block w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full"
                                    style={{ animation: "spin 0.6s linear infinite" }}
                                    aria-hidden="true"
                                />
                                Saving…
                            </>
                        ) : (
                            <>Confirm &amp; Save ({items.length})</>
                        )}
                    </button>
                </div>
            )}
        >
            <p className="text-xs text-[var(--muted-foreground)] mb-3">📅 {displayDate}</p>

            <div className="space-y-3">
                {rows.map(({ uid, data: item }, i) => (
                    <div
                        key={uid}
                        className="rounded-xl bg-surface-100/50 border border-surface-300/20 p-4 hover:border-surface-300/40 transition-colors"
                    >
                        {/* Row 1: Exercise name + remove */}
                        <div className="flex items-center gap-3 mb-3">
                            <span className="text-xs font-medium text-[var(--muted-foreground)] bg-[var(--color-surface-200)]/50 rounded-full px-2.5 py-0.5 whitespace-nowrap">
                                #{i + 1}
                            </span>
                            {item.input_unit === "lb" ? (
                                <span
                                    className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)] whitespace-nowrap"
                                    title="Converted from pounds to kilograms"
                                >
                                    lb → kg
                                </span>
                            ) : null}
                            <input
                                type="text"
                                value={item.exercise_name}
                                onChange={(e) =>
                                    updateItem(i, "exercise_name", e.target.value)
                                }
                                className="glass-input flex-1 min-w-0 px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] font-medium"
                                aria-label={`Exercise name for set ${i + 1}`}
                            />
                            <button
                                type="button"
                                onClick={() => removeItem(i)}
                                className="shrink-0 min-h-11 min-w-11 px-2.5 rounded-lg text-xs text-red-400/70 hover:text-red-400 transition-colors hover:bg-red-500/10"
                                aria-label={`Remove set ${i + 1}`}
                            >
                                Remove
                            </button>
                        </div>

                        {/* Row 2: Stats */}
                        <div className="grid grid-cols-2 sm:grid-cols-[1.5fr_1fr_1fr] gap-3 mb-3">
                            <div className="col-span-2 sm:col-span-1 min-w-0">
                                <WeightInput
                                    label={item.is_bodyweight ? "Weight (BW)" : item.is_assisted ? "Assistance" : "Weight"}
                                    valueKg={item.weight}
                                    onChangeKg={(kg) => updateItem(i, "weight", kg)}
                                    initialUnit={item.input_unit ?? "kg"}
                                    initialInputWeight={item.input_weight}
                                    disabled={item.is_bodyweight && item.weight === 0}
                                    placeholder={item.is_bodyweight ? "Body weight" : "0"}
                                />
                            </div>
                            <div className="min-w-0">
                                <label className={WEIGHT_ROW_LABEL_CLASS}>
                                    Reps
                                </label>
                                <input
                                    type="number"
                                    value={item.reps}
                                    onChange={(e) =>
                                        updateItem(i, "reps", Number(e.target.value))
                                    }
                                    className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                                    min="0"
                                    inputMode="numeric"
                                />
                            </div>
                            <div className="min-w-0">
                                <label className={WEIGHT_ROW_LABEL_CLASS}>
                                    RPE
                                </label>
                                <input
                                    type="number"
                                    value={item.rpe}
                                    onChange={(e) =>
                                        updateItem(i, "rpe", Number(e.target.value))
                                    }
                                    className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                                    min="0"
                                    inputMode="numeric"
                                    max="10"
                                />
                            </div>
                        </div>

                        {/* Bodyweight + pain toggles */}
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-3">
                            <label className="flex items-center gap-2 min-h-11 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={item.is_bodyweight}
                                    onChange={(e) =>
                                        updateItem(i, "is_bodyweight", e.target.checked)
                                    }
                                    className="w-4 h-4 rounded bg-surface-200 border-surface-300 accent-accent-400"
                                />
                                <span className="text-xs text-[var(--muted-foreground)]">
                                    🏋️ Bodyweight exercise {item.is_bodyweight ? "(uses your profile weight)" : ""}
                                </span>
                            </label>
                            <label className="flex items-center gap-2 min-h-11 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={item.pain}
                                    onChange={(e) =>
                                        updateItem(i, "pain", e.target.checked)
                                    }
                                    className="w-4 h-4 rounded bg-surface-200 border-surface-300 accent-red-400"
                                />
                                <span className="text-xs text-[var(--muted-foreground)]">
                                    ⚠️ Pain on this set
                                </span>
                            </label>
                        </div>

                        {/* Row 3: Variant + Notes */}
                        {(item.variant_details || item.notes_thai || item.notes_english) ? (
                            <div className="space-y-2 pt-2 border-t border-surface-300/15">
                                {item.variant_details ? (
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-[var(--muted-foreground)] whitespace-nowrap">Variant:</span>
                                        <input
                                            type="text"
                                            value={item.variant_details}
                                            onChange={(e) =>
                                                updateItem(i, "variant_details", e.target.value)
                                            }
                                            className="glass-input flex-1 min-w-0 px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                                        />
                                    </div>
                                ) : null}
                                {item.notes_thai ? (
                                    <p className="text-xs text-[var(--muted-foreground)] italic">
                                        🇹🇭 {item.notes_thai}
                                    </p>
                                ) : null}
                                {item.notes_english ? (
                                    <p className="text-xs text-[var(--muted-foreground)]">
                                        🇬🇧 {item.notes_english}
                                    </p>
                                ) : null}
                            </div>
                        ) : null}

                        {/* Tags */}
                        {item.tags.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                {item.tags.map((tag) => (
                                    <span key={tag} className="tag-pill text-[0.65rem]">
                                        {tag}
                                    </span>
                                ))}
                            </div>
                        ) : null}
                    </div>
                ))}

                {items.length === 0 ? (
                    <div className="text-center py-8 text-[var(--muted-foreground)]">
                        All sets removed. Close this sheet to go back.
                    </div>
                ) : null}
            </div>

            {/* Session context (progressive overload — spec §3.3 / §3.4) */}
            <div className="pt-4 mt-4 border-t border-[var(--border)]">
                <h3 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wider mb-3">
                    Session Context
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="text-xs text-[var(--muted-foreground)] block mb-1" htmlFor="session-type">
                            Session type
                        </label>
                        <select
                            id="session-type"
                            value={sessionType}
                            onChange={(e) => setSessionType(e.target.value as SessionType)}
                            className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                        >
                            {SESSION_TYPES.map((t) => (
                                <option key={t} value={t}>
                                    {SESSION_TYPE_LABELS[t]}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="text-xs text-[var(--muted-foreground)] block mb-1" htmlFor="gym-picker">
                            Gym
                        </label>
                        {addingGym ? (
                            <div className="flex gap-2">
                                <input
                                    id="gym-new"
                                    type="text"
                                    value={newGymName}
                                    onChange={(e) => setNewGymName(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            handleCreateGym();
                                        }
                                    }}
                                    autoFocus
                                    className="glass-input flex-1 min-w-0 px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                                    placeholder="ชื่อยิมใหม่"
                                    aria-label="New gym name"
                                />
                                <button
                                    type="button"
                                    onClick={handleCreateGym}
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
                                    id="gym-picker"
                                    value={effectiveGymId}
                                    onChange={(e) => setGymId(e.target.value === "" ? "" : Number(e.target.value))}
                                    className="glass-input w-full min-w-0 px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                                >
                                    {gyms.length === 0 && <option value="">No gyms yet</option>}
                                    {gyms.map((g) => (
                                        <option key={g.id} value={g.id}>
                                            {g.name}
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
                        {gymError ? (
                            <p role="alert" className="text-xs text-red-400 mt-1">
                                {gymError}
                            </p>
                        ) : null}
                    </div>
                </div>
            </div>

            {/* Activity checkboxes */}
            <div className="pt-4 mt-4 border-t border-[var(--border)]">
                <h3 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wider mb-3">
                    Additional Activities
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {RECOVERY_ACTIVITIES.map((activity) => (
                        <label key={activity.key} className="flex items-center gap-2 min-h-11 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={recovery[activity.key]}
                                onChange={(e) =>
                                    setRecovery((prev) => ({ ...prev, [activity.key]: e.target.checked }))
                                }
                                className="w-4 h-4 rounded border-surface-400 bg-[var(--color-surface-200)] text-[var(--chart-1)] focus:ring-[var(--chart-1)]"
                            />
                            {activity.label}
                        </label>
                    ))}
                </div>
                <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional notes (e.g. massage, sauna)..."
                    className="glass-input w-full px-3 min-h-12 text-base sm:text-sm text-[var(--foreground)] mt-3"
                />
            </div>
        </BottomSheet>
    );
}
