import { describe, expect, test } from "bun:test";
import {
    extractWeightMentions,
    formatDualWeight,
    formatWeightNum,
    isDecimalDraft,
    kgToLb,
    lbToKg,
    parseDecimalInput,
} from "./weight-unit";

describe("weight-unit conversions", () => {
    test("converts lb to kg and round-trips gym weights", () => {
        expect(lbToKg(10)).toBe(4.54);
        expect(kgToLb(4.54)).toBe(10);
        expect(lbToKg(45)).toBe(20.41);
        expect(kgToLb(20.41)).toBe(45);
        expect(lbToKg(100)).toBe(45.36);
        expect(kgToLb(45.36)).toBe(100);
    });

    test("formats numbers and dual weights cleanly", () => {
        expect(formatWeightNum(10.0, 1)).toBe("10");
        expect(formatWeightNum(4.54, 2)).toBe("4.54");
        expect(formatWeightNum(22.5, 2)).toBe("22.5");
        expect(formatDualWeight(4.54)).toBe("4.54 kg (10 lb)");
        expect(formatDualWeight(0)).toBe("0 kg");
    });

    test("parses decimal inputs safely", () => {
        expect(parseDecimalInput("10")).toBe(10);
        expect(parseDecimalInput("12.5")).toBe(12.5);
        expect(parseDecimalInput("12,5")).toBe(12.5);
        expect(parseDecimalInput("")).toBeNull();
        expect(parseDecimalInput(".")).toBeNull();
        expect(parseDecimalInput("-5")).toBeNull();
    });

    test("isDecimalDraft accepts only in-progress decimal strings", () => {
        for (const raw of ["", "10", "12.5", "12,5", ".", ",", "1.", "1,", ",5"]) {
            expect(isDecimalDraft(raw)).toBe(true);
        }
        for (const raw of ["10a", "100lb", "1.2.3", "1,2,3", "-5", " 10"]) {
            expect(isDecimalDraft(raw)).toBe(false);
        }
    });
});

describe("extractWeightMentions", () => {
    test("extracts compact lb shorthand like 10lbx12 @8", () => {
        expect(extractWeightMentions("10lbx12 @8")).toEqual([
            { rawValue: 10, sourceUnit: "lb", convertedValue: 4.54, targetUnit: "kg" },
        ]);
    });

    test("extracts mixed Thai/English lb and kg mentions and deduplicates", () => {
        const res = extractWeightMentions(
            "lat pulldown 100lbs x 10, 100 lbs x 8, db curl 25 ปอนด์ x 12, dip +20kg x 10",
        );
        expect(res).toEqual([
            { rawValue: 100, sourceUnit: "lb", convertedValue: 45.36, targetUnit: "kg" },
            { rawValue: 25, sourceUnit: "lb", convertedValue: 11.34, targetUnit: "kg" },
            { rawValue: 20, sourceUnit: "kg", convertedValue: 44.1, targetUnit: "lb" },
        ]);
    });

    test("does not false-match words containing lb or unitless angles", () => {
        expect(extractWeightMentions("incline 30 club 10 reps")).toEqual([]);
        expect(extractWeightMentions("club 10")).toEqual([]);
        expect(extractWeightMentions("incline 30")).toEqual([]);
    });

    test("matches Thai-adjacent and colon-prefixed weights", () => {
        expect(extractWeightMentions("ดัมเบล10lb x 12")).toEqual([
            { rawValue: 10, sourceUnit: "lb", convertedValue: 4.54, targetUnit: "kg" },
        ]);
        expect(extractWeightMentions("10ปอนด์ต่อข้าง")).toEqual([
            { rawValue: 10, sourceUnit: "lb", convertedValue: 4.54, targetUnit: "kg" },
        ]);
        expect(extractWeightMentions("100lbไม่ไหว")).toEqual([
            { rawValue: 100, sourceUnit: "lb", convertedValue: 45.36, targetUnit: "kg" },
        ]);
        expect(extractWeightMentions("bench:100lb")).toEqual([
            { rawValue: 100, sourceUnit: "lb", convertedValue: 45.36, targetUnit: "kg" },
        ]);
    });

    test("accepts comma decimals without spaces but treats comma-space as a separator", () => {
        expect(extractWeightMentions("10,5lb")).toEqual([
            { rawValue: 10.5, sourceUnit: "lb", convertedValue: 4.76, targetUnit: "kg" },
        ]);
        expect(extractWeightMentions("10, 5lb")).toEqual([
            { rawValue: 5, sourceUnit: "lb", convertedValue: 2.27, targetUnit: "kg" },
        ]);
    });

    test("rejects English units followed by ordinary ASCII letters like 10lbsomething", () => {
        expect(extractWeightMentions("10lbsomething")).toEqual([]);
    });
});
