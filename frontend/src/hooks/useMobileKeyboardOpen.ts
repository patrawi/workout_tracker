import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const MOBILE_QUERY = "(max-width: 639px)";

/** Minimum visualViewport shrink (px) that signals an on-screen keyboard. */
const KEYBOARD_OPEN_THRESHOLD_PX = 120;
/** Below this shrink (px), the on-screen keyboard has finished closing. */
const KEYBOARD_CLOSED_THRESHOLD_PX = 60;
/** Safety cap in case iOS Safari omits a final visualViewport resize on blur. */
const KEYBOARD_DISMISS_FALLBACK_MS = 350;

const NON_KEYBOARD_INPUT_TYPES = new Set([
    "button",
    "checkbox",
    "color",
    "file",
    "hidden",
    "image",
    "radio",
    "range",
    "reset",
    "submit",
]);

export function isTextInputElement(target: EventTarget | null): target is HTMLElement {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    if (target instanceof HTMLTextAreaElement) {
        return !target.disabled && !target.readOnly;
    }
    if (target instanceof HTMLInputElement) {
        if (target.disabled || target.readOnly) return false;
        return !NON_KEYBOARD_INPUT_TYPES.has(target.type.toLowerCase());
    }
    return false;
}

function getKeyboardInsetPx(): number {
    const vv = window.visualViewport;
    if (!vv) return 0;
    // Multiply by vv.scale so pinch-zooming is not mistaken for a keyboard.
    return Math.max(0, window.innerHeight - vv.height * vv.scale);
}

function subscribeMobileViewport(onStoreChange: () => void): () => void {
    const mq = window.matchMedia(MOBILE_QUERY);
    mq.addEventListener("change", onStoreChange);
    return () => mq.removeEventListener("change", onStoreChange);
}

function getMobileViewportSnapshot(): boolean {
    return window.matchMedia(MOBILE_QUERY).matches;
}

function getMobileViewportServerSnapshot(): boolean {
    return false;
}

/**
 * Tracks whether the mobile virtual keyboard / text-entry focus is active so
 * fixed bottom chrome (such as the mobile tab bar) can stay hidden while typing.
 *
 * Combines `focusin`/`focusout` (immediate hide before the iOS keyboard slides
 * up, avoiding the iOS 26 Safari mid-screen floating fixed-bar jump) with
 * `visualViewport` resize tracking (waits until the keyboard finishes sliding
 * down before showing again, and catches Android back-button dismisses that
 * leave focus on the input). Also watches for focused inputs unmounting
 * (e.g. closing a modal/sheet) since DOM removal does not fire `focusout`.
 */
export function useMobileKeyboardOpen(routeKey: string): boolean {
    const isMobileViewport = useSyncExternalStore(
        subscribeMobileViewport,
        getMobileViewportSnapshot,
        getMobileViewportServerSnapshot,
    );
    const [openForRoute, setOpenForRoute] = useState<string | null>(null);
    const viewportShrunkRef = useRef(false);
    const rafRef = useRef<number | null>(null);
    const restoreTimerRef = useRef<number | null>(null);
    const disconnectObserverRef = useRef<(() => void) | null>(null);

    useEffect(() => {
        if (!isMobileViewport) {
            viewportShrunkRef.current = false;
            return;
        }

        const clearPendingRestore = () => {
            if (rafRef.current !== null) {
                window.cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            if (restoreTimerRef.current !== null) {
                window.clearTimeout(restoreTimerRef.current);
                restoreTimerRef.current = null;
            }
        };

        const stopWatchingDisconnect = () => {
            disconnectObserverRef.current?.();
            disconnectObserverRef.current = null;
        };

        const show = () => {
            clearPendingRestore();
            stopWatchingDisconnect();
            viewportShrunkRef.current = false;
            setOpenForRoute(null);
        };

        const scheduleRestoreCheck = () => {
            clearPendingRestore();
            rafRef.current = window.requestAnimationFrame(() => {
                rafRef.current = null;
                if (isTextInputElement(document.activeElement)) return;

                // If the soft keyboard actually shrank the visual viewport, wait
                // for it to finish sliding down so the fixed bar doesn't flash
                // mid-screen above the closing keyboard.
                if (
                    viewportShrunkRef.current &&
                    getKeyboardInsetPx() >= KEYBOARD_CLOSED_THRESHOLD_PX
                ) {
                    restoreTimerRef.current = window.setTimeout(() => {
                        restoreTimerRef.current = null;
                        if (!isTextInputElement(document.activeElement)) {
                            show();
                        }
                    }, KEYBOARD_DISMISS_FALLBACK_MS);
                    return;
                }

                show();
            });
        };

        const watchForUnmount = (el: HTMLElement) => {
            stopWatchingDisconnect();
            if (!document.body) return;
            const observer = new MutationObserver(() => {
                if (!el.isConnected) {
                    stopWatchingDisconnect();
                    scheduleRestoreCheck();
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });
            disconnectObserverRef.current = () => observer.disconnect();
        };

        const hide = (focusedEl?: HTMLElement) => {
            clearPendingRestore();
            if (focusedEl) watchForUnmount(focusedEl);
            setOpenForRoute(routeKey);
        };

        const handleFocusIn = (e: FocusEvent) => {
            if (isTextInputElement(e.target)) {
                hide(e.target);
            } else if (getKeyboardInsetPx() < KEYBOARD_CLOSED_THRESHOLD_PX) {
                show();
            }
        };

        const handleFocusOut = (e: FocusEvent) => {
            if (isTextInputElement(e.relatedTarget)) return;
            scheduleRestoreCheck();
        };

        const handleViewportResize = () => {
            const inset = getKeyboardInsetPx();
            if (inset >= KEYBOARD_OPEN_THRESHOLD_PX) {
                viewportShrunkRef.current = true;
                hide(isTextInputElement(document.activeElement) ? document.activeElement : undefined);
            } else if (
                viewportShrunkRef.current &&
                inset < KEYBOARD_CLOSED_THRESHOLD_PX
            ) {
                show();
            }
        };

        // Safety net: if a focused input loses focus without firing focusout
        // (and visualViewport never shrank), any non-input tap heals it.
        const handlePointerDown = (e: PointerEvent) => {
            if (
                !isTextInputElement(e.target) &&
                !isTextInputElement(document.activeElement) &&
                getKeyboardInsetPx() < KEYBOARD_CLOSED_THRESHOLD_PX
            ) {
                show();
            }
        };

        const handleVisibilityChange = () => {
            if (
                document.visibilityState === "visible" &&
                !isTextInputElement(document.activeElement) &&
                getKeyboardInsetPx() < KEYBOARD_CLOSED_THRESHOLD_PX
            ) {
                show();
            }
        };

        document.addEventListener("focusin", handleFocusIn);
        document.addEventListener("focusout", handleFocusOut);
        document.addEventListener("pointerdown", handlePointerDown, { passive: true });
        document.addEventListener("visibilitychange", handleVisibilityChange);
        const vv = window.visualViewport;
        vv?.addEventListener("resize", handleViewportResize);

        return () => {
            clearPendingRestore();
            stopWatchingDisconnect();
            viewportShrunkRef.current = false;
            document.removeEventListener("focusin", handleFocusIn);
            document.removeEventListener("focusout", handleFocusOut);
            document.removeEventListener("pointerdown", handlePointerDown);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            vv?.removeEventListener("resize", handleViewportResize);
        };
    }, [isMobileViewport, routeKey]);

    return isMobileViewport && openForRoute === routeKey;
}
