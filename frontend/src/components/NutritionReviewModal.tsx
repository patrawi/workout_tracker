import { useState, useCallback, useMemo } from "react";
import BottomSheet from "@/components/BottomSheet";
import { SHEET_CANCEL_BTN_CLASS } from "@/lib/sheet-styles";
import type { NutritionItem } from "../types";

interface NutritionReviewModalProps {
    items: NutritionItem[];
    onConfirm: (items: NutritionItem[]) => Promise<void>;
    onCancel: () => void;
    isSubmitting: boolean;
}

const MEAL_ORDER = ["Breakfast", "Lunch", "Dinner", "Snack"];

function computeCalories(p: number, c: number, f: number, a: number): number {
    return Math.round((p * 4 + c * 4 + f * 9 + a * 7) * 10) / 10;
}

/**
 * Human-in-the-loop review of the AI's nutrition parse: a draggable bottom
 * sheet on phones, centered glass modal on desktop. Macros stay editable and
 * the sticky CTA confirms the whole batch.
 */
export default function NutritionReviewModal({
    items: initialItems,
    onConfirm,
    onCancel,
    isSubmitting,
}: NutritionReviewModalProps) {
    const [items, setItems] = useState<NutritionItem[]>(initialItems);

    const updateItem = useCallback(
        (index: number, field: keyof NutritionItem, value: string | number | boolean) => {
            setItems((prev) => {
                const copy = [...prev];
                const updated = { ...copy[index], [field]: value };

                // Auto-recompute calories when macros change
                if (field === "protein" || field === "carbs" || field === "fat" || field === "alcohol") {
                    updated.calories = computeCalories(
                        field === "protein" ? (value as number) : updated.protein,
                        field === "carbs" ? (value as number) : updated.carbs,
                        field === "fat" ? (value as number) : updated.fat,
                        field === "alcohol" ? (value as number) : updated.alcohol,
                    );
                }

                // Editing the amount re-scales macros from the matched catalog basis,
                // so correcting "1 slice" → "38 g" updates the numbers live.
                if (field === "amount" && updated.catalog && updated.catalog.per_amount > 0) {
                    const scale = (value as number) / updated.catalog.per_amount;
                    updated.protein = Math.round(updated.catalog.protein * scale * 10) / 10;
                    updated.carbs = Math.round(updated.catalog.carbs * scale * 10) / 10;
                    updated.fat = Math.round(updated.catalog.fat * scale * 10) / 10;
                    updated.alcohol = Math.round((updated.catalog.alcohol ?? 0) * scale * 10) / 10;
                    updated.calories = computeCalories(updated.protein, updated.carbs, updated.fat, updated.alcohol);
                }

                copy[index] = updated;
                return copy;
            });
        },
        [],
    );

    const removeItem = useCallback((index: number) => {
        setItems((prev) => prev.filter((_, i) => i !== index));
    }, []);

    const handleConfirm = useCallback(() => {
        if (items.length === 0 || isSubmitting) return;
        onConfirm(items);
    }, [items, isSubmitting, onConfirm]);

    // Group items by meal — memoized
    const grouped = useMemo(
        () =>
            MEAL_ORDER.map((meal) => ({
                meal,
                items: items
                    .map((item, originalIndex) => ({ item, originalIndex }))
                    .filter(({ item }) => item.meal === meal),
            })).filter((g) => g.items.length > 0),
        [items],
    );

    // Totals — single pass, memoized
    const totals = useMemo(() => {
        let totalProtein = 0;
        let totalCarbs = 0;
        let totalFat = 0;
        let totalAlcohol = 0;
        let totalCalories = 0;
        for (const i of items) {
            totalProtein += i.protein;
            totalCarbs += i.carbs;
            totalFat += i.fat;
            totalAlcohol += i.alcohol;
            totalCalories += i.calories;
        }
        return { totalProtein, totalCarbs, totalFat, totalAlcohol, totalCalories };
    }, [items]);
    const { totalProtein, totalCarbs, totalFat, totalAlcohol, totalCalories } = totals;

    const mealIcon: Record<string, string> = {
        Breakfast: "B",
        Lunch: "L",
        Dinner: "D",
        Snack: "S",
    };

    return (
        <BottomSheet
            open
            onClose={onCancel}
            title="Review Parsed Nutrition"
            titleIcon="🍽️"
            subtitle={`${items.length} ${items.length === 1 ? "item" : "items"} parsed — edit macros before saving`}
            ariaLabel="Review parsed nutrition"
            maxWidthClass="max-w-2xl"
            footer={(dismiss) => (
                <div className="flex items-center justify-end gap-3">
                    <button
                        type="button"
                        onClick={dismiss}
                        className={`inline-flex ${SHEET_CANCEL_BTN_CLASS}`}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={items.length === 0 || isSubmitting}
                        className="btn-primary min-h-12 text-sm inline-flex items-center justify-center gap-2"
                    >
                        {isSubmitting ? (
                            <>
                                <span
                                    className="inline-block w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full"
                                    style={{ animation: "spin 0.6s linear infinite" }}
                                    aria-hidden="true"
                                />
                                Saving…
                            </>
                        ) : (
                            <>Confirm &amp; Save ({items.length})</>
                        )}
                    </button>
                </div>
            )}
        >
            {/* Quick totals bar */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-4 text-xs">
                <span className="text-emerald-400 font-medium">P: {totalProtein.toFixed(1)}g</span>
                <span className="text-amber-400 font-medium">C: {totalCarbs.toFixed(1)}g</span>
                <span className="text-rose-400 font-medium">F: {totalFat.toFixed(1)}g</span>
                <span className="text-sky-400 font-medium">A: {totalAlcohol.toFixed(1)}g</span>
                <span className="text-[var(--color-surface-400)]" aria-hidden="true">|</span>
                <span className="text-[var(--foreground)] font-semibold">
                    {totalCalories.toFixed(0)} kcal
                </span>
            </div>

            <div className="space-y-5">
                {grouped.map(({ meal, items: mealItems }) => (
                    <div key={meal}>
                        {/* Meal header */}
                        <div className="flex items-center gap-2 mb-3">
                            <span className="text-xs font-bold text-[var(--muted-foreground)] bg-white/5 rounded-md w-5 h-5 grid place-items-center">
                                {mealIcon[meal]}
                            </span>
                            <h3 className="text-sm font-semibold text-[var(--foreground)] uppercase tracking-wider">
                                {meal}
                            </h3>
                            <div className="flex-1 h-px bg-surface-300/20" />
                        </div>

                        <div className="space-y-2">
                            {mealItems.map(({ item, originalIndex }) => (
                                <div
                                    key={originalIndex}
                                    className={`rounded-xl bg-surface-100/50 border p-4 transition-colors overflow-hidden ${
                                        item.uncertain
                                            ? "border-amber-500/50"
                                            : item.unit_mismatch || item.has_missing_macros
                                              ? "border-amber-500/30"
                                              : "border-surface-300/20"
                                    }`}
                                >
                                    {/* Food name, amount, meal, remove */}
                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 mb-3">
                                        <div className="flex items-center gap-2 min-w-0 sm:flex-1">
                                            {(item.uncertain || item.unit_mismatch || item.has_missing_macros) && (
                                                <span
                                                    className="text-amber-400 text-xs shrink-0"
                                                    title={
                                                        item.uncertain
                                                            ? "No confident catalog match — verify"
                                                            : item.unit_mismatch
                                                              ? "Unit differs from catalog — verify amount"
                                                              : "Macros missing — verify"
                                                    }
                                                >
                                                    ⚠️
                                                </span>
                                            )}
                                            <input
                                                type="text"
                                                value={item.food_name}
                                                onChange={(e) =>
                                                    updateItem(originalIndex, "food_name", e.target.value)
                                                }
                                                className="glass-input flex-1 min-w-0 px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] font-medium"
                                                aria-label={`Food name for item ${originalIndex + 1}`}
                                            />
                                        </div>
                                        <div className="flex items-center gap-2 min-w-0">
                                            <input
                                                type="number"
                                                inputMode="decimal"
                                                min={0}
                                                step="any"
                                                value={item.amount}
                                                onChange={(e) =>
                                                    updateItem(originalIndex, "amount", Number(e.target.value))
                                                }
                                                className="glass-input w-20 shrink-0 px-2 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums text-right"
                                                aria-label={`Amount for item ${originalIndex + 1}`}
                                            />
                                            <select
                                                value={item.meal}
                                                onChange={(e) => updateItem(originalIndex, "meal", e.target.value)}
                                                aria-label={`Meal for item ${originalIndex + 1}`}
                                                className="glass-input flex-1 min-w-0 px-2 min-h-11 text-base sm:text-sm text-[var(--foreground)] bg-transparent"
                                            >
                                                {MEAL_ORDER.map((m) => (
                                                    <option key={m} value={m}>
                                                        {m}
                                                    </option>
                                                ))}
                                            </select>
                                            <button
                                                type="button"
                                                onClick={() => removeItem(originalIndex)}
                                                className="shrink-0 min-h-11 min-w-11 px-2.5 rounded-lg text-xs text-red-400/60 hover:text-red-400 transition-colors hover:bg-red-500/10"
                                                aria-label={`Remove item ${originalIndex + 1}`}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </div>

                                    {/* Catalog match caption */}
                                    {item.uncertain ? (
                                        <p className="text-[11px] text-amber-400/90 mb-2">
                                            No confident catalog match
                                            {item.matched_food_name ? ` — nearest: ${item.matched_food_name}` : ""}. Verify macros.
                                        </p>
                                    ) : item.unit_mismatch && item.matched_food_name ? (
                                        <p className="text-[11px] text-amber-400/90 mb-2">
                                            ✓ From catalog: {item.matched_food_name} — logged {item.amount}{item.unit}
                                            {item.catalog ? `, catalog per ${item.catalog.per_amount}${item.catalog.per_unit}` : ""}. Verify amount.
                                        </p>
                                    ) : item.matched_food_name ? (
                                        <p className="text-[11px] text-emerald-400/80 mb-2">
                                            ✓ From catalog: {item.matched_food_name}
                                        </p>
                                    ) : null}

                                    {/* Macros grid */}
                                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                        <div className="min-w-0">
                                            <label className="text-xs text-emerald-400/70 block mb-1">
                                                Protein (g)
                                            </label>
                                            <input
                                                type="number"
                                                value={item.protein}
                                                onChange={(e) =>
                                                    updateItem(originalIndex, "protein", Number(e.target.value))
                                                }
                                                className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                                                step="0.1"
                                                min="0"
                                                inputMode="decimal"
                                                aria-label={`Protein for item ${originalIndex + 1}`}
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <label className="text-xs text-amber-400/70 block mb-1">
                                                Carbs (g)
                                            </label>
                                            <input
                                                type="number"
                                                value={item.carbs}
                                                onChange={(e) =>
                                                    updateItem(originalIndex, "carbs", Number(e.target.value))
                                                }
                                                className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                                                step="0.1"
                                                min="0"
                                                inputMode="decimal"
                                                aria-label={`Carbs for item ${originalIndex + 1}`}
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <label className="text-xs text-rose-400/70 block mb-1">
                                                Fat (g)
                                            </label>
                                            <input
                                                type="number"
                                                value={item.fat}
                                                onChange={(e) =>
                                                    updateItem(originalIndex, "fat", Number(e.target.value))
                                                }
                                                className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                                                step="0.1"
                                                min="0"
                                                inputMode="decimal"
                                                aria-label={`Fat for item ${originalIndex + 1}`}
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <label className="text-xs text-sky-400/70 block mb-1">
                                                Alcohol (g)
                                            </label>
                                            <input
                                                type="number"
                                                value={item.alcohol}
                                                onChange={(e) =>
                                                    updateItem(originalIndex, "alcohol", Number(e.target.value))
                                                }
                                                className="glass-input w-full px-3 min-h-11 text-base sm:text-sm text-[var(--foreground)] tabular-nums"
                                                step="0.1"
                                                min="0"
                                                inputMode="decimal"
                                                aria-label={`Alcohol for item ${originalIndex + 1}`}
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <label className="text-xs text-[var(--muted-foreground)] block mb-1">
                                                Calories
                                            </label>
                                            <div className="glass-input w-full px-3 min-h-11 flex items-center text-base sm:text-sm text-[var(--muted-foreground)] tabular-nums opacity-60">
                                                {item.calories.toFixed(0)}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}

                {items.length === 0 && (
                    <div className="text-center py-8 text-[var(--muted-foreground)]">
                        All items removed. Close this sheet to go back.
                    </div>
                )}
            </div>
        </BottomSheet>
    );
}
