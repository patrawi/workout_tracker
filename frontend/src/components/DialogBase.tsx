import { useEffect, useRef, useCallback } from "react";
import type { ReactNode } from "react";
import { SHEET_BACKDROP_CLASS } from "@/lib/sheet-styles";

interface DialogBaseProps {
    open: boolean;
    onClose: () => void;
    children: ReactNode;
    className?: string;
    ariaLabel?: string;
    ariaLabelledby?: string;
    /** Bottom drawer (mobile sheet): anchored to the viewport's bottom edge and
     *  full-bleed on phones; falls back to the centered card on sm+. */
    drawer?: boolean;
}

/**
 * Thin wrapper around native <dialog> with showModal().
 * Light-dismiss: clicks on the backdrop call onClose (never closes natively,
 * so the caller can run an exit animation first).
 */
export default function DialogBase({
    open,
    onClose,
    children,
    className,
    ariaLabel,
    ariaLabelledby,
    drawer = false,
}: DialogBaseProps) {
    const ref = useRef<HTMLDialogElement>(null);
    // Mirrors `open` for the native "close" listener: a programmatic close()
    // triggered by `open` turning false must not report a user close.
    const openRef = useRef(open);

    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;

        // Set before close(): the "close" event is queued, so the listener reads
        // the new value and stays quiet.
        openRef.current = open;

        if (open && !dialog.open) {
            dialog.showModal();
        } else if (!open && dialog.open) {
            dialog.close();
        }
    }, [open]);

    const handleClose = useCallback(() => {
        // Only a close we did not ask for (native/`closedby`) is a user close.
        if (!openRef.current) return;
        onClose();
    }, [onClose]);

    // Safari fallback: light-dismiss via click-on-backdrop detection.
    // This is the ONLY light-dismiss path now — `closedby` would close the
    // dialog instantly and bypass the caller's animated-dismissal flow.
    useEffect(() => {
        const dialog = ref.current;
        if (!dialog || !open) return;

        const handleClick = (e: MouseEvent) => {
            if (e.target !== dialog) return;
            const rect = dialog.getBoundingClientRect();
            const inDialog =
                rect.top <= e.clientY &&
                e.clientY <= rect.top + rect.height &&
                rect.left <= e.clientX &&
                e.clientX <= rect.left + rect.width;
            if (!inDialog) {
                onClose();
            }
        };

        dialog.addEventListener("click", handleClick);
        return () => dialog.removeEventListener("click", handleClick);
    }, [open, onClose]);

    // Native close event (light-dismiss or form submit) — guarded by openRef so
    // our own dialog.close() never re-enters the caller's dismiss path.
    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        dialog.addEventListener("close", handleClose);
        return () => dialog.removeEventListener("close", handleClose);
    }, [handleClose]);

    // Esc: the native <dialog> would cancel-and-close in the same frame, which
    // snaps the sheet shut with no exit animation. Swallow `cancel` and route it
    // through the caller's dismiss path so Esc animates exactly like a backdrop
    // tap or a drag-out.
    useEffect(() => {
        const dialog = ref.current;
        if (!dialog || !open) return;

        const handleCancel = (e: Event) => {
            e.preventDefault();
            onClose();
        };

        dialog.addEventListener("cancel", handleCancel);
        return () => dialog.removeEventListener("cancel", handleCancel);
    }, [open, onClose]);

    return (
        <dialog
            ref={ref}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledby}
            className={`${SHEET_BACKDROP_CLASS} bg-transparent p-0 overflow-visible ${
                drawer
                    ? // Bottom drawer: pinned to the bottom edge, full-bleed on phones;
                      // sm:m-auto (later in the cascade) restores the centered card on desktop.
                      "mt-auto mb-0 mx-auto sm:m-auto rounded-t-2xl sm:rounded-2xl w-full sm:w-[calc(100%-2rem)] max-h-[92dvh]"
                    : "m-auto rounded-2xl w-[calc(100%-2rem)] max-h-[85vh]"
            } ${className ?? "max-w-3xl"}`}
            style={{ overscrollBehavior: "contain" }}
        >
            {children}
        </dialog>
    );
}
