import { memo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Play, Save, Sparkles, Send } from "lucide-react";
import { coachApi } from "@/lib/api/coach";
import { workoutsApi } from "@/lib/api/workouts";
import { queryKeys } from "@/lib/query-keys";
import { isImeComposing } from "@/lib/ime";
import { formatDualWeight } from "@/lib/weight-unit";
import { useActiveWorkout } from "@/features/live-workout/active-workout-context";
import { buildLatestExerciseMap } from "@/features/live-workout/liveWorkout.utils";
import type { CoachMessage, PlanExercise, PlanProposal, SessionPrescription } from "../coach.types";
import { MarkdownMessage } from "./MarkdownMessage";

export function CoachAvatar({ size = 34 }: { size?: number }) {
    return (
        <div
            className="flex-none grid place-items-center rounded-xl text-[var(--primary-foreground)]"
            style={{ width: size, height: size, background: "linear-gradient(150deg,oklch(0.78 0.16 162),oklch(0.5 0.11 160))" }}
        >
            <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
        </div>
    );
}

function BubbleImpl({ m }: { m: CoachMessage }) {
    const user = m.role === "user";
    return (
        // min-w-0 on both the row and the bubble column: without it the flex
        // min-content width of a Markdown table pushes the bubble (and the page)
        // wider than the viewport on mobile.
        <div className={`flex gap-3 items-start min-w-0 ${user ? "flex-row-reverse" : ""}`}>
            {!user && <CoachAvatar />}
            <div className="max-w-[88%] sm:max-w-[78%] min-w-0 flex flex-col gap-1.5">
                {!user && m.reasoning ? (
                    <details className="rounded-xl border border-[var(--border)] bg-[var(--card)]/60 text-[13px] text-[var(--muted-foreground)] min-w-0">
                        <summary className="cursor-pointer select-none px-3 py-2.5 min-h-11 flex items-center font-semibold">
                            💭 Show thinking
                        </summary>
                        <div className="px-3 pb-2.5 pt-1 whitespace-pre-wrap break-words leading-relaxed border-t border-[var(--border)]">
                            {m.reasoning}
                        </div>
                    </details>
                ) : null}
                <div
                    className={`px-4 py-3 rounded-2xl leading-relaxed text-[15px] border text-[var(--foreground)] min-w-0 max-w-full ${
                        user
                            ? "bg-[var(--primary)]/10 border-[var(--primary)]/40 rounded-tr-sm whitespace-pre-wrap break-words"
                            : "bg-[var(--secondary)] border-[var(--border)] rounded-tl-sm"
                    }`}
                >
                    {user ? m.text : <MarkdownMessage text={m.text} />}
                </div>
                {!user && m.proposal && <PlanProposalCard proposal={m.proposal} />}
                {!user && m.prescription && <SessionPrescriptionCard prescription={m.prescription} />}
            </div>
        </div>
    );
}

// rerender-memo: existing bubbles don't re-render when a new message appends.
export const Bubble = memo(BubbleImpl);

function ExerciseMeta({ exercise }: { exercise: PlanExercise }) {
    return (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)] tabular-nums">
            <span>
                {exercise.is_bodyweight
                    ? "BW"
                    : exercise.target_weight != null
                        ? formatDualWeight(exercise.target_weight)
                        : "No load"}
            </span>
            <span>{exercise.sets} × {exercise.rep_low}{exercise.rep_high !== exercise.rep_low ? `-${exercise.rep_high}` : ""}</span>
            <span>RPE {exercise.rpe_low}{exercise.rpe_high !== exercise.rpe_low ? `-${exercise.rpe_high}` : ""}</span>
        </div>
    );
}

function PlanProposalCard({ proposal }: { proposal: PlanProposal }) {
    const queryClient = useQueryClient();
    const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

    const save = async () => {
        if (state === "saving" || state === "saved") return;
        setState("saving");
        const res = await coachApi.savePlan(proposal.day_type, proposal.exercises);
        if (!res.success) {
            setState("error");
            return;
        }
        await queryClient.invalidateQueries({ queryKey: ["coach", "plan"] });
        setState("saved");
    };

    return (
        <div className="rounded-2xl border border-[var(--primary)]/35 bg-[var(--card)] overflow-hidden min-w-0">
            <div className="flex items-center justify-between gap-3 px-3.5 py-3 border-b border-[var(--border)]">
                <div className="min-w-0">
                    <div className="font-bold text-[var(--foreground)]">{proposal.day_type} plan proposal</div>
                    <div className="text-xs text-[var(--muted-foreground)]">Replaces current {proposal.day_type} plan</div>
                </div>
                <button
                    type="button"
                    onClick={save}
                    disabled={state === "saving" || state === "saved"}
                    className={`flex-none inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold transition ${
                        state === "saved"
                            ? "bg-[oklch(0.74_0.15_154)]/16 text-[oklch(0.74_0.15_154)]"
                            : "bg-[var(--primary)] text-[var(--primary-foreground)] disabled:opacity-70"
                    }`}
                >
                    {state === "saved" ? <Check className="w-4 h-4" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
                    {state === "saving" ? "Saving" : state === "saved" ? "Saved" : "Save Plan"}
                </button>
            </div>
            <div className="divide-y divide-[var(--border)]">
                {proposal.exercises.map((exercise) => (
                    <div key={`${exercise.position}-${exercise.exercise_name}`} className="px-3.5 py-2.5">
                        <div className="font-semibold text-[14px] text-[var(--foreground)]">{exercise.exercise_name}</div>
                        <ExerciseMeta exercise={exercise} />
                    </div>
                ))}
            </div>
            {state === "error" && (
                <div className="px-3.5 py-2 text-sm text-[oklch(0.72_0.14_25)] border-t border-[var(--border)]">
                    Save failed.
                </div>
            )}
        </div>
    );
}

function SessionPrescriptionCard({ prescription }: { prescription: SessionPrescription }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { requestStartWorkout } = useActiveWorkout();
    const [starting, setStarting] = useState(false);

    const handleStart = async () => {
        if (starting) return;
        setStarting(true);
        try {
            const summaries = await queryClient.ensureQueryData({
                queryKey: queryKeys.workouts.latestByExercise(),
                queryFn: async () => {
                    const res = await workoutsApi.getLatestByExercise();
                    return res.success && Array.isArray(res.data) ? res.data : [];
                },
            }).catch(() => []);
            const latestMap = buildLatestExerciseMap(summaries ?? []);
            const started = requestStartWorkout(
                { kind: "prescription", prescription },
                latestMap,
            );
            if (started) navigate("/workout/live");
        } finally {
            setStarting(false);
        }
    };

    return (
        <div className="rounded-2xl border border-[oklch(0.68_0.14_230)]/45 bg-[var(--card)] overflow-hidden min-w-0">
            <div className="flex items-center justify-between gap-3 px-3.5 py-3 border-b border-[var(--border)]">
                <div className="min-w-0">
                    <div className="font-bold text-[var(--foreground)]">{prescription.title}</div>
                    <div className="text-xs text-[var(--muted-foreground)]">One-off session · does not replace saved plans</div>
                </div>
                <button
                    type="button"
                    onClick={() => void handleStart()}
                    disabled={starting}
                    className="flex-none min-h-11 px-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--color-accent-400)] text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110 transition disabled:opacity-60"
                >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    Start
                </button>
            </div>
            <div className="divide-y divide-[var(--border)]">
                {prescription.exercises.map((exercise) => (
                    <div key={`${exercise.source_day_type}-${exercise.position}-${exercise.exercise_name}`} className="px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="font-semibold text-[14px] text-[var(--foreground)]">{exercise.exercise_name}</div>
                            <span className="px-2 py-0.5 rounded-full bg-white/5 text-[11px] font-semibold text-[var(--muted-foreground)]">
                                {exercise.source_day_type}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white/5 text-[11px] font-semibold text-[var(--muted-foreground)]">
                                {exercise.exercise_role}
                            </span>
                        </div>
                        <ExerciseMeta exercise={exercise} />
                    </div>
                ))}
            </div>
        </div>
    );
}

export function TypingDots() {
    return (
        <div className="flex gap-3 items-start">
            <CoachAvatar />
            <div className="flex gap-1.5 px-4 py-4 rounded-2xl rounded-tl-sm bg-[var(--secondary)] border border-[var(--border)]">
                {[0, 1, 2].map((i) => (
                    <span
                        key={i}
                        className="w-1.5 h-1.5 rounded-full bg-[var(--muted-foreground)] animate-bounce"
                        style={{ animationDelay: `${i * 0.15}s` }}
                    />
                ))}
            </div>
        </div>
    );
}

export function ChatInput({ onSend, disabled }: { onSend: (text: string) => void; disabled?: boolean }) {
    const [value, setValue] = useState("");
    const ref = useRef<HTMLTextAreaElement>(null);

    const submit = () => {
        if (disabled) return;
        if (!value.trim()) return;
        onSend(value);
        setValue("");
        if (ref.current) ref.current.style.height = "auto";
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey) {
            if (isImeComposing(e)) return;
            e.preventDefault();
            submit();
        }
    };

    const grow = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const el = e.target;
        el.style.height = "auto";
        el.style.height = Math.min(el.scrollHeight, 160) + "px";
        setValue(el.value);
    };

    const canSend = !!value.trim() && !disabled;

    return (
        <div>
            <div className="flex items-end gap-2.5 sm:gap-3 p-2.5 sm:p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)] focus-within:border-[var(--primary)]/50 transition-colors">
                <label htmlFor="coach-input" className="visually-hidden">
                    Ask your AI coach
                </label>
                <textarea
                    ref={ref}
                    id="coach-input"
                    value={value}
                    onChange={grow}
                    onKeyDown={onKeyDown}
                    rows={1}
                    enterKeyHint="send"
                    placeholder="Ask your coach…  ถามโค้ชของคุณ…"
                    className="flex-1 min-w-0 resize-none bg-transparent outline-none text-[var(--foreground)] text-base leading-relaxed py-2 max-h-40 placeholder:text-[var(--muted-foreground)]"
                />
                <button
                    type="button"
                    onClick={submit}
                    disabled={!canSend}
                    aria-label="Send message"
                    className={`flex-none grid place-items-center min-w-11 min-h-11 w-11 h-11 rounded-xl transition-all ${
                        canSend
                            ? "bg-[var(--primary)] text-[var(--primary-foreground)] cursor-pointer"
                            : "bg-white/5 text-[var(--muted-foreground)] cursor-default"
                    }`}
                >
                    <Send className="w-5 h-5" aria-hidden="true" />
                </button>
            </div>
            <p className="text-center text-xs text-[var(--muted-foreground)] mt-2.5">
                Replies in Thai or English. Press Enter to send, Shift + Enter for newline.
            </p>
        </div>
    );
}
