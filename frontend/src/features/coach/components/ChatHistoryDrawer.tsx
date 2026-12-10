import { useEffect } from "react";
import { Trash2, X } from "lucide-react";
import { formatDateTime } from "@/lib/date-utils";
import { SheetGrabber } from "@/components/BottomSheet";
import {
    SHEET_CLOSE_BTN_CLASS,
    SHEET_SAFE_AREA_STYLE,
    SHEET_SCRIM_CLASS,
} from "@/lib/sheet-styles";
import type { CoachChatSession } from "@/features/coach/coachHistory";

interface ChatHistoryDrawerProps {
    open: boolean;
    sessions: CoachChatSession[];
    onClose: () => void;
    onResume: (session: CoachChatSession) => void;
    onDelete: (id: string) => void;
}

/** Archived-chats drawer (Row 3 `Interactive · Coach History Drawer`): a
 * bottom-to-top sheet on phones, the classic right-side panel on sm+. Sessions
 * are device-local (localStorage); resuming moves the chat back into the
 * current slot and out of the archive. */
export function ChatHistoryDrawer({ open, sessions, onClose, onResume, onDelete }: ChatHistoryDrawerProps) {
    // Esc closes — the drawer is a plain element, so it needs its own handler.
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    return (
        <>
            <div
                onClick={onClose}
                className={`fixed inset-0 z-40 ${SHEET_SCRIM_CLASS} transition-opacity duration-300 motion-reduce:transition-none`}
                style={{ opacity: open ? 1 : 0, pointerEvents: open ? "auto" : "none" }}
                aria-hidden="true"
            />
            <aside
                // Mobile: bottom sheet. Desktop: right-hand panel. `.glass-card` is
                // the documented panel material (top-edge highlight included) — the
                // background token keeps the archived-chat rows readable.
                className={`glass-card fixed z-50 flex flex-col overflow-hidden bg-[var(--background)]/92 drawer-slide inset-x-0 bottom-0 top-auto max-h-[85dvh] rounded-t-2xl rounded-b-none ${
                    open ? "translate-y-0 sm:translate-y-0 sm:translate-x-0" : "translate-y-full sm:translate-y-0 sm:translate-x-full"
                } sm:inset-y-0 sm:right-0 sm:left-auto sm:top-0 sm:bottom-0 sm:w-[400px] sm:max-w-[92%] sm:max-h-none sm:rounded-none`}
                aria-label="Chat history"
                aria-hidden={!open}
                inert={!open}
            >
                <SheetGrabber />

                <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
                    <div className="text-base font-semibold text-[var(--foreground)]">Chat history</div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close chat history"
                        className={SHEET_CLOSE_BTN_CLASS}
                    >
                        <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>

                <div
                    className="flex-1 overflow-y-auto p-4 grid gap-2 content-start"
                    style={SHEET_SAFE_AREA_STYLE}
                >
                    {sessions.length === 0 ? (
                        <p className="text-sm text-[var(--muted-foreground)] px-1">
                            No archived chats yet — press "New chat" to move the current
                            conversation here.
                        </p>
                    ) : (
                        sessions.map((s) => (
                            <div
                                key={s.id}
                                className="flex items-center gap-1.5 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] pr-1.5"
                            >
                                <button
                                    type="button"
                                    onClick={() => onResume(s)}
                                    className="min-w-0 min-h-11 flex-1 text-left px-3.5 py-3 cursor-pointer"
                                >
                                    <span className="block text-[14px] font-semibold text-[var(--foreground)] truncate">
                                        {s.title}
                                    </span>
                                    <span className="block text-xs text-[var(--muted-foreground)] mt-0.5">
                                        {formatDateTime(new Date(s.updatedAt).toISOString())} ·{" "}
                                        {s.messages.length} messages
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onDelete(s.id)}
                                    aria-label={`Delete chat: ${s.title}`}
                                    className="flex-none grid place-items-center w-11 h-11 rounded-lg text-[var(--muted-foreground)] hover:text-red-400 hover:bg-red-500/10"
                                >
                                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                            </div>
                        ))
                    )}
                </div>
            </aside>
        </>
    );
}
