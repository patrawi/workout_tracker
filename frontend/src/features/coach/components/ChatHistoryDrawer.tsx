import { useEffect, useRef } from "react";
import { Loader2, Trash2, X } from "lucide-react";
import { formatDateTime } from "@/lib/date-utils";
import { SheetGrabber } from "@/components/BottomSheet";
import {
    SHEET_BACKDROP_CLASS,
    SHEET_CLOSE_BTN_CLASS,
} from "@/lib/sheet-styles";
import type { CoachThreadSummary } from "@/features/coach/coach.types";

interface ChatHistoryDrawerProps {
    open: boolean;
    threads: CoachThreadSummary[];
    activeThreadId: string | null;
    loading: boolean;
    hasMore: boolean;
    onLoadMore: () => void;
    onSelect: (threadId: string) => void;
    onDelete: (threadId: string) => void;
    onClose: () => void;
    deletingIds?: Set<string>;
}

const SKELETON_ROWS = 4;

/**
 * Server-backed chat history. Native modal `<dialog>` in the top layer:
 * bottom sheet on phones (max 85svh, safe-area padded), right-side 400px
 * drawer on sm+. Light-dismiss is handled by click-outside-sheet inside the
 * dialog (not `closedby="any"`) so Esc/backdrop share the same close path.
 */
export function ChatHistoryDrawer({
    open,
    threads,
    activeThreadId,
    loading,
    hasMore,
    onLoadMore,
    onSelect,
    onDelete,
    onClose,
    deletingIds,
}: ChatHistoryDrawerProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const sheetRef = useRef<HTMLDivElement>(null);
    const closeBtnRef = useRef<HTMLButtonElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const openRef = useRef(open);
    const statusRef = useRef<HTMLParagraphElement>(null);
    const lastStatusMessageRef = useRef("");

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        openRef.current = open;

        if (open && !dialog.open) {
            previousFocusRef.current =
                document.activeElement instanceof HTMLElement
                    ? document.activeElement
                    : null;
            dialog.showModal();
            closeBtnRef.current?.focus();
        } else if (!open && dialog.open) {
            dialog.close();
            const previous = previousFocusRef.current;
            if (previous && previous.isConnected) previous.focus();
        }
    }, [open]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;

        const handleClose = () => {
            // Ignore the close event triggered by our own open=false sync.
            if (!openRef.current) return;
            onClose();
        };
        const handleCancel = (event: Event) => {
            event.preventDefault();
            onClose();
        };

        dialog.addEventListener("close", handleClose);
        dialog.addEventListener("cancel", handleCancel);
        return () => {
            dialog.removeEventListener("close", handleClose);
            dialog.removeEventListener("cancel", handleCancel);
        };
    }, [onClose]);

    // Persistent live region outside the skeleton container. Updating the
    // text directly keeps the region mounted; repeating a message appends a
    // no-break space so VoiceOver announces it again.
    useEffect(() => {
        const status = statusRef.current;
        if (!status) return;
        if (loading) {
            let message = "Loading chat history";
            if (message === lastStatusMessageRef.current) message += "\u00A0";
            lastStatusMessageRef.current = message;
            status.textContent = message;
        } else {
            status.textContent = "";
        }
    }, [loading]);

    const handleDialogClick = (event: React.MouseEvent<HTMLDialogElement>) => {
        const sheet = sheetRef.current;
        if (!sheet) return;
        if (!sheet.contains(event.target as Node)) onClose();
    };

    return (
        <dialog
            ref={dialogRef}
            id="coach-history-drawer"
            aria-label="Chat history"
            onClick={handleDialogClick}
            className={`${SHEET_BACKDROP_CLASS} fixed inset-0 m-0 p-0 w-full h-full max-w-none max-h-none border-0 bg-transparent text-[var(--foreground)] overflow-visible`}
        >
            <div
                ref={sheetRef}
                className="glass-card fixed inset-x-0 bottom-0 top-auto sm:inset-y-0 sm:right-0 sm:left-auto sm:top-0 sm:bottom-0 w-full sm:w-[400px] sm:max-w-[92%] max-h-[85svh] sm:h-[100svh] sm:max-h-none flex flex-col bg-[var(--background)]/92 rounded-t-2xl rounded-b-none sm:rounded-none min-w-0"
            >
                <SheetGrabber />

                <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border)] min-w-0">
                    <h2 className="text-base font-semibold text-[var(--foreground)] min-w-0 break-words">
                        Chat history
                    </h2>
                    <button
                        ref={closeBtnRef}
                        type="button"
                        onClick={onClose}
                        autoFocus
                        aria-label="Close chat history"
                        className={`${SHEET_CLOSE_BTN_CLASS} min-h-11 min-w-11`}
                    >
                        <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>

                <div
                    className="flex-1 overflow-y-auto overscroll-contain p-4 grid grid-cols-[minmax(0,1fr)] gap-2 content-start min-w-0"
                    style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
                >
                    <p ref={statusRef} className="visually-hidden" role="status" />

                    {loading ? (
                        <div
                            className="coach-skeleton grid grid-cols-[minmax(0,1fr)] gap-2 content-start min-w-0"
                            aria-busy="true"
                            inert
                            aria-hidden="true"
                        >
                            {Array.from({ length: SKELETON_ROWS }).map((_, index) => (
                                <div
                                    key={index}
                                    className="flex items-center gap-3 min-h-16 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-3 min-w-0"
                                >
                                    <div className="min-w-0 flex-1 grid gap-2">
                                        <div className="coach-skeleton-block h-3.5 w-3/4 rounded-md" />
                                        <div className="coach-skeleton-block h-3 w-1/2 rounded-md" />
                                    </div>
                                    <div className="coach-skeleton-block w-11 h-11 rounded-lg flex-none" />
                                </div>
                            ))}
                        </div>
                    ) : threads.length === 0 ? (
                        <p className="text-sm text-[var(--muted-foreground)] px-1 min-w-0 break-words">
                            No conversations yet — send a message to start one.
                        </p>
                    ) : (
                        <div className="grid grid-cols-[minmax(0,1fr)] gap-2 content-start min-w-0">
                            {threads.map((thread) => {
                                const isActive = activeThreadId === thread.id;
                                const isDeleting = deletingIds?.has(thread.id) ?? false;
                                return (
                                    <div
                                        key={thread.id}
                                        className={`flex items-stretch gap-1.5 min-w-0 rounded-xl border pr-1.5 ${
                                            isActive
                                                ? "border-[var(--primary)]/60 bg-[var(--primary)]/10"
                                                : "border-[var(--border)] bg-[var(--card)]"
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => onSelect(thread.id)}
                                            aria-current={isActive ? "true" : undefined}
                                            className="min-w-11 min-h-11 flex-1 text-left px-3.5 py-3 cursor-pointer"
                                        >
                                            <span className="block text-[14px] font-semibold text-[var(--foreground)] break-words [overflow-wrap:break-word]">
                                                {thread.title}
                                            </span>
                                            <span className="block text-xs text-[var(--muted-foreground)] mt-0.5 tabular-nums break-words">
                                                {formatDateTime(thread.updated_at)} ·{" "}
                                                {thread.message_count} messages
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onDelete(thread.id)}
                                            disabled={isDeleting}
                                            aria-label={
                                                isDeleting
                                                    ? `Deleting chat: ${thread.title}`
                                                    : `Delete chat: ${thread.title}`
                                            }
                                            className="flex-none grid place-items-center min-w-11 min-h-11 w-11 rounded-lg text-[var(--muted-foreground)] hover:text-red-400 hover:bg-red-500/10 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                        >
                                            {isDeleting ? (
                                                <Loader2
                                                    className="w-4 h-4 animate-spin"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                                            )}
                                        </button>
                                    </div>
                                );
                            })}
                            {hasMore ? (
                                <button
                                    type="button"
                                    onClick={onLoadMore}
                                    className="min-h-11 min-w-11 px-4 rounded-xl border border-[var(--border)] bg-[var(--card)] text-[13px] font-semibold text-[var(--foreground)] hover:border-[var(--primary)]/40 cursor-pointer"
                                >
                                    Load more
                                </button>
                            ) : null}
                        </div>
                    )}
                </div>
            </div>
        </dialog>
    );
}
