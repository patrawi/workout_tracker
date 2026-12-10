/**
 * Shared chrome for every overlay (Drawer / bottom sheet / centered modal).
 * One source for the scrim, the close button and the footer's safe-area padding
 * so a new drawer can't drift from the shell's look.
 */

/** `<dialog>` backdrop: Board 06 scrim, 8px blur (DESIGN §6: darkest value is 0.13). */
export const SHEET_BACKDROP_CLASS =
    "backdrop:bg-[oklch(0.13_0.01_260_/_0.72)] backdrop:backdrop-blur-md";

/** Plain (non-`<dialog>`) scrim for drawers that live in normal DOM flow. */
export const SHEET_SCRIM_CLASS = "bg-[oklch(0.13_0.01_260_/_0.72)] backdrop-blur-md";

/** 44×44 close affordance that rides inside a sheet header. */
export const SHEET_CLOSE_BTN_CLASS =
    "shrink-0 grid place-items-center w-11 h-11 rounded-xl border border-[var(--border)] bg-[var(--color-surface-200)]/70 text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors active:scale-95";

/** Secondary "Cancel" action in a sticky footer. Display is the caller's job
 *  (`inline-flex`, or `hidden sm:inline-flex` where the sheet's ✕ covers mobile). */
export const SHEET_CANCEL_BTN_CLASS =
    "items-center justify-center min-h-11 px-5 rounded-xl text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--color-surface-200)]/50 transition-colors disabled:opacity-50";

/** Footer clearance above the home indicator. */
export const SHEET_SAFE_AREA_STYLE = {
    paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))",
} as const;
