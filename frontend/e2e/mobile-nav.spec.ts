import { test, expect } from "./fixtures";

test.use({ viewport: { width: 390, height: 844 } });

test.describe("mobile bottom nav hides while typing", () => {
  test("hides when focusing text input, ignores range slider, and restores on blur", async ({
    authedPage: page,
  }) => {
    await page.goto("/nutrition");

    const bottomNav = page.getByRole("navigation", { name: "Primary mobile" });
    const foodInput = page.locator("#nutrition-ai-input");
    const waterSlider = page.locator('input[type="range"]');

    await expect(bottomNav).toBeVisible();

    // Non-keyboard controls (like the water range slider) must not hide the nav.
    await waterSlider.focus();
    await expect(bottomNav).toBeVisible();

    // Focusing the textarea hides the mobile tab bar immediately.
    await foodInput.focus();
    await expect(bottomNav).toBeHidden();

    // Blurring restores the mobile tab bar.
    await foodInput.blur();
    await expect(bottomNav).toBeVisible();
  });

  test("waits for visualViewport restore on blur and handles keyboard dismiss without blur", async ({
    authedPage: page,
  }) => {
    // Override visualViewport height so we can deterministically simulate iOS/Android
    // virtual keyboard open/close cycles.
    await page.addInitScript(() => {
      let simulatedHeight = 844;
      const listeners = new Set<EventListenerOrEventListenerObject>();
      const fakeVV = {
        get height() {
          return simulatedHeight;
        },
        get width() {
          return 390;
        },
        get scale() {
          return 1;
        },
        get offsetTop() {
          return 0;
        },
        get offsetLeft() {
          return 0;
        },
        addEventListener(type: string, cb: EventListenerOrEventListenerObject) {
          if (type === "resize") listeners.add(cb);
        },
        removeEventListener(type: string, cb: EventListenerOrEventListenerObject) {
          if (type === "resize") listeners.delete(cb);
        },
      };
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        get: () => fakeVV,
      });
      (window as unknown as { __setVVHeight: (h: number) => void }).__setVVHeight = (h: number) => {
        simulatedHeight = h;
        const ev = new Event("resize");
        for (const cb of listeners) {
          if (typeof cb === "function") cb(ev);
          else cb.handleEvent(ev);
        }
      };
    });

    await page.goto("/nutrition");

    const bottomNav = page.getByRole("navigation", { name: "Primary mobile" });
    const foodInput = page.locator("#nutrition-ai-input");

    // 1. Focus + keyboard opens -> nav stays hidden even right after blur while
    //    the keyboard is still sliding down (no mid-screen flash).
    await foodInput.focus();
    await page.evaluate(() => (window as unknown as { __setVVHeight: (h: number) => void }).__setVVHeight(460));
    await expect(bottomNav).toBeHidden();

    await foodInput.blur();
    // Wait two frames: viewport is still shrunk, so nav must stay hidden.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await expect(bottomNav).toBeHidden();

    // Keyboard finishes sliding down -> nav returns immediately.
    await page.evaluate(() => (window as unknown as { __setVVHeight: (h: number) => void }).__setVVHeight(844));
    await expect(bottomNav).toBeVisible();

    // 2. Android back-button dismiss: keyboard closes without blurring the input.
    await foodInput.focus();
    await page.evaluate(() => (window as unknown as { __setVVHeight: (h: number) => void }).__setVVHeight(460));
    await expect(bottomNav).toBeHidden();

    await page.evaluate(() => (window as unknown as { __setVVHeight: (h: number) => void }).__setVVHeight(844));
    await expect(bottomNav).toBeVisible();
  });

  test("restores mobile bottom nav if a focused textarea becomes disabled", async ({
    authedPage: page,
  }) => {
    await page.goto("/nutrition");

    const bottomNav = page.getByRole("navigation", { name: "Primary mobile" });
    const foodInput = page.locator("#nutrition-ai-input");

    await foodInput.focus();
    await expect(bottomNav).toBeHidden();

    // Simulate submitting via Enter -> textarea transitions to disabled={isParsing}.
    await foodInput.evaluate((el: HTMLTextAreaElement) => {
      el.disabled = true;
    });
    await expect(bottomNav).toBeVisible();
  });

  test("restores mobile bottom nav when a modal unmounts a focused input", async ({
    authedPage: page,
  }) => {
    await page.goto("/nutrition");

    const bottomNav = page.getByRole("navigation", { name: "Primary mobile" });
    await expect(bottomNav).toBeVisible();

    await page.getByRole("button", { name: /Add a food manually/i }).click();
    const modalInput = page.locator("#add-food-name");
    await modalInput.focus();
    await expect(bottomNav).toBeHidden();

    // Closing the dialog via Escape unmounts the focused input without focusout.
    await page.keyboard.press("Escape");
    await expect(bottomNav).toBeVisible();
  });
});
