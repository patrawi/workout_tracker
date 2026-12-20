import { describe, expect, test } from "bun:test";
import { kgToLb, lbToKg, normalizeWeightUnit } from "../../../src/lib/weight-unit";

describe("normalizeWeightUnit", () => {
  test("maps pound spellings in English and Thai to lb", () => {
    for (const raw of ["lb", "LB", "lbs", "LBS", "lb.", "lbs.", "pound", "Pounds", "ปอนด์", "  lbs  "]) {
      expect(normalizeWeightUnit(raw)).toBe("lb");
    }
  });

  test("defaults to kg for kg spellings and missing or unknown values", () => {
    for (const raw of ["kg", "KG", "kgs", "กิโล", "", null, undefined, 42, "stone"]) {
      expect(normalizeWeightUnit(raw)).toBe("kg");
    }
  });
});

describe("lbToKg & kgToLb", () => {
  test("converts common gym pound weights accurately to kg", () => {
    expect(lbToKg(10)).toBe(4.54);
    expect(lbToKg(25)).toBe(11.34);
    expect(lbToKg(45)).toBe(20.41);
    expect(lbToKg(100)).toBe(45.36);
    expect(lbToKg(135)).toBe(61.23);
  });

  test("round-trips standard gym pound increments cleanly", () => {
    for (const lb of [5, 10, 12.5, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 135, 225]) {
      expect(kgToLb(lbToKg(lb))).toBe(lb);
    }
  });

  test("handles zero, negative, and non-finite values safely", () => {
    expect(lbToKg(0)).toBe(0);
    expect(lbToKg(-10)).toBe(0);
    expect(lbToKg(Number.NaN)).toBe(0);
    expect(kgToLb(0)).toBe(0);
    expect(kgToLb(-5)).toBe(0);
    expect(kgToLb(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
