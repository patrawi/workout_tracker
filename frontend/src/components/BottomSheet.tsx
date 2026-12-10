import type { ReactNode } from "react";
import { X } from "lucide-react";
import DialogBase from "@/components/DialogBase";
import { useSheetDrag } from "@/hooks/useSheetDrag";
import { SHEET_CLOSE_BTN_CLASS, SHEET_SAFE_AREA_STYLE } from "@/lib/sheet-styles";

/** Sheet content may be a plain node or a render prop handed the animated dismiss. */
export type SheetContent = ReactNode | ((dismiss: () => void) => ReactNode);

interface BottomSheetProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    subtitle?: ReactNode;
    titleIcon?: ReactNode;
    ariaLabel?: string;
    /** Desktop modal width (Board 06: 520px). */
    maxWidthClass?: string;
    /** Sticky action row; use the render-prop form to get `dismiss`. */
    footer?: SheetContent;
    /** Use the render-prop form to get `dismiss` inside the body too. */
    children: SheetContent;
    /** Floating layer for the sheet (toasts): rendered inside the modal
     *  `<dialog>` so it paints in the top layer, but outside the transformed
     *  sheet so `position: fixed` stays viewport-anchored while dragging. */
    overlay?: ReactNode;
}

/** Phone grabber pill — shared with non-`<dialog>` drawers. */
export function SheetGrabber() {
    return (
        <div
            aria-hidden="true"
            className="sm:hidden mx-auto mt-2.5 h-1 w-9 rounded-full bg-[var(--color-surface-400)]/60"
        />
    );
}

function SheetShell({
    onClose,
    title,
    subtitle,
    titleIcon,
    ariaLabel,
    maxWidthClass,
    footer,
    children,
    overlay,
}: Omit<BottomSheetProps, "open"> & { maxWidthClass: string }) {
    const { sheetRef, beginSheetDrag, dismissSheet, sheetStyle } = useSheetDrag(onClose);

    const resolvedLabel = ariaLabel ?? (typeof title === "string" ? title : "Dialog");
    const closeLabel = ariaLabel ? `Close ${ariaLabel}` : "Close dialog";
    const render = (content: SheetContent) =>
        typeof content === "function" ? content(dismissSheet) : content;

    return (
        <DialogBase open onClose={dismissSheet} ariaLabel={resolvedLabel} drawer className={maxWidthClass}>
            <div
                ref={sheetRef}
                style={sheetStyle}
                className="glass-card w-full flex flex-col sheet-enter max-h-[92dvh] overflow-hidden rounded-t-2xl sm:rounded-2xl"
            >
                {/* Drag surface: grabber + header. Pull down to dismiss. */}
                <div
                    onPointerDown={beginSheetDrag}
                    style={{ touchAction: "none" }}
                    className="cursor-grab active:cursor-grabbing sm:cursor-default"
                >
                    <SheetGrabber />

                    <div className="px-5 pt-3.5 pb-3.5 sm:px-6 border-b border-[var(--border)] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                            {titleIcon ? (
                                <span aria-hidden="true" className="shrink-0 text-xl leading-none">
                                    {titleIcon}
                                </span>
                            ) : null}
                            <div className="min-w-0">
                                <h2 className="text-base font-semibold text-[var(--foreground)] truncate">{title}</h2>
                                {subtitle ? (
                                    <p className="text-xs text-[var(--muted-foreground)] mt-0.5">{subtitle}</p>
                                ) : null}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={dismissSheet}
                            onPointerDown={(e) => e.stopPropagation()}
                            aria-label={closeLabel}
                            className={SHEET_CLOSE_BTN_CLASS}
                        >
                            <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                {/* Scrollable body */}
                <div
                    className="flex-1 overflow-y-auto px-5 py-4 sm:px-6"
                    style={footer ? undefined : SHEET_SAFE_AREA_STYLE}
                >
                    {render(children)}
                </div>

                {/* Sticky footer above the home indicator */}
                {footer ? (
                    <div
                        className="px-5 pt-3 sm:px-6 border-t border-[var(--border)]"
                        style={SHEET_SAFE_AREA_STYLE}
                    >
                        {render(footer)}
                    </div>
                ) : null}
            </div>

            {/* Floating layer (toasts): inside the dialog, outside the transformed
                sheet, so it is neither buried under the scrim nor dragged. */}
            {overlay}
        </DialogBase>
    );
}

/**
 * The app's one overlay shell (Daedalus Board 06 `Overlay / Bottom Sheet Shell`
 * + `Overlay / Desktop Centered Modal`): a bottom-to-top draggable sheet on
 * phones, a centered glass modal on sm+. Motion comes from `.sheet-enter`, the
 * gesture from `useSheetDrag`, so every drawer opens, drags and closes alike.
 *
 * The shell mounts only while `open`, which is the reset: a reopened sheet is a
 * fresh `useSheetDrag` at `idle`, never a leftover dismiss state.
 */
export default function BottomSheet({ open, maxWidthClass = "max-w-[520px]", ...rest }: BottomSheetProps) {
    if (!open) return null;
    return <SheetShell {...rest} maxWidthClass={maxWidthClass} />;
}
