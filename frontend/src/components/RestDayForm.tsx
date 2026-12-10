import { useState } from "react";
import { Check } from "lucide-react";
import DatePicker from "@/components/DatePicker";
import BottomSheet from "@/components/BottomSheet";
import { getLocalDateStr } from "@/lib/date-utils";
import { NO_RECOVERY, RECOVERY_ACTIVITIES, type RecoveryActivity, type RecoveryState } from "@/features/workouts/recovery";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import type { RestDayData } from "@/lib/api/rest-days";

interface RestDayFormProps {
    open: boolean;
    onClose: () => void;
    /** Resolves true once the rest day is saved — the sheet then dismisses itself. */
    onSubmit: (data: RestDayData) => Promise<boolean>;
    isLoading: boolean;
}

/** One recovery toggle chip — 44px pill, purple when active (rest = purple). */
function RecoveryChip({
    activity,
    checked,
    disabled,
    onToggle,
}: {
    activity: RecoveryActivity;
    checked: boolean;
    disabled: boolean;
    onToggle: () => void;
}) {
    return (
        <button
            type="button"
            aria-pressed={checked}
            disabled={disabled}
            onClick={onToggle}
            className={`flex items-center gap-2 min-h-11 rounded-xl px-3.5 py-2.5 border text-sm text-left transition-colors disabled:opacity-50 ${
                checked
                    ? "bg-[var(--purple-surface)] border-[oklch(0.6_0.25_290_/_0.6)] text-[var(--foreground)] font-medium"
                    : "bg-[var(--color-surface-200)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
        >
            {checked ? (
                <Check className="w-4 h-4 shrink-0 text-[oklch(0.75_0.14_290)]" aria-hidden="true" />
            ) : (
                <span aria-hidden="true" className="w-4 h-4 shrink-0 rounded-md border border-[var(--color-surface-400)]" />
            )}
            <span className="truncate">
                {activity.label} <span aria-hidden="true">{activity.emoji}</span>
            </span>
        </button>
    );
}

/**
 * Active Recovery Day drawer (Daedalus Storyboard Step 3 `QCeVVh` / desktop
 * modal `SgXnSN`): bottom-to-top on phones, centered on desktop.
 *
 * The body owns the form state and is mounted only while the sheet is open, so
 * reopening starts from a fresh form and a successful save keeps its data on
 * screen through the exit animation (no blank flash, no second submit).
 */
function RestDayFormBody({
    onClose,
    onSubmit,
    isLoading,
}: Omit<RestDayFormProps, "open">) {
    const [date, setDate] = useState(getLocalDateStr);
    const [recovery, setRecovery] = useState<RecoveryState>(NO_RECOVERY);
    const [notes, setNotes] = useState("");
    /** Set once the save landed: the sheet is exiting, so nothing may submit. */
    const [submitted, setSubmitted] = useState(false);

    const busy = isLoading || submitted;

    const save = async (dismiss: () => void) => {
        if (busy) return;
        const saved = await onSubmit({ date, ...recovery, notes });
        if (!saved) return;
        // Keep the fields as typed while the sheet slides out; they are dropped
        // with this component, so the next open starts clean.
        setSubmitted(true);
        dismiss();
    };

    return (
        <BottomSheet
            open
            onClose={onClose}
            title="Active Recovery Day"
            titleIcon="🧘"
            ariaLabel="Active Recovery Day"
            footer={(dismiss) => (
                <div className="flex items-center justify-end gap-3">
                    <button
                        type="button"
                        onClick={dismiss}
                        disabled={busy}
                        className={`hidden sm:inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        form="rest-day-form"
                        disabled={busy || !date}
                        className="btn-primary w-full sm:w-auto min-h-12 text-sm inline-flex items-center justify-center"
                    >
                        {busy ? "Saving..." : "Log Rest Day"}
                    </button>
                </div>
            )}
        >
            {(dismiss) => (
                <form
                    id="rest-day-form"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void save(dismiss);
                    }}
                    className="flex flex-col gap-4"
                    aria-label="Rest day input"
                >
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[var(--muted-foreground)]">Date</span>
                        <DatePicker value={date} onChange={setDate} disabled={busy} className="min-h-11 px-3 text-sm" />
                    </div>

                    <div className="flex flex-col gap-2">
                        <span className="text-xs font-medium text-[var(--muted-foreground)]">Recovery</span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {RECOVERY_ACTIVITIES.map((activity) => (
                                <RecoveryChip
                                    key={activity.key}
                                    activity={activity}
                                    checked={recovery[activity.key]}
                                    disabled={busy}
                                    onToggle={() =>
                                        setRecovery((prev) => ({ ...prev, [activity.key]: !prev[activity.key] }))
                                    }
                                />
                            ))}
                        </div>
                    </div>

                    <div>
                        <label htmlFor="rest-day-notes" className="visually-hidden">
                            Recovery notes
                        </label>
                        <input
                            id="rest-day-notes"
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Optional notes (e.g. massage, sauna)..."
                            disabled={busy}
                            className="glass-input w-full px-3 min-h-12 text-base sm:text-sm text-[var(--foreground)]"
                        />
                    </div>
                </form>
            )}
        </BottomSheet>
    );
}

export default function RestDayForm({ open, onClose, onSubmit, isLoading }: RestDayFormProps) {
    if (!open) return null;
    return <RestDayFormBody onClose={onClose} onSubmit={onSubmit} isLoading={isLoading} />;
}
