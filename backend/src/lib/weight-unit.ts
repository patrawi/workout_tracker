// src/lib/weight-unit.ts

export const LB_TO_KG = 0.45359237;
export const KG_TO_LB = 1 / LB_TO_KG;

export type WeightUnit = "kg" | "lb";

const LB_UNITS = new Set(["lb", "lbs", "lb.", "lbs.", "pound", "pounds", "ปอนด์"]);

/**
 * Normalize a raw unit label from AI output or user input into "kg" or "lb".
 * Defaults to "kg" when missing or unrecognized.
 */
export function normalizeWeightUnit(raw: unknown): WeightUnit {
  if (typeof raw !== "string") return "kg";
  const cleaned = raw.trim().toLowerCase();
  return LB_UNITS.has(cleaned) ? "lb" : "kg";
}

/**
 * Convert pounds to canonical kilograms (rounded to 2 decimal places so common
 * gym weights round-trip cleanly back to lb, e.g. 10 lb -> 4.54 kg -> 10 lb).
 */
export function lbToKg(lb: number): number {
  if (!Number.isFinite(lb) || lb <= 0) return 0;
  return Math.round(lb * LB_TO_KG * 100) / 100;
}

/**
 * Convert kilograms to pounds (rounded to 1 decimal place).
 */
export function kgToLb(kg: number): number {
  if (!Number.isFinite(kg) || kg <= 0) return 0;
  return Math.round(kg * KG_TO_LB * 10) / 10;
}
