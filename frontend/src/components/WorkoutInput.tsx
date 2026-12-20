import { useState, useCallback, useRef, useEffect, useMemo } from "react";

import { Moon } from "lucide-react";
import DatePicker from "@/components/DatePicker";
import { isImeComposing } from "@/lib/ime";
import { extractWeightMentions, formatWeightNum } from "@/lib/weight-unit";

interface WorkoutInputProps {
    onSubmit: (text: string, workoutDate: string) => Promise<void>;
    isLoading: boolean;
    onRestDay?: () => void;
    showRestDay?: boolean;
}

function getLocalDateTimeNow() {
    const now = new Date();
    const offset = now.getTimezoneOffset();
    const local = new Date(now.getTime() - offset * 60000);
    return local.toISOString().slice(0, 16);
}

export default function WorkoutInput({ onSubmit, isLoading, onRestDay, showRestDay }: WorkoutInputProps) {
    const [text, setText] = useState("");
    const [workoutDate, setWorkoutDate] = useState(getLocalDateTimeNow);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    const datePart = workoutDate.slice(0, 10);
    const timePart = workoutDate.slice(11, 16);
    const weightMentions = useMemo(() => extractWeightMentions(text), [text]);

    // Auto-resize textarea
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = "auto";
            textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
        }
    }, [text]);

    const handleSubmit = useCallback(async () => {
        if (!text.trim() || isLoading) return;
        await onSubmit(text.trim(), workoutDate);
        setText("");
        setWorkoutDate(getLocalDateTimeNow());
        if (textareaRef.current) {
            textareaRef.current.style.height = "auto";
        }
    }, [text, workoutDate, isLoading, onSubmit]);

    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
            if (e.key === "Enter" && !e.shiftKey) {
                if (isImeComposing(e)) return;
                e.preventDefault();
                handleSubmit();
            }
        },
        [handleSubmit]
    );

    return (
        <section aria-label="Workout input">
            <div className="glass-card p-3 sm:p-4 animate-slide-up flex flex-col gap-3 focus-within:ring-2 focus-within:ring-[var(--color-accent-400)] transition-shadow">
                <label htmlFor="workout-input" className="visually-hidden">
                    Workout notes
                </label>
                <textarea
                    ref={textareaRef}
                    id="workout-input"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Log your workout e.g. 'rdl 100kg 8' or '10lbx12 @8'..."
                    disabled={isLoading}
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="send"
                    className="w-full px-3 py-2 text-base text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none bg-transparent outline-none max-h-[200px] overflow-y-auto"
                    style={{ minHeight: "24px" }}
                />

                {weightMentions.length > 0 ? (
                    <div
                        role="status"
                        aria-live="polite"
                        className="flex flex-wrap items-center gap-1.5 px-3"
                    >
                        {weightMentions.map((m) => (
                            <span
                                key={`${m.sourceUnit}-${m.rawValue}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-border)]/60 bg-[var(--accent-surface)]/50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--foreground)]"
                            >
                                <span>
                                    {formatWeightNum(m.rawValue, 2)} {m.sourceUnit}
                                </span>
                                <span className="text-[var(--muted-foreground)]" aria-hidden="true">
                                    →
                                </span>
                                <span className="font-semibold text-[var(--color-accent-400)]">
                                    {formatWeightNum(m.convertedValue, m.targetUnit === "kg" ? 2 : 1)} {m.targetUnit}
                                </span>
                            </span>
                        ))}
                    </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                    {/* Date + Time */}
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <DatePicker
                            id="workout-date-input"
                            value={datePart}
                            onChange={(ymd) => setWorkoutDate(`${ymd}T${timePart}`)}
                        />
                        <input
                            type="time"
                            aria-label="Workout time"
                            value={timePart}
                            onChange={(e) => setWorkoutDate(`${datePart}T${e.target.value || "00:00"}`)}
                            className="bg-transparent text-xs min-h-11 text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-2 py-1 rounded-lg cursor-pointer transition-colors outline-none focus:ring-1 focus:ring-[var(--color-accent-400)] w-[96px]"
                        />
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                        {/* Rest Day Toggle — purple when the recovery sheet is open (Step 1 `5xTgpU`) */}
                        {onRestDay ? (
                            <button
                                type="button"
                                onClick={onRestDay}
                                aria-label="Log Rest Day"
                                aria-pressed={showRestDay === true}
                                className={`flex items-center justify-center gap-1.5 text-xs font-medium min-h-11 min-w-11 px-3 py-2 rounded-xl border transition-colors ${
                                    showRestDay
                                        ? "bg-[var(--purple-surface)] border-[oklch(0.6_0.25_290_/_0.55)] text-[var(--foreground)] ring-1 ring-[oklch(0.6_0.25_290_/_0.35)]"
                                        : "border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--color-surface-200)]"
                                }`}
                                title="Log Rest Day"
                            >
                                <Moon className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Rest Day</span>
                            </button>
                        ) : null}

                        {/* Submit Button — 44px tap target */}
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={!text.trim() || isLoading}
                            className="flex items-center justify-center bg-[var(--color-accent-500)] hover:bg-[var(--color-accent-400)] text-[oklch(0.13_0.01_260)] w-11 h-11 rounded-xl outline-none transition-all disabled:opacity-50 disabled:shadow-none"
                            style={{ boxShadow: !text.trim() || isLoading ? "none" : "0 0 15px oklch(0.65 0.22 160 / 0.35)" }}
                            aria-label="Log Workout"
                            title="Press Enter to submit"
                        >
                            {isLoading ? (
                                <span
                                    className="inline-block w-4 h-4 border-2 border-current/30 border-t-current rounded-full"
                                    style={{ animation: "spin 0.6s linear infinite" }}
                                    aria-hidden="true"
                                />
                            ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 translate-x-[1px]">
                                    <path d="M3.105 2.289a.75.75 0 00-.826.95l1.414 4.925A1.5 1.5 0 005.135 9.25h6.115a.75.75 0 010 1.5H5.135a1.5 1.5 0 00-1.442 1.086l-1.414 4.926a.75.75 0 00.826.95 28.896 28.896 0 0015.293-7.154.75.75 0 000-1.115A28.897 28.897 0 003.105 2.289z" />
                                </svg>
                            )}
                        </button>
                    </div>
                </div>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] text-center mt-3">
                Log in Thai or English. Press <kbd className="px-1.5 py-0.5 rounded-md bg-[var(--card)] border border-[var(--border)] font-sans text-[10px]">Enter</kbd> to submit, <kbd className="px-1.5 py-0.5 rounded-md bg-[var(--card)] border border-[var(--border)] font-sans text-[10px]">Shift + Enter</kbd> for newline.
            </p>
        </section>
    );
}
