import { useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import BottomSheet from "@/components/BottomSheet";
import { nutritionApi } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { MealType, NutritionItem, NutritionRow } from "@/types";
import {
    MEALS,
    formatDayPillLabel,
    formatFullDateLabel,
    formatTargetLabel,
    getRecentSourceDates,
    normalizeFoodName,
    rowToNutritionItem,
    todayYMD,
    type MealCopyConfig,
} from "../copy-helpers";

interface CopyFromRecentSheetProps {
    open: boolean;
    selectedDate: string;
    loggedDates: string[];
    mealCopy?: MealCopyConfig | null;
    /** Source-day rows used to pre-check the chosen meal in meal-copy mode. */
    mealCopySeedRows?: NutritionRow[];
    onClose: () => void;
    onConfirmCopy: (targetDate: string, items: NutritionItem[]) => Promise<void>;
}

interface SelectedEntry {
    row: NutritionRow;
    sourceDate: string;
}

const PILL_STYLE = {
    flex: "0 0 auto",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "8px 12px",
    borderRadius: 999,
    fontSize: 13,
    fontWeight: 600,
    whiteSpace: "nowrap",
    cursor: "pointer",
} as const;

const ROW_STYLE = {
    minHeight: 48,
    padding: "8px 10px",
    borderRadius: 10,
    display: "flex",
    alignItems: "center",
    gap: 10,
    cursor: "pointer",
    border: "1px solid transparent",
} as const;

export default function CopyFromRecentSheet({
    open,
    selectedDate,
    loggedDates,
    mealCopy = null,
    mealCopySeedRows = [],
    onClose,
    onConfirmCopy,
}: CopyFromRecentSheetProps) {
    const today = todayYMD();
    const targetDate = mealCopy ? today : selectedDate;
    const dayDates = mealCopy ? [mealCopy.sourceDate] : getRecentSourceDates(loggedDates, selectedDate, 7);

    const [activeDate, setActiveDate] = useState<string | null>(
        mealCopy ? mealCopy.sourceDate : dayDates[0] ?? null,
    );
    const activeSourceDate = activeDate && dayDates.includes(activeDate)
        ? activeDate
        : dayDates[0] ?? null;

    const [selected, setSelected] = useState<Map<number, SelectedEntry>>(() => {
        if (!mealCopy) return new Map();
        const prechecked = mealCopySeedRows.filter((item) => item.meal === mealCopy.meal);
        return new Map(prechecked.map((row) => [row.id, { row, sourceDate: mealCopy.sourceDate }]));
    });
    const [targetMeal, setTargetMeal] = useState<MealType | "">("");
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const targetMealId = useId();
    const submittingRef = useRef(false);

    // Only the active source day is fetched; React Query caches each day for 5 min,
    // so switching tabs reuses cache instead of firing a request per tab.
    const {
        data: sourceItems = [],
        isLoading: sourceLoading,
        isError: sourceError,
    } = useQuery({
        queryKey: queryKeys.nutrition.byDate(activeSourceDate ?? ""),
        queryFn: async () => {
            if (!activeSourceDate) throw new Error("No source date to load");
            const res = await nutritionApi.getByDate(activeSourceDate);
            if (!res.success) throw new Error(res.error ?? "Failed to load food log");
            return res.data ?? [];
        },
        enabled: open && Boolean(activeSourceDate),
        staleTime: 5 * 60 * 1000,
    });

    const { data: targetItems = [] } = useQuery({
        queryKey: queryKeys.nutrition.byDate(targetDate),
        queryFn: async () => {
            const res = await nutritionApi.getByDate(targetDate);
            return res.success && res.data ? res.data : [];
        },
        enabled: open && dayDates.length > 0,
        staleTime: 5 * 60 * 1000,
    });

    const toggleRow = (row: NutritionRow) => {
        if (!activeSourceDate) return;
        setSelected((prev) => {
            const next = new Map(prev);
            if (next.has(row.id)) next.delete(row.id);
            else next.set(row.id, { row, sourceDate: activeSourceDate });
            return next;
        });
    };

    const toggleMeal = (items: NutritionRow[]) => {
        if (!activeSourceDate) return;
        setSelected((prev) => {
            const next = new Map(prev);
            const allSelected = items.every((item) => next.has(item.id));
            if (allSelected) {
                items.forEach((item) => next.delete(item.id));
            } else {
                items.forEach((item) => {
                    if (!next.has(item.id)) {
                        next.set(item.id, { row: item, sourceDate: activeSourceDate });
                    }
                });
            }
            return next;
        });
    };

    const selectedEntries = Array.from(selected.values());
    const selectedCount = selectedEntries.length;
    const totalKcal = Math.round(selectedEntries.reduce((sum, entry) => sum + entry.row.calories, 0));
    const countForDate = (date: string) =>
        selectedEntries.filter((entry) => entry.sourceDate === date).length;

    const targetFoodNames = new Set(targetItems.map((item) => normalizeFoodName(item.food_name)));
    const alreadyLoggedLabel = targetDate === today ? "Already logged today" : "Already logged";
    const targetLabel = formatTargetLabel(targetDate);

    const orderedMeals = mealCopy
        ? [...MEALS.filter((meal) => meal.id === mealCopy.meal), ...MEALS.filter((meal) => meal.id !== mealCopy.meal)]
        : MEALS;
    const grouped = orderedMeals
        .map((meal) => ({
            ...meal,
            items: sourceItems.filter((item) => item.meal === meal.id),
        }))
        .filter((group) => group.items.length > 0);

    const handleConfirm = async () => {
        if (submittingRef.current || selectedCount === 0) return;
        submittingRef.current = true;
        setSubmitError(null);
        setSubmitting(true);
        let succeeded = false;
        try {
            const items = selectedEntries.map(({ row }) =>
                rowToNutritionItem(row, targetMeal || undefined),
            );
            await onConfirmCopy(targetDate, items);
            succeeded = true;
        } catch (err) {
            setSubmitError(err instanceof Error ? err.message : "Failed to copy items");
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
        if (succeeded) onClose();
    };

    const title = mealCopy ? `Copy ${mealCopy.meal}` : "Copy from recent";
    const subtitle = mealCopy
        ? `${formatDayPillLabel(mealCopy.sourceDate)} → ${targetLabel}`
        : `Copy onto ${targetLabel}`;

    const footer = dayDates.length > 0 ? (
        <div style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <label htmlFor={targetMealId} style={{ fontSize: 12, fontWeight: 600, color: "var(--muted-foreground)" }}>
                        Meal:
                    </label>
                    <select
                        id={targetMealId}
                        aria-label="Target meal"
                        value={targetMeal}
                        onChange={(e) => setTargetMeal(e.target.value as MealType | "")}
                        style={{
                            padding: "7px 10px",
                            borderRadius: 9,
                            border: "1px solid var(--border)",
                            background: "var(--color-surface-200)",
                            color: "var(--foreground)",
                            fontSize: 13,
                            fontWeight: 600,
                        }}
                    >
                        <option value="">Keep original</option>
                        {MEALS.map((meal) => (
                            <option key={meal.id} value={meal.id}>{meal.id}</option>
                        ))}
                    </select>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--foreground)", fontVariantNumeric: "tabular-nums" }}>
                    {selectedCount} selected · {totalKcal} kcal
                </span>
            </div>
            {submitError && (
                <div role="alert" style={{ padding: "8px 10px", borderRadius: 9, fontSize: 12, background: "oklch(0.55 0.2 25 / 0.12)", border: "1px solid oklch(0.55 0.2 25 / 0.35)", color: "oklch(0.8 0.12 25)" }}>
                    {submitError}
                </div>
            )}
            <button
                type="button"
                className="nut-tap"
                disabled={selectedCount === 0 || submitting}
                onClick={() => { void handleConfirm(); }}
                style={{
                    width: "100%",
                    minHeight: 48,
                    borderRadius: 12,
                    border: "none",
                    background: "var(--color-accent-500)",
                    color: "oklch(0.13 0.01 260)",
                    fontWeight: 700,
                    fontSize: 15,
                    cursor: selectedCount === 0 || submitting ? "not-allowed" : "pointer",
                    opacity: selectedCount === 0 || submitting ? 0.5 : 1,
                }}
            >
                {submitting
                    ? "Copying…"
                    : `Copy ${selectedCount} ${selectedCount === 1 ? "item" : "items"} to ${targetLabel}`}
            </button>
        </div>
    ) : undefined;

    return (
        <BottomSheet
            open={open}
            onClose={onClose}
            title={title}
            subtitle={subtitle}
            titleIcon="📋"
            ariaLabel={mealCopy ? `Copy ${mealCopy.meal} meal` : "Copy from recent"}
            maxWidthClass="max-w-[520px]"
            footer={footer}
        >
            {dayDates.length === 0 ? (
                <div style={{ padding: "24px 8px", textAlign: "center", color: "var(--muted-foreground)", fontSize: 13, lineHeight: 1.6 }}>
                    No earlier logged days to copy from yet.
                    <br />
                    Log a meal on a previous day and it will appear here.
                </div>
            ) : (
                <div>
                    {!mealCopy && (
                        <div
                            role="group"
                            aria-label="Recent logged days"
                            style={{
                                display: "flex",
                                gap: 6,
                                overflowX: "auto",
                                paddingBottom: 6,
                                marginBottom: 12,
                            }}
                        >
                            {dayDates.map((date) => {
                                const active = date === activeSourceDate;
                                const count = countForDate(date);
                                const pillLabel = formatDayPillLabel(date);
                                const pillAriaLabel = `${pillLabel}, ${formatFullDateLabel(date)}${count > 0 ? `, ${count} selected` : ""}`;
                                return (
                                    <button
                                        key={date}
                                        type="button"
                                        className="nut-tap"
                                        aria-pressed={active}
                                        aria-label={pillAriaLabel}
                                        onClick={() => setActiveDate(date)}
                                        style={{
                                            ...PILL_STYLE,
                                            border: `1px solid ${active ? "oklch(0.72 0.19 160 / 0.45)" : "var(--border)"}`,
                                            background: active ? "oklch(0.72 0.19 160 / 0.14)" : "oklch(1 0 0 / 0.03)",
                                            color: active ? "var(--color-accent-400)" : "var(--muted-foreground)",
                                        }}
                                    >
                                        {pillLabel}
                                        {count > 0 && (
                                            <span
                                                aria-hidden="true"
                                                style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    gap: 2,
                                                    padding: "1px 6px",
                                                    borderRadius: 999,
                                                    background: "oklch(0.72 0.19 160 / 0.18)",
                                                    color: "var(--color-accent-400)",
                                                    fontSize: 11,
                                                    fontWeight: 700,
                                                    fontVariantNumeric: "tabular-nums",
                                                }}
                                            >
                                                {count}✓
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {sourceLoading ? (
                        <div style={{ padding: "20px 4px", fontSize: 13, color: "var(--muted-foreground)" }}>Loading…</div>
                    ) : sourceError ? (
                        <div role="alert" style={{ padding: "16px 8px", fontSize: 13, color: "oklch(0.8 0.12 25)" }}>
                            Couldn't load this day's food log.
                        </div>
                    ) : grouped.length === 0 ? (
                        <div style={{ padding: "20px 4px", fontSize: 13, color: "var(--muted-foreground)" }}>
                            Nothing logged on this day.
                        </div>
                    ) : (
                        <div style={{ display: "grid", gap: 16 }}>
                            {grouped.map((group) => {
                                const groupSelected = group.items.filter((item) => selected.has(item.id)).length;
                                const allSelected = groupSelected === group.items.length;
                                return (
                                    <section key={group.id} aria-label={`${group.id} items`} style={{ display: "grid", gap: 4 }}>
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                            <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 13, fontWeight: 700, color: "var(--foreground)" }}>
                                                <span aria-hidden="true">{group.emoji}</span>
                                                <span>{group.id}</span>
                                                <span style={{ fontWeight: 500, color: "var(--muted-foreground)", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
                                                    · {groupSelected}/{group.items.length} selected
                                                </span>
                                            </h3>
                                            <button
                                                type="button"
                                                className="nut-tap"
                                                onClick={() => toggleMeal(group.items)}
                                                aria-label={`${allSelected ? "Deselect all" : "Select all"} ${group.id} items`}
                                                style={{
                                                    padding: "6px 10px",
                                                    borderRadius: 8,
                                                    border: "1px solid var(--border)",
                                                    background: "oklch(1 0 0 / 0.03)",
                                                    color: "var(--color-accent-400)",
                                                    fontSize: 12,
                                                    fontWeight: 700,
                                                    cursor: "pointer",
                                                    whiteSpace: "nowrap",
                                                }}
                                            >
                                                {allSelected ? "Deselect all" : "Select all"}
                                            </button>
                                        </div>
                                        <div style={{ display: "grid", gap: 4 }}>
                                            {group.items.map((row) => {
                                                const checked = selected.has(row.id);
                                                const alreadyLogged = targetFoodNames.has(normalizeFoodName(row.food_name));
                                                return (
                                                    <label
                                                        key={row.id}
                                                        style={{
                                                            ...ROW_STYLE,
                                                            border: `1px solid ${checked ? "oklch(0.72 0.19 160 / 0.35)" : "var(--border)"}`,
                                                            background: checked ? "oklch(0.72 0.19 160 / 0.08)" : "oklch(1 0 0 / 0.02)",
                                                        }}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => toggleRow(row)}
                                                            style={{
                                                                width: 18,
                                                                height: 18,
                                                                flexShrink: 0,
                                                                accentColor: "var(--color-accent-400)",
                                                            }}
                                                        />
                                                        <span style={{ minWidth: 0, flex: 1 }}>
                                                            <span style={{ display: "block", fontSize: 14, fontWeight: 500, color: "var(--foreground)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                                                {row.food_name}
                                                            </span>
                                                            <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                                                                <span style={{ fontSize: 12, color: "var(--muted-foreground)", fontVariantNumeric: "tabular-nums" }}>
                                                                    {Math.round(row.calories)} kcal
                                                                </span>
                                                                {alreadyLogged && (
                                                                    <span style={{ fontSize: 11, fontWeight: 600, color: "var(--color-glow-cyan)" }}>
                                                                        {alreadyLoggedLabel}
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </span>
                                                        {checked && (
                                                            <Check size={16} aria-hidden="true" style={{ color: "var(--color-accent-400)", flexShrink: 0 }} />
                                                        )}
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </section>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </BottomSheet>
    );
}
