import { useEffect, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { todayYMD } from "../copy-helpers";

export interface CopyToastState {
    id: number;
    message: string;
    tone?: "success" | "error";
    undoIds?: number[];
    targetDate?: string;
    showView?: boolean;
}

interface CopyToastProps {
    toast: CopyToastState | null;
    undoing: boolean;
    onUndo: () => void;
    onView: (targetDate: string) => void;
    onDismiss: () => void;
}

const PLAIN_DURATION_MS = 2200;
const ACTION_DURATION_MS = 5000;

function ToastBar({ toast, undoing, onUndo, onView, onDismiss }: Omit<CopyToastProps, "toast"> & { toast: CopyToastState }) {
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);

    const isError = toast.tone === "error";
    const hasAction = Boolean((toast.undoIds && toast.undoIds.length > 0) || toast.showView);
    const duration = hasAction ? ACTION_DURATION_MS : PLAIN_DURATION_MS;
    const paused = undoing || hovered || focused;

    useEffect(() => {
        if (paused) return;
        const timer = setTimeout(onDismiss, duration);
        return () => clearTimeout(timer);
    }, [paused, duration, onDismiss]);

    const showUndo = Boolean(toast.undoIds && toast.undoIds.length > 0);
    const viewLabel = toast.targetDate === todayYMD() ? "View Today" : "View";

    return (
        <div
            className={`nut-toast${isError ? " nut-toast-error" : ""}`}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocus={() => setFocused(true)}
            onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
            }}
            style={{
                position: "fixed",
                left: 16,
                right: 16,
                width: "fit-content",
                maxWidth: "calc(100vw - 32px)",
                marginInline: "auto",
                zIndex: 250,
                background: isError ? "oklch(0.24 0.045 25)" : "var(--color-surface-200)",
                border: `1px solid ${isError ? "oklch(0.55 0.2 25 / 0.35)" : "oklch(0.72 0.19 160 / 0.35)"}`,
                color: "var(--foreground)",
                padding: "11px 14px",
                borderRadius: 12,
                fontSize: 14,
                fontWeight: 600,
                boxShadow: "0 12px 30px oklch(0 0 0 / 0.45)",
                display: "flex",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
            }}
        >
            {isError ? (
                <AlertCircle size={16} aria-hidden="true" style={{ color: "oklch(0.75 0.12 25)", flexShrink: 0 }} />
            ) : (
                <Check size={16} aria-hidden="true" style={{ color: "var(--color-accent-400)", flexShrink: 0 }} />
            )}
            <span style={{ marginRight: "auto" }}>{toast.message}</span>
            {showUndo && (
                <button
                    type="button"
                    className="nut-tap"
                    onClick={onUndo}
                    disabled={undoing}
                    style={{
                        padding: "7px 12px",
                        borderRadius: 9,
                        border: "1px solid oklch(0.72 0.19 160 / 0.45)",
                        background: "oklch(0.72 0.19 160 / 0.14)",
                        color: "var(--color-accent-400)",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: undoing ? "default" : "pointer",
                        opacity: undoing ? 0.6 : 1,
                    }}
                >
                    {undoing ? "Undoing…" : "Undo"}
                </button>
            )}
            {toast.showView && toast.targetDate && (
                <button
                    type="button"
                    className="nut-tap"
                    onClick={() => onView(toast.targetDate as string)}
                    style={{
                        padding: "7px 12px",
                        borderRadius: 9,
                        border: "1px solid var(--border)",
                        background: "oklch(1 0 0 / 0.05)",
                        color: "var(--foreground)",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                    }}
                >
                    {viewLabel}
                </button>
            )}
        </div>
    );
}

/** Persistent live region so screen readers observe every toast announcement. */
export default function CopyToast({ toast, undoing, onUndo, onView, onDismiss }: CopyToastProps) {
    return (
        <div role="status" aria-live="polite" aria-atomic="true">
            {toast ? (
                <ToastBar
                    key={toast.id}
                    toast={toast}
                    undoing={undoing}
                    onUndo={onUndo}
                    onView={onView}
                    onDismiss={onDismiss}
                />
            ) : null}
        </div>
    );
}
