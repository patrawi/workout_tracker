import { useState, useCallback } from "react";
import BottomSheet from "@/components/BottomSheet";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import type { WorkoutRow } from "../types";

interface AddModalProps {
    exerciseName: string;
    defaultValues?: Partial<WorkoutRow>;
    sessionId: number;
    onSave: (newWorkout: {
        weight: number;
        reps: number;
        rpe: number;
        is_bodyweight: boolean;
        is_assisted: boolean;
        pain: boolean;
    }) => void;
    onCancel: () => void;
}

/**
 * Add-a-similar-set sheet: bottom-to-top on phones, centered glass modal on
 * sm+. `exerciseName` is fixed by the row that opened it, so only the numbers
 * and the toggles are editable.
 */
export default function AddModal({ exerciseName, defaultValues, onSave, onCancel }: AddModalProps) {
    const [weight, setWeight] = useState(defaultValues?.weight ?? 0);
    const [reps, setReps] = useState(defaultValues?.reps ?? 10);
    const [rpe, setRpe] = useState(defaultValues?.rpe ?? 7);
    const [isBodyweight, setIsBodyweight] = useState(defaultValues?.is_bodyweight ?? false);
    const [isAssisted, setIsAssisted] = useState(defaultValues?.is_assisted ?? false);
    const [pain, setPain] = useState(defaultValues?.pain ?? false);

    const handleSave = useCallback(() => {
        onSave({
            weight,
            reps,
            rpe,
            is_bodyweight: isBodyweight,
            is_assisted: isAssisted,
            pain,
        });
    }, [weight, reps, rpe, isBodyweight, isAssisted, pain, onSave]);

    return (
        <BottomSheet
            open
            onClose={onCancel}
            title="Add Set"
            titleIcon="➕"
            subtitle="Quickly log a similar set"
            ariaLabel="Add workout set"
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
                        disabled={!exerciseName.trim()}
                        className="btn-primary min-h-12 text-sm inline-flex items-center justify-center gap-2"
                    >
                        ➕ Add Set
                    </button>
                </div>
            )}
        >
            <div className="space-y-4">
                {/* Exercise name */}
                <div>
                    <label htmlFor="add-exercise-name" className="text-xs text-[var(--muted-foreground)] block mb-1">
                        Exercise Name
                    </label>
                    <input
                        id="add-exercise-name"
                        type="text"
                        value={exerciseName}
                        readOnly
                        className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] font-medium opacity-60 cursor-not-allowed"
                    />
                </div>

                {/* Weight / Reps / RPE */}
                <div className="grid grid-cols-3 gap-3">
                    <div className="min-w-0">
                        <label htmlFor="add-weight" className="text-xs text-[var(--muted-foreground)] block mb-1">
                            {isBodyweight ? "Weight (BW)" : isAssisted ? "Assistance (kg)" : "Weight (kg)"}
                        </label>
                        <input
                            id="add-weight"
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
                        <label htmlFor="add-reps" className="text-xs text-[var(--muted-foreground)] block mb-1">
                            Reps
                        </label>
                        <input
                            id="add-reps"
                            type="number"
                            value={reps}
                            onChange={(e) => setReps(Number(e.target.value))}
                            className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                            min="0"
                            inputMode="numeric"
                        />
                    </div>
                    <div className="min-w-0">
                        <label htmlFor="add-rpe" className="text-xs text-[var(--muted-foreground)] block mb-1">
                            RPE
                        </label>
                        <input
                            id="add-rpe"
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
                        <span className="text-xs text-[var(--muted-foreground)]">Bodyweight</span>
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
                        <span className="text-xs text-[var(--muted-foreground)]">Assisted</span>
                    </label>
                    <label className="flex items-center gap-2 min-h-11 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={pain}
                            onChange={(e) => setPain(e.target.checked)}
                            className="w-4 h-4 rounded bg-surface-200 border-surface-300 accent-red-400"
                        />
                        <span className="text-xs text-[var(--muted-foreground)]">Pain on this set</span>
                    </label>
                </div>
            </div>
        </BottomSheet>
    );
}
