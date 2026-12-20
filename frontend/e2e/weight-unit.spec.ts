import path from "node:path";
import { test, expect, ok, fulfilJson } from "./fixtures";
import type { Page, Route } from "@playwright/test";

// End-to-end tests for PAT-62 (lb ↔ kg support):
// 1. Live conversion chips while typing lb/Thai units in WorkoutInput
// 2. Parsing 10lbx12 @8 -> ReviewModal starts on lb with lb → kg badge -> saves canonical kg
// 3. Global lb ↔ kg converter sheet from Header (bidirectional + presets + clear)
// 4. Dual kg/lb display in GroupedWorkoutCard + EditModal lb editing -> PATCH canonical kg
// 5. Dual kg/lb display in Coach PlanView
// 6. Mobile 390×844 viewport check (zero horizontal overflow + 44px touch targets)

const EVIDENCE_DIR = process.env.PAT62_EVIDENCE_DIR;

async function snap(page: Page, filename: string) {
  if (!EVIDENCE_DIR) return;
  await page.screenshot({ path: path.join(EVIDENCE_DIR, filename), fullPage: false });
}

const TODAY_SETS = [
  {
    id: 101,
    session_id: 20,
    exercise_name: "Dumbbell Lateral Raise",
    weight: 4.54,
    reps: 12,
    rpe: 8,
    is_bodyweight: false,
    is_assisted: false,
    pain: false,
    variant_details: "",
    notes_thai: "",
    notes_english: "10 lb dumbbells",
    tags: [],
    muscle_group: "Shoulders",
    created_at: "2026-12-20 08:00:00",
  },
  {
    id: 102,
    session_id: 20,
    exercise_name: "Assisted Pull-Up",
    weight: 31.75,
    reps: 10,
    rpe: 8,
    is_bodyweight: false,
    is_assisted: true,
    pain: false,
    variant_details: "",
    notes_thai: "",
    notes_english: "70 lb counterweight",
    tags: [],
    muscle_group: "Back",
    created_at: "2026-12-20 08:05:00",
  },
];

test("live preview chips + lb-parsed ReviewModal confirm canonical kg", async ({ authedPage: page, mock }) => {
  await mock("**/api/heatmap", ok([]));
  await mock("**/api/workouts/date/*", ok(TODAY_SETS));
  await mock("**/api/gyms", ok([{ id: 1, name: "Fitness First Bangkok", equipment: null }]));
  await mock("**/api/parse", ok([
    {
      exercise_name: "Dumbbell Lateral Raise",
      weight: 4.54,
      input_unit: "lb",
      input_weight: 10,
      reps: 12,
      rpe: 8,
      is_bodyweight: false,
      is_assisted: false,
      pain: false,
      variant_details: null,
      notes_thai: "",
      notes_english: "",
      tags: ["isolation"],
      muscle_group: "Shoulders",
    },
  ]));
  await mock("**/api/confirm", ok([{ id: 201, session_id: 21 }]));

  await page.goto("/");

  // Desktop header nav links must stay single-line (no letter-wrapping regression)
  const navHeights = await page
    .locator('nav[aria-label="Primary"] a, nav[aria-label="Primary"] button')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  for (const h of navHeights) {
    expect(h).toBeLessThanOrEqual(42);
  }

  // TodayCard renders dual kg (lb)
  await expect(page.getByText("4.54 kg (10 lb)")).toBeVisible();

  // Typing lb + Thai pound input shows live conversion chips before submitting
  const input = page.getByLabel("Workout notes");
  await input.fill("10lbx12 @8, lat pulldown 100lbs, db curl 25 ปอนด์");
  await expect(page.getByText("10 lb", { exact: true })).toBeVisible();
  await expect(page.getByText("4.54 kg", { exact: true })).toBeVisible();
  await expect(page.getByText("45.36 kg", { exact: true })).toBeVisible();
  await expect(page.getByText("11.34 kg", { exact: true })).toBeVisible();
  await snap(page, "pat62-01-home-live-preview.png");

  // Submit -> ReviewModal opens pre-selected to lb with lb → kg badge
  await page.getByRole("button", { name: "Log Workout" }).click();
  await expect(page.getByText("lb → kg")).toBeVisible();

  const weightField = page.getByLabel("Weight", { exact: true });
  await expect(weightField).toHaveValue("10");
  await expect(page.getByText("= 4.54 kg (saved)")).toBeVisible();
  await snap(page, "pat62-02-review-modal-lb.png");

  // Switch lb -> kg in place and verify exact canonical value
  await page.locator("fieldset label", { hasText: /^kg$/ }).click();
  await expect(weightField).toHaveValue("4.54");
  await expect(page.getByText("= 10 lb")).toBeVisible();

  // Confirm -> sends canonical kg and strips transient input_unit/input_weight
  const confirmReq = page.waitForRequest("**/api/confirm");
  await page.getByRole("button", { name: /Confirm & Save/ }).click();
  const body = (await confirmReq).postDataJSON();
  expect(body.items[0].weight).toBe(4.54);
  expect(body.items[0].input_unit).toBeUndefined();
  expect(body.items[0].input_weight).toBeUndefined();
});

test("global header lb ↔ kg converter sheet converts bidirectionally and via presets", async ({ authedPage: page, mock }) => {
  await mock("**/api/heatmap", ok([]));
  await mock("**/api/workouts/date/*", ok([]));

  await page.goto("/");
  await page.getByRole("button", { name: /lb↔kg/i }).click();

  const lbInput = page.getByLabel("Pounds (lb)");
  const kgInput = page.getByLabel("Kilograms (kg)");
  await expect(lbInput).toHaveValue("10");
  await expect(kgInput).toHaveValue("4.54");
  await snap(page, "pat62-03-converter-sheet.png");

  await lbInput.fill("25");
  await expect(kgInput).toHaveValue("11.34");

  await kgInput.fill("60");
  await expect(lbInput).toHaveValue("132.3");

  // Preset chip updates both sides
  await page.getByRole("button", { name: "100lb" }).click();
  await expect(lbInput).toHaveValue("100");
  await expect(kgInput).toHaveValue("45.36");

  // Clear resets both sides
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(lbInput).toHaveValue("");
  await expect(kgInput).toHaveValue("");
});

test("GroupedWorkoutCard shows dual kg/lb and EditModal converts lb edits to canonical kg", async ({ authedPage: page, mock }) => {
  await mock("**/api/workouts/date/*", ok(TODAY_SETS));
  await mock("**/api/nutrition/date/*", ok([]));
  await mock("**/api/profile", ok({ id: 1, weight_kg: 72, protein_target: 160, carbs_target: 200, fat_target: 60 }));
  await page.route("**/api/workouts/101", async (route: Route) => {
    if (route.request().method() === "PATCH") {
      return fulfilJson(route, ok({ ...TODAY_SETS[0], ...route.request().postDataJSON() }));
    }
    return route.fallback();
  });

  await page.goto("/history/2026-12-20");

  // Dual display on normal & assisted sets
  await expect(page.getByText("10 lb", { exact: true })).toBeVisible();
  await expect(page.getByText("70 lb · ast", { exact: true })).toBeVisible();
  await snap(page, "pat62-04-daily-dual-cards.png");

  // Edit set 1 of Dumbbell Lateral Raise in lb
  await page
    .locator("article", { hasText: "Dumbbell Lateral Raise" })
    .getByRole("button", { name: "Edit set 1" })
    .click();
  await page.locator("fieldset label", { hasText: /^lb$/ }).click();
  const weightField = page.getByLabel("Weight", { exact: true });
  await expect(weightField).toHaveValue("10");
  await weightField.fill("25");
  await expect(page.getByText("= 11.34 kg (saved)")).toBeVisible();

  const patchReq = page.waitForRequest(
    (r) => r.url().includes("/api/workouts/101") && r.method() === "PATCH",
  );
  await page.getByRole("button", { name: /Save Changes/ }).click();
  const body = (await patchReq).postDataJSON();
  expect(body.weight).toBe(11.34);
});

test("Coach PlanView displays dual kg (lb) targets", async ({ authedPage: page, mock }) => {
  await mock("**/api/coach/plan", ok({
    Push: [
      {
        id: 1,
        day_type: "Push",
        position: 1,
        exercise_name: "Machine Incline Press",
        is_bodyweight: false,
        target_weight: 45,
        sets: 3,
        rep_low: 8,
        rep_high: 10,
        rpe_low: 8,
        rpe_high: 9,
        exercise_role: "compound",
        progression_ladder: "double_12",
        notes: "",
        updated_at: "2026-12-20T00:00:00Z",
      },
      {
        id: 2,
        day_type: "Push",
        position: 2,
        exercise_name: "Dumbbell Lateral Raise",
        is_bodyweight: false,
        target_weight: 4.54,
        sets: 3,
        rep_low: 12,
        rep_high: 15,
        rpe_low: 8,
        rpe_high: 9,
        exercise_role: "isolation",
        progression_ladder: "double_15",
        notes: "",
        updated_at: "2026-12-20T00:00:00Z",
      },
    ],
    Pull: [
      {
        id: 3,
        day_type: "Pull",
        position: 1,
        exercise_name: "Lat Pulldown",
        is_bodyweight: false,
        target_weight: 45.36,
        sets: 3,
        rep_low: 8,
        rep_high: 10,
        rpe_low: 8,
        rpe_high: 9,
        exercise_role: "compound",
        progression_ladder: "double_12",
        notes: "",
        updated_at: "2026-12-20T00:00:00Z",
      },
    ],
    Legs: [],
  }));

  await page.goto("/coach");
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(page.getByText("45 kg").first()).toBeVisible();
  await expect(page.getByText("(99.2 lb)").first()).toBeVisible();
  await expect(page.getByText("(10 lb)").first()).toBeVisible();
  await expect(page.getByText("(100 lb)").first()).toBeVisible();
  await snap(page, "pat62-05-coach-plan-dual.png");
});

test("mobile 390px viewport has zero horizontal overflow and accessible converter button", async ({ authedPage: page, mock }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock("**/api/heatmap", ok([]));
  await mock("**/api/workouts/date/*", ok(TODAY_SETS));

  await page.goto("/");
  await page.getByLabel("Workout notes").fill("10lbx12 @8");
  await expect(page.getByText("4.54 kg", { exact: true })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);

  const converterBtn = page.getByRole("button", { name: "Open lb to kg converter" });
  const box = await converterBtn.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);

  await converterBtn.click();
  await expect(page.getByLabel("Pounds (lb)")).toBeVisible();
  // Wait for the BottomSheet slide-up transition (250ms) to settle before screenshot
  await page.waitForTimeout(350);
  await snap(page, "pat62-06-mobile-converter.png");
});
