export const LB_TO_KG = 0.45359237;
export const KG_TO_LB = 1 / LB_TO_KG;

export type WeightUnit = "kg" | "lb";

export interface WeightMention {
    rawValue: number;
    sourceUnit: WeightUnit;
    convertedValue: number;
    targetUnit: WeightUnit;
}

/**
 * Convert pounds to canonical kilograms (2 decimal places so standard gym lb
 * increments round-trip cleanly back to lb, e.g. 10 lb -> 4.54 kg -> 10 lb).
 */
export function lbToKg(lb: number): number {
    if (!Number.isFinite(lb) || lb <= 0) return 0;
    return Math.round(lb * LB_TO_KG * 100) / 100;
}

/**
 * Convert kilograms to pounds (1 decimal place).
 */
export function kgToLb(kg: number): number {
    if (!Number.isFinite(kg) || kg <= 0) return 0;
    return Math.round(kg * KG_TO_LB * 10) / 10;
}

/**
 * Format a numeric weight without trailing zeroes (e.g. 10.0 -> "10", 4.54 -> "4.54").
 */
export function formatWeightNum(value: number, maxDecimals = 2): string {
    if (!Number.isFinite(value)) return "0";
    const factor = 10 ** maxDecimals;
    const rounded = Math.round(value * factor) / factor;
    return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** Format a canonical kg value with both units, e.g. "4.54 kg (10 lb)". */
export function formatDualWeight(kg: number): string {
    if (!Number.isFinite(kg) || kg <= 0) return "0 kg";
    return `${formatWeightNum(kg, 2)} kg (${formatWeightNum(kgToLb(kg), 1)} lb)`;
}

const DECIMAL_DRAFT_RE = /^\d*(?:[.,]\d*)?$/;

/**
 * True when raw is a valid in-progress decimal draft (digits with at most one
 * "." or "," separator). Rejects letters, signs, and multiple separators.
 */
export function isDecimalDraft(raw: string): boolean {
    return DECIMAL_DRAFT_RE.test(raw);
}

/**
 * Parse a user-typed decimal string (allows digits and a single "." or ",").
 * Returns null when empty or invalid.
 */
export function parseDecimalInput(raw: string): number | null {
    const normalized = raw.trim().replace(",", ".");
    if (!normalized) return null;
    if (!/^\d*\.?\d*$/.test(normalized) || normalized === ".") return null;
    const num = Number(normalized);
    return Number.isFinite(num) && num >= 0 ? num : null;
}

const LB_TOKEN_RE = /^(?:lbs?|pounds?|ปอนด์)$/i;

/**
 * Extract explicit weight mentions (e.g. "10lbx12 @8", "100 lbs", "25 ปอนด์", "60kg")
 * from free-text workout input for live inline conversion preview.
 */
export function extractWeightMentions(text: string, limit = 6): WeightMention[] {
    if (!text) return [];
    const regex =
        /(?<![A-Za-z0-9_.])(\d+(?:[.,]\d+)?)\s*(?:(lbs?|pounds?|kgs?)(?=$|[^A-Za-z]|[xX](?=\d))|(ปอนด์|กิโลกรัม|กิโล|กก\.?))/giu;
    const seen = new Set<string>();
    const results: WeightMention[] = [];

    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
        const rawValue = Number(match[1].replace(",", "."));
        const token = match[2] ?? match[3];
        if (!Number.isFinite(rawValue) || rawValue <= 0 || !token) continue;

        const sourceUnit: WeightUnit = LB_TOKEN_RE.test(token) ? "lb" : "kg";
        const key = `${sourceUnit}:${rawValue}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const targetUnit: WeightUnit = sourceUnit === "lb" ? "kg" : "lb";
        const convertedValue = sourceUnit === "lb" ? lbToKg(rawValue) : kgToLb(rawValue);
        results.push({ rawValue, sourceUnit, convertedValue, targetUnit });

        if (results.length >= limit) break;
    }

    return results;
}
