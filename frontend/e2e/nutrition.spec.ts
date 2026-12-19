import { test, expect, ok, fulfilJson } from "./fixtures";
import type { Page, Route } from "@playwright/test";

// Mirrors the workout-logging flow for nutrition: parse food → NutritionReviewModal
// → confirm. Asserts the confirm payload carries the parsed item + date. Mocked.

const PARSED_FOOD = {
  food_name: "Scrambled Eggs", meal: "Breakfast",
  protein: 12, carbs: 1, fat: 10, calories: 142,
  amount: 100, unit: "g", has_missing_macros: false,
};

test("parse → review → confirm sends the nutrition item", async ({ authedPage: page, mock }) => {
  await mock("**/api/nutrition/parse", ok([PARSED_FOOD]));
  await mock("**/api/nutrition/confirm", ok([]));

  await page.goto("/nutrition");

  await page.getByPlaceholder(/Paste your food log/).fill("Breakfast: 2 eggs");
  await page.getByRole("button", { name: "Parse with AI" }).click();

  // Review modal opens with the parsed item (the food name fills a text input).
  await expect(page.getByText("Review Parsed Nutrition")).toBeVisible();
  await expect(page.locator('input[value="Scrambled Eggs"]')).toBeVisible();

  // Confirm → capture the payload.
  const confirmReq = page.waitForRequest("**/api/nutrition/confirm");
  await page.getByRole("button", { name: /Confirm & Save/ }).click();
  const body = (await confirmReq).postDataJSON();

  expect(body.items[0].food_name).toBe("Scrambled Eggs");
  expect(body.items[0].meal).toBe("Breakfast");
  expect(typeof body.date).toBe("string"); // "YYYY-MM-DD"
});

// ——— Copy from recent / copy meal / row actions ———

type MealName = "Breakfast" | "Lunch" | "Dinner" | "Snack";

interface SeededRow {
  id: number;
  date: string;
  meal: MealName;
  food_name: string;
  protein: number;
  carbs: number;
  fat: number;
  alcohol: number;
  calories: number;
  created_at: string;
}

function localYMD(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

function makeRow(
  id: number,
  date: string,
  meal: MealName,
  food_name: string,
  calories: number,
  macros: { p: number; c: number; f: number; a?: number },
): SeededRow {
  return {
    id,
    date,
    meal,
    food_name,
    protein: macros.p,
    carbs: macros.c,
    fat: macros.f,
    alcohol: macros.a ?? 0,
    calories,
    created_at: `${date} 12:00:00`,
  };
}

async function mockNutritionDays(
  page: Page,
  byDate: Record<string, SeededRow[]>,
  dates: string[],
  options?: { onDelete?: (id: number) => boolean; confirmError?: string },
): Promise<void> {
  let nextInsertedId = 900;

  await page.route("**/api/nutrition/date/*", (route: Route) => {
    const date = new URL(route.request().url()).pathname.split("/").filter(Boolean).pop() ?? "";
    return fulfilJson(route, ok(byDate[date] ?? []));
  });
  await page.route("**/api/nutrition/dates", (route: Route) => fulfilJson(route, ok(dates)));
  await page.route("**/api/nutrition/confirm", (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    if (options?.confirmError) {
      return fulfilJson(route, { success: false, error: options.confirmError });
    }
    const body = route.request().postDataJSON() as {
      date: string;
      items: Array<Record<string, unknown>>;
    };
    const inserted = body.items.map((item) => ({
      id: nextInsertedId++,
      date: body.date,
      meal: item.meal,
      food_name: item.food_name,
      protein: item.protein,
      carbs: item.carbs,
      fat: item.fat,
      alcohol: item.alcohol ?? 0,
      calories: item.calories,
      created_at: `${body.date} 12:00:00`,
    }));
    return fulfilJson(route, ok(inserted));
  });
  await page.route(/\/api\/nutrition\/\d+$/, (route: Route) => {
    if (route.request().method() === "DELETE") {
      const id = Number(new URL(route.request().url()).pathname.split("/").filter(Boolean).pop());
      const deleted = options?.onDelete ? options.onDelete(id) : true;
      return fulfilJson(route, deleted ? ok({ deleted: true }) : { success: false, error: "Delete failed" });
    }
    return route.fallback();
  });
}

test("single-row push copy from a past day to Today supports Undo and View", async ({ authedPage: page }) => {
  const today = localYMD(0);
  const yesterday = localYMD(-1);
  const oats = makeRow(11, yesterday, "Breakfast", "Rolled Oats", 340, { p: 10, c: 60, f: 7 });

  await mockNutritionDays(page, { [yesterday]: [oats], [today]: [] }, [today, yesterday]);
  await page.goto(`/nutrition?date=${yesterday}`);

  await expect(page.getByText("Rolled Oats")).toBeVisible();
  await expect(page.getByRole("button", { name: "Jump to today" })).toBeVisible();

  // Desktop inline actions are hover-revealed.
  await page.getByText("Rolled Oats").hover();
  const copyBtn = page.getByRole("button", { name: "Copy Rolled Oats to today" });
  await expect(copyBtn).toBeVisible();

  const confirmReq = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/nutrition/confirm"),
  );
  await copyBtn.click();
  const body = (await confirmReq).postDataJSON();
  expect(body.date).toBe(today);
  expect(body.items).toHaveLength(1);
  expect(body.items[0]).toMatchObject({
    food_name: "Rolled Oats",
    meal: "Breakfast",
    protein: 10,
    carbs: 60,
    fat: 7,
    alcohol: 0,
    calories: 340,
    amount: 1,
    unit: "serving",
    has_missing_macros: false,
  });

  const liveRegion = page.getByRole("status");
  const toast = liveRegion.locator(".nut-toast");
  await expect(liveRegion).toHaveAttribute("aria-live", "polite");
  await expect(liveRegion).toHaveAttribute("aria-atomic", "true");
  await expect(toast).toBeVisible();
  await expect(liveRegion).toContainText("Copied 1 item to Today");
  await expect(liveRegion.getByRole("button", { name: "View Today" })).toBeVisible();

  // Undo deletes the exact inserted row id (first confirm returns id 900).
  const delReq = page.waitForRequest(
    (r) => r.method() === "DELETE" && /\/api\/nutrition\/\d+$/.test(r.url()),
  );
  await liveRegion.getByRole("button", { name: "Undo" }).click();
  expect((await delReq).url()).toMatch(/\/api\/nutrition\/900$/);
  await expect(liveRegion).toContainText("Undone");

  // Copy again and use View Today to jump from the past day to Today.
  await page.getByText("Rolled Oats").hover();
  const confirmReq2 = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/nutrition/confirm"),
  );
  await page.getByRole("button", { name: "Copy Rolled Oats to today" }).click();
  await confirmReq2;
  await expect(liveRegion).toContainText("Copied 1 item to Today");
  await liveRegion.getByRole("button", { name: "View Today" }).click();
  await expect(page.getByRole("button", { name: "Jump to today" })).toBeHidden();
  await expect(liveRegion.locator(".nut-toast")).toHaveCount(0);
  await expect(liveRegion).toBeAttached();
});

test("Copy recent sheet: day tabs, cross-day selection, select all, target meal override, already logged hint", async ({ authedPage: page }) => {
  const today = localYMD(0);
  const yesterday = localYMD(-1);
  const twoDaysAgo = localYMD(-2);

  const byDate: Record<string, SeededRow[]> = {
    [today]: [
      makeRow(201, today, "Breakfast", "Rolled oats", 340, { p: 10, c: 60, f: 7 }),
    ],
    [yesterday]: [
      makeRow(21, yesterday, "Breakfast", "Rolled Oats ", 340, { p: 10, c: 60, f: 7 }),
      makeRow(22, yesterday, "Breakfast", "Banana", 105, { p: 1, c: 27, f: 0 }),
      makeRow(23, yesterday, "Lunch", "Chicken Salad", 420, { p: 35, c: 12, f: 25 }),
    ],
    [twoDaysAgo]: [
      makeRow(31, twoDaysAgo, "Breakfast", "Oatmeal", 300, { p: 10, c: 54, f: 6 }),
      makeRow(32, twoDaysAgo, "Snack", "Greek Yogurt", 150, { p: 15, c: 8, f: 4 }),
      makeRow(33, twoDaysAgo, "Breakfast", "Eggs", 140, { p: 12, c: 1, f: 10 }),
    ],
  };

  // Intentionally unsorted dates: the sheet must sort recent-first.
  await mockNutritionDays(page, byDate, [twoDaysAgo, today, yesterday]);
  await page.goto("/nutrition");

  await page.getByRole("button", { name: /Copy recent/i }).click();
  const dialog = page.getByRole("dialog", { name: "Copy from recent" });
  await expect(dialog).toBeVisible();

  // Only one active day is shown (yesterday, the most recent before today).
  const oatsCheckbox = dialog.getByRole("checkbox", { name: /Rolled Oats/ });
  await expect(oatsCheckbox).toBeVisible();
  await expect(dialog.getByText("Already logged today")).toBeVisible();
  await expect(dialog.getByText("Oatmeal")).toHaveCount(0);

  // Day pills include the visible label + full date in their accessible name.
  const yesterdayPill = dialog.getByRole("button", { name: /^Yesterday,/ });
  await expect(yesterdayPill).toHaveAttribute(
    "aria-label",
    /^Yesterday, [A-Za-z]+, [A-Za-z]+ \d{1,2}, \d{4}$/,
  );

  // Duplicates stay selectable even when marked Already logged.
  await expect(oatsCheckbox).toBeEnabled();
  await oatsCheckbox.check();
  await expect(oatsCheckbox).toBeChecked();
  await expect(yesterdayPill).toContainText("1✓");
  await expect(yesterdayPill).toHaveAttribute("aria-label", /^Yesterday, .+, 1 selected$/);
  await expect(yesterdayPill.locator("span")).toHaveAttribute("aria-hidden", "true");

  // Switch tabs to two days ago; selection from yesterday persists.
  const twoDaysDate = new Date(twoDaysAgo + "T00:00:00");
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][twoDaysDate.getDay()];
  const twoDaysPill = dialog.getByRole("button", {
    name: new RegExp(`^${weekday} ${twoDaysDate.getDate()},`),
  });
  await twoDaysPill.click();
  await expect(dialog.getByRole("checkbox", { name: /Oatmeal/ })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: /Rolled Oats/ })).toHaveCount(0);

  await dialog.getByRole("checkbox", { name: /Greek Yogurt/ }).check();
  await dialog.getByRole("button", { name: "Select all Breakfast items" }).click();
  await expect(dialog.getByRole("checkbox", { name: /Oatmeal/ })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: /Eggs/ })).toBeChecked();
  await expect(dialog.getByRole("button", { name: "Deselect all Breakfast items" })).toBeVisible();

  const breakfastSection = dialog.getByRole("region", { name: "Breakfast items" });
  await expect(breakfastSection).toContainText("2/2 selected");
  await expect(twoDaysPill).toContainText("3✓");
  await expect(twoDaysPill).toHaveAttribute("aria-label", /, 3 selected$/);
  await expect(dialog.getByText(/4 selected/)).toContainText("930 kcal");

  await dialog.getByLabel("Target meal").selectOption("Dinner");
  const confirmReq = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/nutrition/confirm"),
  );
  const cta = dialog.getByRole("button", { name: "Copy 4 items to Today" });
  await expect(cta).toBeEnabled();
  await cta.click();

  const body = (await confirmReq).postDataJSON();
  expect(body.date).toBe(today);
  expect(body.items).toHaveLength(4);
  expect(body.items.map((item: { food_name: string }) => item.food_name).sort()).toEqual([
    "Eggs",
    "Greek Yogurt",
    "Oatmeal",
    "Rolled Oats ",
  ]);
  for (const item of body.items) {
    expect(item.meal).toBe("Dinner");
    expect(item.amount).toBe(1);
    expect(item.unit).toBe("serving");
    expect(item.has_missing_macros).toBe(false);
  }
  await expect(dialog).toBeHidden();
});

test("Copy meal opens the sheet with that meal pre-checked and allows unchecking an item", async ({ authedPage: page }) => {
  const today = localYMD(0);
  const yesterday = localYMD(-1);
  const byDate: Record<string, SeededRow[]> = {
    [yesterday]: [
      makeRow(41, yesterday, "Breakfast", "Rolled Oats", 340, { p: 10, c: 60, f: 7 }),
      makeRow(42, yesterday, "Breakfast", "Banana", 105, { p: 1, c: 27, f: 0 }),
      makeRow(43, yesterday, "Breakfast", "Peanut Butter", 190, { p: 7, c: 6, f: 16 }),
      makeRow(44, yesterday, "Lunch", "Grilled Chicken", 400, { p: 45, c: 0, f: 23 }),
    ],
    [today]: [],
  };

  await mockNutritionDays(page, byDate, [today, yesterday]);
  await page.goto(`/nutrition?date=${yesterday}`);

  await expect(page.getByText("Peanut Butter")).toBeVisible();
  const mealCopyBtn = page.getByRole("button", { name: /Copy Breakfast to today/i });
  await expect(mealCopyBtn).toBeVisible();
  await mealCopyBtn.click();

  const dialog = page.getByRole("dialog", { name: /Copy Breakfast/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Recent logged days" })).toHaveCount(0);

  const oatsCb = dialog.getByRole("checkbox", { name: /Rolled Oats/ });
  const bananaCb = dialog.getByRole("checkbox", { name: /Banana/ });
  const peanutCb = dialog.getByRole("checkbox", { name: /Peanut Butter/ });
  const chickenCb = dialog.getByRole("checkbox", { name: /Grilled Chicken/ });
  await expect(oatsCb).toBeChecked();
  await expect(bananaCb).toBeChecked();
  await expect(peanutCb).toBeChecked();
  await expect(chickenCb).not.toBeChecked();
  await expect(dialog.getByText(/3 selected ·/)).toBeVisible();

  await peanutCb.uncheck();
  await expect(peanutCb).not.toBeChecked();
  await expect(dialog.getByText(/2 selected ·/)).toBeVisible();

  const confirmReq = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/nutrition/confirm"),
  );
  await dialog.getByRole("button", { name: "Copy 2 items to Today" }).click();
  const body = (await confirmReq).postDataJSON();
  expect(body.date).toBe(today);
  expect(body.items).toHaveLength(2);
  expect(body.items.map((item: { food_name: string }) => item.food_name).sort()).toEqual([
    "Banana",
    "Rolled Oats",
  ]);
  expect(body.items.every((item: { meal: string }) => item.meal === "Breakfast")).toBe(true);

  const toast = page.locator(".nut-toast");
  await expect(toast).toContainText("Copied 2 items to Today");
  await expect(toast.getByRole("button", { name: "View Today" })).toBeVisible();
});

test("copy failure shows an error-tone toast without a page-level error banner", async ({ authedPage: page }) => {
  const today = localYMD(0);
  const yesterday = localYMD(-1);
  const oats = makeRow(61, yesterday, "Breakfast", "Rolled Oats", 340, { p: 10, c: 60, f: 7 });

  await mockNutritionDays(page, { [yesterday]: [oats], [today]: [] }, [today, yesterday], {
    confirmError: "Copy failed",
  });
  await page.goto(`/nutrition?date=${yesterday}`);

  await page.getByText("Rolled Oats").hover();
  await page.getByRole("button", { name: "Copy Rolled Oats to today" }).click();

  const liveRegion = page.getByRole("status");
  const toast = liveRegion.locator(".nut-toast");
  await expect(toast).toHaveClass(/nut-toast-error/);
  await expect(liveRegion).toContainText("Copy failed");
  await expect(page.locator("main").getByText("Copy failed")).toHaveCount(0);
});

test("partial Undo failure refreshes caches, keeps failed ids in an error toast, and retries", async ({ authedPage: page }) => {
  const today = localYMD(0);
  const yesterday = localYMD(-1);
  const deleteCalls: number[] = [];
  let failedFirstAttempt = false;

  await mockNutritionDays(page, {
    [yesterday]: [
      makeRow(71, yesterday, "Breakfast", "Rolled Oats", 340, { p: 10, c: 60, f: 7 }),
      makeRow(72, yesterday, "Breakfast", "Banana", 105, { p: 1, c: 27, f: 0 }),
    ],
    [today]: [],
  }, [today, yesterday], {
    onDelete: (id) => {
      deleteCalls.push(id);
      if (id === 900 && !failedFirstAttempt) {
        failedFirstAttempt = true;
        return false;
      }
      return true;
    },
  });
  await page.goto("/nutrition");

  await page.getByRole("button", { name: /Copy recent/i }).click();
  const dialog = page.getByRole("dialog", { name: "Copy from recent" });
  await dialog.getByRole("button", { name: "Select all Breakfast items" }).click();
  const confirmReq = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/nutrition/confirm"),
  );
  await dialog.getByRole("button", { name: "Copy 2 items to Today" }).click();
  await confirmReq;
  await expect(dialog).toBeHidden();

  const liveRegion = page.getByRole("status");
  await expect(liveRegion).toContainText("Copied 2 items to Today");
  await liveRegion.getByRole("button", { name: "Undo" }).click();

  // Confirm returned ids 900 + 901; 900 failed, so 901 is removed and the error
  // toast keeps only 900 retryable.
  await expect(liveRegion).toContainText(/could not be undone|Undo failed/);
  await expect(liveRegion.locator(".nut-toast")).toHaveClass(/nut-toast-error/);
  await expect(liveRegion.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(deleteCalls.filter((id) => id === 900)).toHaveLength(1);
  expect(deleteCalls.filter((id) => id === 901)).toHaveLength(1);

  const retryReq = page.waitForRequest(
    (r) => r.method() === "DELETE" && r.url().endsWith("/api/nutrition/900"),
  );
  await liveRegion.getByRole("button", { name: "Undo" }).click();
  await retryReq;
  await expect(liveRegion).toContainText("Undone");
  await expect(liveRegion.locator(".nut-toast")).not.toHaveClass(/nut-toast-error/);
  expect(deleteCalls.filter((id) => id === 900)).toHaveLength(2);
  expect(deleteCalls.filter((id) => id === 901)).toHaveLength(1);
});

test("meal-copy mode puts the chosen meal first and hides the day switcher", async ({ authedPage: page }) => {
  const today = localYMD(0);
  const yesterday = localYMD(-1);
  await mockNutritionDays(page, {
    [yesterday]: [
      makeRow(81, yesterday, "Breakfast", "Rolled Oats", 340, { p: 10, c: 60, f: 7 }),
      makeRow(82, yesterday, "Lunch", "Chicken Salad", 420, { p: 35, c: 12, f: 25 }),
      makeRow(83, yesterday, "Dinner", "Pasta", 500, { p: 18, c: 85, f: 10 }),
      makeRow(84, yesterday, "Dinner", "Steak", 450, { p: 40, c: 0, f: 32 }),
      makeRow(85, yesterday, "Snack", "Greek Yogurt", 150, { p: 15, c: 8, f: 4 }),
    ],
    [today]: [],
  }, [today, yesterday]);
  await page.goto(`/nutrition?date=${yesterday}`);

  await page.getByRole("button", { name: /Copy Dinner to today/i }).click();
  const dialog = page.getByRole("dialog", { name: /Copy Dinner/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Recent logged days" })).toHaveCount(0);
  await expect(dialog.getByRole("region").first()).toHaveAttribute("aria-label", "Dinner items");
  await expect(dialog.getByRole("checkbox", { name: /Pasta/ })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: /Steak/ })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: /Rolled Oats/ })).not.toBeChecked();
  await expect(dialog.getByRole("button", { name: "Copy 2 items to Today" })).toBeVisible();
});

test.describe("touch row actions", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("⋯ opens BottomSheet with Copy / Edit / Remove", async ({ authedPage: page }) => {
    const today = localYMD(0);
    const yesterday = localYMD(-1);
    const oats = makeRow(51, yesterday, "Breakfast", "Rolled Oats", 340, { p: 10, c: 60, f: 7 });

    await mockNutritionDays(page, { [yesterday]: [oats], [today]: [] }, [today, yesterday]);
    await page.goto(`/nutrition?date=${yesterday}`);

    await expect(page.getByText("Rolled Oats")).toBeVisible();
    expect(await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches)).toBe(true);

    // Inline desktop actions collapse; the 44px ⋯ button is visible instead.
    await expect(page.getByRole("button", { name: "Copy Rolled Oats to today" })).toBeHidden();
    const moreBtn = page.getByRole("button", { name: "More actions for Rolled Oats" });
    await expect(moreBtn).toBeVisible();
    await moreBtn.click();

    const actionsDialog = page.getByRole("dialog", { name: "Actions for Rolled Oats" });
    await expect(actionsDialog).toBeVisible();
    await expect(actionsDialog).toContainText("Breakfast");
    await expect(actionsDialog.getByRole("button", { name: "Copy to Today" })).toBeVisible();
    await expect(actionsDialog.getByRole("button", { name: "Edit food" })).toBeVisible();
    await expect(actionsDialog.getByRole("button", { name: "Remove item" })).toBeVisible();

    // Edit closes the action sheet and opens AddFoodModal in edit mode.
    await actionsDialog.getByRole("button", { name: "Edit food" }).click();
    const editDialog = page.getByRole("dialog", { name: "Edit food" });
    await expect(editDialog).toBeVisible();
    await expect(page.locator("#add-food-name")).toHaveValue("Rolled Oats");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(editDialog).toBeHidden();

    // Copy to Today logs immediately and closes the sheet.
    await page.getByRole("button", { name: "More actions for Rolled Oats" }).click();
    const copyDialog = page.getByRole("dialog", { name: "Actions for Rolled Oats" });
    const confirmReq = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().endsWith("/api/nutrition/confirm"),
    );
    await copyDialog.getByRole("button", { name: "Copy to Today" }).click();
    const body = (await confirmReq).postDataJSON();
    expect(body.date).toBe(today);
    expect(body.items[0]).toMatchObject({
      food_name: "Rolled Oats",
      meal: "Breakfast",
      amount: 1,
      unit: "serving",
      has_missing_macros: false,
    });
    await expect(page.locator(".nut-toast")).toContainText("Copied 1 item to Today");

    // Remove item deletes the row and closes the sheet.
    await page.getByRole("button", { name: "More actions for Rolled Oats" }).click();
    const removeDialog = page.getByRole("dialog", { name: "Actions for Rolled Oats" });
    const delReq = page.waitForRequest(
      (r) => r.method() === "DELETE" && r.url().endsWith("/api/nutrition/51"),
    );
    await removeDialog.getByRole("button", { name: "Remove item" }).click();
    await delReq;
    await expect(removeDialog).toBeHidden();
  });
});
