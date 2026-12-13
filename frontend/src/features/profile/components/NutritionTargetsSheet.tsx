import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import type { ProfileData } from "@/types";
import { getCalorieBalanceStyle, MACRO_COLORS } from "@/features/profile/profile.utils";

/** The slice of the profile this sheet owns. */
export type NutritionTargetsPatch = Pick<
  ProfileData,
  "tdee" | "calories_intake" | "protein_target" | "carbs_target" | "fat_target"
>;

interface NutritionTargetsSheetProps {
  open: boolean;
  onClose: () => void;
  profile: ProfileData;
  saving: boolean;
  onSave: (patch: NutritionTargetsPatch) => Promise<boolean>;
}

function fieldValue(value: number): string {
  return value > 0 ? String(value) : "";
}

/**
 * Shared editor for the Calorie Target and Macro Split tiles: TDEE, daily
 * intended calories with a live surplus/deficit badge, then the three macro
 * targets. Bottom sheet on phones, centered modal on sm+.
 */
function NutritionTargetsSheetBody({
  onClose,
  profile,
  saving,
  onSave,
}: Omit<NutritionTargetsSheetProps, "open">) {
  const [draft, setDraft] = useState({
    tdee: fieldValue(profile.tdee),
    calories_intake: fieldValue(profile.calories_intake),
    protein_target: fieldValue(profile.protein_target),
    carbs_target: fieldValue(profile.carbs_target),
    fat_target: fieldValue(profile.fat_target),
  });
  /** Set once the save landed: the sheet is exiting, so nothing may submit. */
  const [submitted, setSubmitted] = useState(false);

  const busy = saving || submitted;

  const setField = (field: keyof typeof draft, value: string) =>
    setDraft((prev) => ({ ...prev, [field]: value }));

  const tdee = Number(draft.tdee) || 0;
  const calories = Number(draft.calories_intake) || 0;
  const delta = tdee > 0 && calories > 0 ? Math.round(calories - tdee) : null;

  const save = async (dismiss: () => void) => {
    if (busy) return;
    const saved = await onSave({
      tdee: Number(draft.tdee) || 0,
      calories_intake: Number(draft.calories_intake) || 0,
      protein_target: Number(draft.protein_target) || 0,
      carbs_target: Number(draft.carbs_target) || 0,
      fat_target: Number(draft.fat_target) || 0,
    });
    if (!saved) return;
    setSubmitted(true);
    dismiss();
  };

  const macroFields: Array<{
    field: "protein_target" | "carbs_target" | "fat_target";
    label: string;
    color: string;
  }> = [
    { field: "protein_target", label: "Protein", color: MACRO_COLORS.protein },
    { field: "carbs_target", label: "Carbs", color: MACRO_COLORS.carbs },
    { field: "fat_target", label: "Fat", color: MACRO_COLORS.fat },
  ];

  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Nutrition Targets"
      titleIcon="🍽️"
      subtitle="Daily calories, energy balance and macros"
      ariaLabel="Edit nutrition targets"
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
            form="nutrition-targets-form"
            disabled={busy}
            className="btn-primary w-full sm:w-auto min-h-12 text-sm inline-flex items-center justify-center"
          >
            {busy ? "Saving..." : "Save Targets"}
          </button>
        </div>
      )}
    >
      {(dismiss) => (
        <form
          id="nutrition-targets-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(dismiss);
          }}
          className="flex flex-col gap-4"
          aria-label="Nutrition targets input"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="tdee"
                className="text-xs font-medium text-[var(--muted-foreground)] block mb-1.5"
              >
                TDEE
              </label>
              <div className="relative">
                <input
                  id="tdee"
                  type="number"
                  inputMode="numeric"
                  enterKeyHint="done"
                  min="0"
                  placeholder="2400"
                  value={draft.tdee}
                  onChange={(event) => setField("tdee", event.target.value)}
                  disabled={busy}
                  className="glass-input w-full min-h-12 px-3 pr-14 text-base text-[var(--foreground)] tabular-nums"
                />
                <span
                  aria-hidden="true"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--muted-foreground)]"
                >
                  kcal
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="calories-intake"
                className="text-xs font-medium text-[var(--muted-foreground)] block mb-1.5"
              >
                Daily Intended Calories
              </label>
              <div className="relative">
                <input
                  id="calories-intake"
                  type="number"
                  inputMode="numeric"
                  enterKeyHint="done"
                  min="0"
                  placeholder="2000"
                  value={draft.calories_intake}
                  onChange={(event) => setField("calories_intake", event.target.value)}
                  disabled={busy}
                  className="glass-input w-full min-h-12 px-3 pr-14 text-base text-[var(--foreground)] tabular-nums"
                />
                <span
                  aria-hidden="true"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--muted-foreground)]"
                >
                  kcal
                </span>
              </div>
            </div>
          </div>

          {/* Live surplus / deficit for the numbers as typed. */}
          <div
            className="rounded-xl px-4 py-2.5 flex items-center justify-between gap-3"
            style={{
              background: "oklch(0.22 0.015 260 / 0.4)",
              border: "1px solid oklch(0.28 0.015 260 / 0.3)",
            }}
          >
            <span className="text-[10px] text-[var(--muted-foreground)] font-medium tracking-wider uppercase">
              {delta === null ? "Balance" : delta >= 0 ? "Surplus" : "Deficit"}
            </span>
            <span
              className="text-sm font-bold tabular-nums px-2 py-0.5 rounded"
              style={getCalorieBalanceStyle(delta)}
            >
              {delta === null ? "—" : `${delta >= 0 ? "+" : ""}${delta} kcal`}
            </span>
          </div>

          <div className="pt-3 border-t border-[var(--border)]/15">
            <p className="text-[10px] text-[var(--muted-foreground)] font-medium uppercase tracking-wider mb-2">
              Daily Macro Targets
            </p>
            <div className="grid grid-cols-3 gap-3">
              {macroFields.map((macro) => (
                <div key={macro.field}>
                  <label
                    htmlFor={macro.field}
                    className="text-xs block mb-1"
                    style={{ color: macro.color }}
                  >
                    {macro.label}
                  </label>
                  <div className="relative">
                    <input
                      id={macro.field}
                      type="number"
                      inputMode="numeric"
                      enterKeyHint="done"
                      min="0"
                      placeholder="0"
                      value={draft[macro.field]}
                      onChange={(event) => setField(macro.field, event.target.value)}
                      disabled={busy}
                      className="glass-input w-full min-h-12 pl-2.5 pr-6 text-sm text-[var(--foreground)] tabular-nums"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[var(--muted-foreground)]"
                    >
                      g
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}

export default function NutritionTargetsSheet({ open, ...rest }: NutritionTargetsSheetProps) {
  if (!open) return null;
  return <NutritionTargetsSheetBody {...rest} />;
}
