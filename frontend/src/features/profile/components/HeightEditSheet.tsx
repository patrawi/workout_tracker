import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import { calculateBmi, getBMIBadgeStyle } from "@/features/profile/profile.utils";

interface HeightEditSheetProps {
  open: boolean;
  onClose: () => void;
  /** Latest logged weight — the BMI preview uses it. */
  weightKg: number;
  heightCm: number;
  saving: boolean;
  onSave: (heightCm: number) => Promise<boolean>;
}

/**
 * BMI & Height tile's editor: one numeric field plus a live BMI preview, so the
 * consequence of a height change is visible before saving. Bottom sheet on
 * phones, centered modal on sm+.
 */
function HeightEditSheetBody({
  onClose,
  weightKg,
  heightCm,
  saving,
  onSave,
}: Omit<HeightEditSheetProps, "open">) {
  const [draft, setDraft] = useState(heightCm > 0 ? String(heightCm) : "");
  /** Set once the save landed: the sheet is exiting, so nothing may submit. */
  const [submitted, setSubmitted] = useState(false);

  const busy = saving || submitted;
  const preview = calculateBmi(weightKg, Number(draft) || 0);

  const save = async (dismiss: () => void) => {
    if (busy) return;
    const height = Number(draft);
    if (!(height > 0)) return;
    const saved = await onSave(height);
    if (!saved) return;
    setSubmitted(true);
    dismiss();
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Height"
      titleIcon="📏"
      subtitle="Used for BMI and bodyweight-exercise volume"
      ariaLabel="Edit height"
      footer={(dismiss) => (
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={dismiss}
            disabled={busy}
            className={`hidden sm:inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="height-edit-form"
            disabled={busy || !(Number(draft) > 0)}
            className="btn-primary w-full sm:w-auto min-h-12 text-sm inline-flex items-center justify-center"
          >
            {busy ? "Saving..." : "Save Height"}
          </button>
        </div>
      )}
    >
      {(dismiss) => (
        <form
          id="height-edit-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(dismiss);
          }}
          className="flex flex-col gap-4"
          aria-label="Height input"
        >
          <div>
            <label
              htmlFor="height-cm"
              className="text-xs font-medium text-[var(--muted-foreground)] block mb-1.5"
            >
              Height
            </label>
            <div className="relative">
              <input
                id="height-cm"
                type="number"
                inputMode="decimal"
                enterKeyHint="done"
                step="0.5"
                min="0"
                placeholder="175"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                disabled={busy}
                className="glass-input w-full min-h-12 px-3 pr-12 text-base text-[var(--foreground)] tabular-nums"
              />
              <span
                aria-hidden="true"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--muted-foreground)]"
              >
                cm
              </span>
            </div>
          </div>

          <div
            className="rounded-xl px-4 py-3 flex items-center justify-between gap-3"
            style={{
              background: "oklch(0.22 0.015 260 / 0.4)",
              border: "1px solid oklch(0.28 0.015 260 / 0.3)",
            }}
          >
            <div className="min-w-0">
              <span className="text-[10px] text-[var(--muted-foreground)] font-medium tracking-wider uppercase">
                BMI preview
              </span>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                {weightKg > 0 ? `From your latest weight (${weightKg} kg)` : "Log a weight first"}
              </p>
            </div>
            <span className="shrink-0 text-lg font-bold text-[var(--foreground)] tabular-nums">
              {preview.bmi > 0 ? preview.bmi.toFixed(1) : "—"}{" "}
              {preview.label ? (
                <span
                  className="text-[10px] font-medium ml-1 px-1.5 py-0.5 rounded-full align-middle"
                  style={getBMIBadgeStyle(preview.label)}
                >
                  {preview.label}
                </span>
              ) : null}
            </span>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}

export default function HeightEditSheet({ open, ...rest }: HeightEditSheetProps) {
  if (!open) return null;
  return <HeightEditSheetBody {...rest} />;
}
