import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from "react";

type SheetDrag =
    | { kind: "idle" }
    | { kind: "drag"; y: number }
    | { kind: "settle" }
    | { kind: "dismiss" };

export interface UseSheetDragReturn {
    sheetRef: RefObject<HTMLDivElement | null>;
    beginSheetDrag: (e: ReactPointerEvent) => void;
    /** Animated exit: slide out, then run the caller's `onClose`. */
    dismissSheet: () => void;
    sheetStyle: CSSProperties | undefined;
}

// ——— Gesture constants (iOS sheet feel) ———

/** Slide-out time; the last third of it is the dialog unmounting. */
const DISMISS_DELAY_MS = 300;
/** Compact sheets dismiss after pulling this fraction of their own height. */
const THRESHOLD_RATIO = 0.35;
/** Tall sheets cap the pull distance here. */
const MAX_THRESHOLD_PX = 120;
/** px/ms downward velocity that counts as a fling. */
const FLING_VELOCITY = 0.6;
/** A fling only dismisses once it has actually travelled this far. */
const FLING_MIN_DISTANCE_PX = 24;
/** Spring-back time after a cancelled drag. */
const SETTLE_MS = 300;
/** A fade needs no travel, so reduced motion exits immediately. */
const REDUCED_MOTION_EXIT_MS = 150;

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function prefersReducedMotion(): boolean {
    return typeof window !== "undefined" && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Pointer drag-to-dismiss for bottom sheets (iOS sheet feel). The single owner
 * of the gesture — rubber-banded top, proportional threshold, fling, reduced
 * motion, listener/timer cleanup — used by `BottomSheet` and nothing else.
 *
 * Dismiss fires when the pull passes `min(120px, height * 0.35)` (a compact
 * sheet needs a proportional pull, a tall one is capped) or on a downward fling
 * past 24px. The hook is mounted only while a sheet is open, so its state always
 * starts at `idle` on open and is dropped with the wrapper on close.
 */
export function useSheetDrag(onClose: () => void): UseSheetDragReturn {
    const sheetRef = useRef<HTMLDivElement | null>(null);
    const [drag, setDrag] = useState<SheetDrag>({ kind: "idle" });
    const infoRef = useRef({ startY: 0, lastY: 0, lastT: 0, velocity: 0 });
    const timerRef = useRef<number | null>(null);
    const dismissingRef = useRef(false);

    // Keep the latest close callback without re-binding the gesture handlers.
    const closeRef = useRef(onClose);
    useEffect(() => {
        closeRef.current = onClose;
    }, [onClose]);

    // Reduced motion: drop the slide translation, keep a short opacity fade.
    const reduced = prefersReducedMotion();
    const exitMs = reduced ? REDUCED_MOTION_EXIT_MS : DISMISS_DELAY_MS;

    // Timers never outlive the sheet.
    useEffect(
        () => () => {
            if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        },
        [],
    );

    /** The single exit path: slide out, then really close. State is not reset
     *  here — it would arm a second dismiss cycle; the wrapper unmounts instead. */
    const dismissSheet = useCallback(() => {
        if (dismissingRef.current) return;
        dismissingRef.current = true;
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        setDrag({ kind: "dismiss" });
        timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            closeRef.current();
        }, exitMs);
    }, [exitMs]);

    const beginSheetDrag = useCallback(
        (e: ReactPointerEvent) => {
            if (drag.kind !== "idle") return;
            if (e.pointerType === "mouse" && e.button !== 0) return;
            infoRef.current = { startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, velocity: 0 };
            setDrag({ kind: "drag", y: 0 });
        },
        [drag.kind],
    );

    useEffect(() => {
        if (drag.kind !== "drag") return;

        const move = (e: PointerEvent) => {
            const d = infoRef.current;
            d.velocity = (e.clientY - d.lastY) / Math.max(1, e.timeStamp - d.lastT);
            d.lastY = e.clientY;
            d.lastT = e.timeStamp;
            // Rubber-band the top: the sheet only follows downward.
            setDrag({ kind: "drag", y: Math.max(0, e.clientY - d.startY) });
        };

        const end = () => {
            const d = infoRef.current;
            const y = Math.max(0, d.lastY - d.startY);
            const height = sheetRef.current?.getBoundingClientRect().height ?? 0;
            const threshold = Math.min(MAX_THRESHOLD_PX, height * THRESHOLD_RATIO);
            const flung = d.velocity > FLING_VELOCITY;

            if (y > threshold || (flung && y > FLING_MIN_DISTANCE_PX)) {
                dismissSheet();
            } else {
                setDrag({ kind: "settle" });
                if (timerRef.current !== null) window.clearTimeout(timerRef.current);
                timerRef.current = window.setTimeout(() => {
                    timerRef.current = null;
                    setDrag({ kind: "idle" });
                }, reduced ? REDUCED_MOTION_EXIT_MS : SETTLE_MS);
            }
        };

        window.addEventListener("pointermove", move, { passive: true });
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
        return () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", end);
        };
    }, [drag.kind, dismissSheet, reduced]);

    const sheetStyle: CSSProperties | undefined =
        drag.kind === "drag"
            ? { transform: `translateY(${drag.y}px)`, transition: "none", willChange: "transform" }
            : drag.kind === "settle"
                ? reduced
                    ? { opacity: 1, transition: `opacity ${REDUCED_MOTION_EXIT_MS}ms ease` }
                    : { transform: "translateY(0px)", transition: `transform ${SETTLE_MS}ms cubic-bezier(0.32, 0.72, 0, 1)` }
                : drag.kind === "dismiss"
                    ? reduced
                        ? { opacity: 0, transition: `opacity ${REDUCED_MOTION_EXIT_MS}ms ease` }
                        : {
                              transform: "translateY(100%)",
                              transition: `transform ${DISMISS_DELAY_MS}ms cubic-bezier(0.55, 0, 1, 0.45)`,
                          }
                    : undefined;

    return { sheetRef, beginSheetDrag, dismissSheet, sheetStyle };
}
