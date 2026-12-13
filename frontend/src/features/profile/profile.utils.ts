import { fromYMD } from "@/lib/date-utils";

/** WHO BMI categories, from the lowest bracket up. */
export type BmiCategory = "Underweight" | "Normal" | "Overweight" | "Obese";

export interface BmiResult {
    bmi: number;
    /** null while weight or height is still unknown (BMI 0). */
    label: BmiCategory | null;
}

/**
 * Shared macro tokens — the donut, its legend and the macro inputs all read the
 * same palette so a nutrient keeps one colour across the page and its sheet.
 */
export const MACRO_COLORS = {
    protein: "oklch(0.72 0.19 160)",
    carbs: "oklch(0.65 0.22 55)",
    fat: "oklch(0.65 0.2 330)",
} as const;

/**
 * Calculate BMI from weight (kg) and height (cm), rounded to 1 decimal.
 * File-private: `calculateBmi` is the one public entry point.
 */
function calculateBMI(weightKg: number, heightCm: number): number {
    if (heightCm <= 0 || weightKg <= 0) return 0;
    return Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
}

/**
 * BMI category for a computed BMI; null when BMI is unknown.
 * File-private: `calculateBmi` is the one public entry point.
 */
function getBmiCategory(bmi: number): BmiCategory | null {
    if (bmi === 0) return null;
    if (bmi < 18.5) return "Underweight";
    if (bmi < 25) return "Normal";
    if (bmi < 30) return "Overweight";
    return "Obese";
}

/**
 * BMI + category from raw inputs — the one rounding/threshold source shared by
 * the Bento tile and the Height sheet's live preview.
 */
export function calculateBmi(weightKg: number, heightCm: number): BmiResult {
    const bmi = calculateBMI(weightKg, heightCm);
    return { bmi, label: getBmiCategory(bmi) };
}

/**
 * Inline style for the BMI category pill — one palette for the Bento tile and
 * the Height sheet's live preview.
 */
export function getBMIBadgeStyle(label: BmiCategory): { background: string; color: string } {
    if (label === "Normal") {
        return { background: "oklch(0.65 0.22 160 / 0.12)", color: "oklch(0.72 0.19 160)" };
    }
    if (label === "Underweight" || label === "Overweight") {
        return { background: "oklch(0.65 0.22 55 / 0.12)", color: "oklch(0.65 0.22 55)" };
    }
    return { background: "oklch(0.55 0.2 25 / 0.12)", color: "oklch(0.65 0.2 25)" };
}

/**
 * Inline style for the calorie surplus/deficit badge: surplus cyan, deficit
 * amber, unknown muted. Shared by the Bento calorie tile and the Nutrition
 * Targets sheet so the same number never reads as two different colours.
 */
export function getCalorieBalanceStyle(delta: number | null): { background: string; color: string } {
    if (delta === null) return { background: "transparent", color: "var(--muted-foreground)" };
    return delta >= 0
        ? { background: "oklch(0.7 0.18 195 / 0.12)", color: "oklch(0.7 0.18 195)" }
        : { background: "oklch(0.65 0.22 55 / 0.12)", color: "oklch(0.65 0.22 55)" };
}

/**
 * Timezone-safe short date ("Dec 12") from a stored "YYYY-MM-DD" value.
 */
export function formatShortDate(ymd: string): string {
    return fromYMD(ymd).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
