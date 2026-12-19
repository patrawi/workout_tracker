import { formatFullDate, fromYMD, getLocalDateStr, toYMD } from "@/lib/date-utils";
import type { MealType, NutritionItem, NutritionRow } from "@/types";

export { formatFullDate, fromYMD, getLocalDateStr, toYMD };

export const MEALS: { id: MealType; emoji: string }[] = [
    { id: "Breakfast", emoji: "🍳" },
    { id: "Lunch", emoji: "🥗" },
    { id: "Dinner", emoji: "🍽️" },
    { id: "Snack", emoji: "🥨" },
];

export const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ——— Date helpers (YYYY-MM-DD strings, local timezone) ———
export const todayYMD = () => getLocalDateStr();

export const shiftYMD = (s: string, days: number) => {
    const d = fromYMD(s);
    d.setDate(d.getDate() + days);
    return toYMD(d);
};

export const formatShortDate = (ymd: string) => {
    const d = fromYMD(ymd);
    return `${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()}`;
};

export const formatFullDateLabel = formatFullDate;

/** Pill label: Today / Yesterday when close to now, otherwise short weekday + day. */
export const formatDayPillLabel = (ymd: string) => {
    const today = todayYMD();
    if (ymd === today) return "Today";
    if (ymd === shiftYMD(today, -1)) return "Yesterday";
    return formatShortDate(ymd);
};

/** Destination label used in CTAs and toasts: Today or short weekday + day. */
export const formatTargetLabel = (ymd: string) =>
    ymd === todayYMD() ? "Today" : formatShortDate(ymd);

export const normalizeFoodName = (name: string) => name.trim().toLowerCase();

/** Logged dates strictly before `beforeDate`, most recent first, capped at `limit`. */
export const getRecentSourceDates = (loggedDates: string[], beforeDate: string, limit = 7) =>
    Array.from(new Set(loggedDates))
        .filter((d) => d < beforeDate)
        .sort((a, b) => b.localeCompare(a))
        .slice(0, limit);

export interface MealCopyConfig {
    meal: MealType;
    sourceDate: string;
}

/** Exact macro clone with a serving amount — no AI re-parse or edit step. */
export const rowToNutritionItem = (row: NutritionRow, mealOverride?: MealType): NutritionItem => ({
    food_name: row.food_name,
    meal: mealOverride ?? row.meal,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    alcohol: row.alcohol,
    calories: row.calories,
    amount: 1,
    unit: "serving",
    has_missing_macros: false,
});
