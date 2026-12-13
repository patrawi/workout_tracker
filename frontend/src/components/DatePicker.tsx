import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { CalendarDays } from "lucide-react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";
import { toYMD, fromYMD } from "@/lib/date-utils";

interface DatePickerProps {
  value: string; // "YYYY-MM-DD"
  onChange: (ymd: string) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Overrides the button text (e.g. "Today" / "Dec 12"); the calendar keeps
   *  the full date. Defaults to the formatted date every caller already shows. */
  label?: string;
}

/** Gap kept between the calendar popover and the viewport edges. */
const EDGE_MARGIN = 8;

/** First-paint width guess before the popover is mounted (7 × 36px days + padding). */
const POPOVER_WIDTH_GUESS = 288;

export default function DatePicker({ value, onChange, disabled = false, id, className = "", label }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  // Keep the popover inside the viewport: the compact date chip sits at the
  // right edge of the quick-log bar, so an unclamped calendar would hang off a
  // phone screen.
  const clampLeft = useCallback((left: number, width: number) => {
    const maxLeft = Math.max(EDGE_MARGIN, window.innerWidth - width - EDGE_MARGIN);
    return Math.min(Math.max(EDGE_MARGIN, left), maxLeft);
  }, []);

  // Anchor the portalled popover under the button using viewport coords.
  const reposition = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = popRef.current?.offsetWidth || POPOVER_WIDTH_GUESS;
    setPos({ top: r.bottom + 6, left: clampLeft(r.left, width) });
  }, [clampLeft]);

  // Measured pass: on coarse pointers `min-inline-size: 44px` widens every day
  // cell, so the popover is ~56px wider than the guess. Leaving the first-open
  // clamp on the guess would clip the calendar's right edge until the user
  // scrolled. A layout effect runs before paint, so the correction is invisible.
  useLayoutEffect(() => {
    if (!open) return;
    const r = btnRef.current?.getBoundingClientRect();
    const pop = popRef.current;
    if (!r || !pop) return;
    const top = r.bottom + 6;
    const left = clampLeft(r.left, pop.offsetWidth);
    setPos((prev) => (prev.top === top && prev.left === left ? prev : { top, left }));
  }, [open, clampLeft]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Capture phase: swallow Esc before <dialog> sees the keydown and fires
      // `cancel`, so Esc closes only the calendar, not the sheet it sits in.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, [open, reposition]);

  const toggleOpen = () => {
    if (!open) {
      reposition();
      // A modal <dialog> renders in the top layer, above anything portalled to
      // <body> — so inside a sheet/drawer the calendar must live in that dialog,
      // not in the document body, or it would be buried under the scrim.
      setPortalHost(btnRef.current?.closest("dialog") ?? null);
    }
    setOpen((o) => !o);
  };

  const formatted = fromYMD(value).toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="relative inline-flex">
      <button
        ref={btnRef}
        type="button"
        id={id}
        disabled={disabled}
        onClick={toggleOpen}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-2 py-1 rounded cursor-pointer transition-colors outline-none focus:ring-1 focus:ring-[var(--color-accent-400)] disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        <CalendarDays className="w-3.5 h-3.5" />
        <span>{label ?? formatted}</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            className="fixed z-[1000] bg-[var(--card)] border border-[var(--border)] rounded-xl p-2.5"
            style={{
              top: pos.top,
              left: pos.left,
              boxShadow: "0 20px 50px rgba(0,0,0,.5)",
              ...{
                "--rdp-accent-color": "var(--color-accent-400)",
                "--rdp-accent-background-color": "oklch(0.72 0.19 160 / 0.12)",
                "--rdp-today-color": "var(--color-glow-cyan)",
                "--rdp-day-width": "36px",
                "--rdp-day-height": "36px",
                "--rdp-nav-button-width": "32px",
                "--rdp-nav-button-height": "32px",
                "--rdp-font-family": "inherit",
              } as React.CSSProperties,
            }}
          >
            <DayPicker
              mode="single"
              selected={fromYMD(value)}
              defaultMonth={fromYMD(value)}
              onSelect={(d) => {
                if (d) {
                  onChange(toYMD(d));
                  setOpen(false);
                }
              }}
            />
          </div>,
          portalHost ?? document.body,
        )}
    </div>
  );
}
