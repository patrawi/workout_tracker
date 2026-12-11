import { useState, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { workoutsApi } from "@/lib/api";
import { formatEditModalDate } from "@/lib/date-utils";
import BottomSheet from "@/components/BottomSheet";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import type { WorkoutRow } from "../types";

interface EditModalProps {
    workout: WorkoutRow;
    onSave: (updated: WorkoutRow) => void;
    onCancel: () => void;
}

/**
 * Workout Set editor: a bottom-to-top sheet on phones, centered glass modal on
 * sm+. Every field is editable in place; the sticky footer saves.
 */
export default function EditModal({ workout, onSave, onCancel }: EditModalProps) {
    const [exerciseName, setExerciseName] = useState(workout.exercise_name);
    const [weight, setWeight] = useState(workout.weight);
    const [reps, setReps] = useState(workout.reps);
    const [rpe, setRpe] = useState(workout.rpe);
    const [isBodyweight, setIsBodyweight] = useState(workout.is_bodyweight);
    const [isAssisted, setIsAssisted] = useState(workout.is_assisted);
    const [pain, setPain] = useState(workout.pain);
    const [variantDetails, setVariantDetails] = useState(workout.variant_details ?? "");
    const [notesThai, setNotesThai] = useState(workout.notes_thai ?? "");
    const [notesEnglish, setNotesEnglish] = useState(workout.notes_english ?? "");

    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const updateMutation = useMutation({
        mutationFn: async () => {
            const res = await workoutsApi.update(workout.id, {
                exercise_name: exerciseName,
                weight,
                reps,
                rpe,
                is_bodyweight: isBodyweight,
                is_assisted: isAssisted,
                pain,
                variant_details: variantDetails,
                notes_thai: notesThai,
                notes_english: notesEnglish,
            });
            if (res.success && res.data) return res.data;
            throw new Error(res.error ?? "Failed to update workout.");
        },
        onSuccess: (data) => {
            onSave(data);
        },
    });

    const handleSave = useCallback(async () => {
        if (isSaving) return;
        setIsSaving(true);
        setError(null);

        try {
            await updateMutation.mutateAsync();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to update workout.");
            setIsSaving(false);
        }
    }, [isSaving, updateMutation]);

    return (
        <BottomSheet
            open
            onClose={onCancel}
            title="Edit Set"
            titleIcon="✏️"
            subtitle={`📅 ${formatEditModalDate(workout.created_at)}`}
            ariaLabel="Edit workout set"
            maxWidthClass="max-w-lg"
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
                        onClick={handleSave}
                        disabled={isSaving || !exerciseName.trim()}
                        className="btn-primary min-h-12 text-sm inline-flex items-center justify-center gap-2"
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
                            <>💾 Save Changes</>
                        )}
                    </button>
                </div>
            )}
        >
            <div className="space-y-4">
                {error ? (
                    <div
                        role="alert"
                        className="px-4 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-300 text-sm"
                    >
                        {error}
                    </div>
                ) : null}

                {/* Exercise name */}
                <div>
                    <label htmlFor="edit-exercise-name" className="text-xs text-[var(--muted-foreground)] block mb-1">
                        Exercise Name
                    </label>
                    <input
                        id="edit-exercise-name"
                        type="text"
                        value={exerciseName}
                        onChange={(e) => setExerciseName(e.target.value)}
                        className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] font-medium"
                    />
                </div>

                {/* Weight / Reps / RPE */}
                <div className="grid grid-cols-3 gap-3">
                    <div className="min-w-0">
                        <label htmlFor="edit-weight" className="text-xs text-[var(--muted-foreground)] block mb-1">
                            {isBodyweight ? "Weight (BW)" : isAssisted ? "Assistance (kg)" : "Weight (kg)"}
                        </label>
                        <input
                            id="edit-weight"
                            type="number"
                            value={weight}
                            onChange={(e) => setWeight(Number(e.target.value))}
                            className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                            step="0.5"
                            min="0"
                            inputMode="decimal"
                        />
                    </div>
                    <div className="min-w-0">
                        <label htmlFor="edit-reps" className="text-xs text-[var(--muted-foreground)] block mb-1">
                            Reps
                        </label>
                        <input
                            id="edit-reps"
                            type="number"
                            value={reps}
                            onChange={(e) => setReps(Number(e.target.value))}
                            className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                            min="0"
                            inputMode="numeric"
                        />
                    </div>
                    <div className="min-w-0">
                        <label htmlFor="edit-rpe" className="text-xs text-[var(--muted-foreground)] block mb-1">
                            RPE
                        </label>
                        <input
                            id="edit-rpe"
                            type="number"
                            value={rpe}
                            onChange={(e) => setRpe(Number(e.target.value))}
                            className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                            min="0"
                            inputMode="numeric"
                            max="10"
                        />
                    </div>
                </div>

                {/* Toggles row */}
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <label className="flex items-center gap-2 min-h-11 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={isBodyweight}
                            onChange={(e) => {
                                setIsBodyweight(e.target.checked);
                                if (e.target.checked) setIsAssisted(false);
                            }}
                            className="w-4 h-4 rounded bg-surface-200 border-surface-300 accent-accent-400"
                        />
                        <span className="text-xs text-[var(--muted-foreground)]">🏋️ Bodyweight</span>
                    </label>
                    <label className="flex items-center gap-2 min-h-11 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={isAssisted}
                            onChange={(e) => {
                                setIsAssisted(e.target.checked);
                                if (e.target.checked) setIsBodyweight(false);
                            }}
                            className="w-4 h-4 rounded bg-surface-200 border-surface-300 accent-accent-400"
                        />
                        <span className="text-xs text-[var(--muted-foreground)]">🤖 Assisted machine</span>
                    </label>
                    <label className="flex items-center gap-2 min-h-11 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={pain}
                            onChange={(e) => setPain(e.target.checked)}
                            className="w-4 h-4 rounded bg-surface-200 border-surface-300 accent-red-400"
                        />
                        <span className="text-xs text-[var(--muted-foreground)]">⚠️ Pain on this set</span>
                    </label>
                </div>

                {/* Variant details */}
                <div>
                    <label htmlFor="edit-variant" className="text-xs text-[var(--muted-foreground)] block mb-1">
                        Variant Details
                    </label>
                    <input
                        id="edit-variant"
                        type="text"
                        value={variantDetails}
                        onChange={(e) => setVariantDetails(e.target.value)}
                        className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                        placeholder="e.g. Incline 30°"
                    />
                </div>

                {/* Notes */}
                <div className="grid grid-cols-1 gap-3">
                    <div>
                        <label htmlFor="edit-notes-thai" className="text-xs text-[var(--muted-foreground)] block mb-1">
                            🇹🇭 Notes (Thai)
                        </label>
                        <input
                            id="edit-notes-thai"
                            type="text"
                            value={notesThai}
                            onChange={(e) => setNotesThai(e.target.value)}
                            className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                        />
                    </div>
                    <div>
                        <label htmlFor="edit-notes-english" className="text-xs text-[var(--muted-foreground)] block mb-1">
                            🇬🇧 Notes (English)
                        </label>
                        <input
                            id="edit-notes-english"
                            type="text"
                            value={notesEnglish}
                            onChange={(e) => setNotesEnglish(e.target.value)}
                            className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)]"
                        />
                    </div>
                </div>
            </div>
        </BottomSheet>
    );
}
