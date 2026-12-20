import { test, expect, describe } from "bun:test";
import { normalizeWorkoutItem } from "../../../src/ai/normalizers";

describe("normalizeWorkoutItem", () => {
  test("applies defaults to empty object", () => {
    const result = normalizeWorkoutItem({});

    expect(result.exercise_name).toBe("Unknown Exercise");
    expect(result.weight).toBe(0);
    expect(result.reps).toBe(0);
    expect(result.rpe).toBe(0);
    expect(result.is_bodyweight).toBe(false);
    expect(result.is_assisted).toBe(false);
    expect(result.variant_details).toBe("");
    expect(result.notes_thai).toBe("");
    expect(result.notes_english).toBe("");
    expect(result.tags).toEqual([]);
    expect(result.muscle_group).toBe("Other");
  });

  test("preserves provided values", () => {
    const result = normalizeWorkoutItem({
      exercise_name: "Bench Press",
      weight: 80,
      reps: 10,
      rpe: 8,
      muscle_group: "Chest",
      tags: ["compound", "push"],
    });

    expect(result.exercise_name).toBe("Bench Press");
    expect(result.weight).toBe(80);
    expect(result.reps).toBe(10);
    expect(result.rpe).toBe(8);
    expect(result.muscle_group).toBe("Chest");
    expect(result.tags).toEqual(["compound", "push"]);
  });

  test("handles string to number conversion", () => {
    const result = normalizeWorkoutItem({
      exercise_name: "Squat",
      weight: "100",
      reps: "5",
    });

    expect(result.weight).toBe(100);
    expect(result.reps).toBe(5);
  });

  test("handles boolean conversion", () => {
    const result = normalizeWorkoutItem({
      exercise_name: "Pull-Up",
      is_bodyweight: true,
      is_assisted: "true",
    });

    expect(result.is_bodyweight).toBe(true);
    expect(result.is_assisted).toBe(true);
  });

  test("converts lb weights deterministically to kg and preserves input metadata", () => {
    const result = normalizeWorkoutItem({
      exercise_name: "Lateral Raise",
      weight: 10,
      weight_unit: "lb",
      reps: 12,
      rpe: 8,
    });

    expect(result.weight).toBe(4.54);
    expect(result.input_unit).toBe("lb");
    expect(result.input_weight).toBe(10);
    expect(result.reps).toBe(12);
    expect(result.rpe).toBe(8);
  });

  test("converts Thai pound unit (ปอนด์) and lbs variants to kg", () => {
    const thai = normalizeWorkoutItem({
      exercise_name: "Lat Pulldown",
      weight: "100",
      weight_unit: "ปอนด์",
      reps: 10,
    });
    expect(thai.weight).toBe(45.36);
    expect(thai.input_unit).toBe("lb");
    expect(thai.input_weight).toBe(100);

    const plural = normalizeWorkoutItem({
      exercise_name: "Assisted Pull-Up",
      weight: 70,
      weight_unit: "lbs",
      is_assisted: true,
      reps: 8,
    });
    expect(plural.weight).toBe(31.75);
    expect(plural.input_unit).toBe("lb");
    expect(plural.input_weight).toBe(70);
    expect(plural.is_assisted).toBe(true);
  });

  test("does not set lb input metadata for kg or zero-weight bodyweight sets", () => {
    const kgSet = normalizeWorkoutItem({
      exercise_name: "Bench Press",
      weight: 60,
      weight_unit: "kg",
      reps: 10,
    });
    expect(kgSet.weight).toBe(60);
    expect(kgSet.input_unit).toBeUndefined();
    expect(kgSet.input_weight).toBeUndefined();

    const bwSet = normalizeWorkoutItem({
      exercise_name: "Pull-Up",
      weight: 0,
      weight_unit: "lb",
      is_bodyweight: true,
      reps: 10,
    });
    expect(bwSet.weight).toBe(0);
    expect(bwSet.input_unit).toBeUndefined();
    expect(bwSet.input_weight).toBeUndefined();
  });
});
