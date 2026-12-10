import { expect, test, type Page } from "@playwright/test";

const pathData = (page: Page) => page.getByTestId("path-data");
const parseError = (page: Page) => page.getByRole("alert").filter({ hasText: "The canvas shows the last valid path" });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  // Start every test from an empty canvas with deterministic settings.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator("[data-anchor]").first()).toBeVisible();
  await page.getByRole("button", { name: "Clear canvas" }).click();
  await expect(pathData(page)).toHaveValue("");
});

test("draws a path by clicking, then nudges a point with the keyboard", async ({ page }) => {
  await expect(page).toHaveTitle(/Path Studio/);

  // Lines are easiest to assert on; snapping is on by default (20px grid).
  await page.getByRole("button", { name: "Draw line segments" }).click();
  const canvas = page.getByRole("application");
  const box = (await canvas.boundingBox())!;
  const clickAt = (fx: number, fy: number) => canvas.click({ position: { x: box.width * fx, y: box.height * fy } });

  await clickAt(0.3, 0.3);
  await clickAt(0.6, 0.35);
  await clickAt(0.5, 0.7);

  const d = await pathData(page).inputValue();
  expect(d).toMatch(/^M-?\d+ -?\d+ L-?\d+ -?\d+ L-?\d+ -?\d+$/);
  await expect(page.locator("[data-anchor]")).toHaveCount(3);

  // The last point is selected; nudge it 1px right and 10px down.
  const [, lastX, lastY] = /L(-?\d+) (-?\d+)$/.exec(d)!.map(Number);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(pathData(page)).toHaveValue(new RegExp(`L${lastX + 1} ${lastY + 10}$`));

  // Undo restores the previous position; redo re-applies it.
  await page.keyboard.press("Control+z");
  await expect(pathData(page)).toHaveValue(new RegExp(`L${lastX + 1} ${lastY}$`));
  await page.keyboard.press("Control+Shift+z");
  await expect(pathData(page)).toHaveValue(new RegExp(`L${lastX + 1} ${lastY + 10}$`));

  // Points are reachable with Tab and can be deleted from the keyboard.
  await page.locator('[data-anchor="0:1"]').focus();
  await page.keyboard.press("Delete");
  await expect(page.locator("[data-anchor]")).toHaveCount(2);
});

test("editing the d attribute redraws the canvas and reports errors inline", async ({ page }) => {
  const field = pathData(page);
  await field.fill("M100 100 l100 0 v100 z");
  await expect(page.locator("[data-anchor]")).toHaveCount(3);

  await field.fill("M100 100 L");
  await expect(parseError(page)).toContainText("Expected a number for 'L'");
  // The canvas keeps the last valid path.
  await expect(page.locator("[data-anchor]")).toHaveCount(3);

  await field.fill("M10 10 C20 20 40 20 50 10");
  await field.blur();
  await expect(field).toHaveValue("M10 10 C20 20 40 20 50 10");
  await expect(parseError(page)).toHaveCount(0);
});

test("restores the path after a reload", async ({ page }) => {
  await pathData(page).fill("M40 40 L200 120");
  await pathData(page).blur();
  await page.waitForTimeout(400); // persistence is debounced
  await page.reload();
  await expect(pathData(page)).toHaveValue("M40 40 L200 120");
});

test("dragging a point is one undo step, and dragging empty canvas pans instead of adding", async ({ page }) => {
  await pathData(page).fill("M100 100 L300 100");
  await pathData(page).blur();
  const anchor = page.locator('[data-anchor="0:1"]');
  const a = (await anchor.boundingBox())!;
  const cx = a.x + a.width / 2;
  const cy = a.y + a.height / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(cx + i * 12, cy + i * 12);
  await page.mouse.up();
  const dragged = await pathData(page).inputValue();
  expect(dragged).not.toBe("M100 100 L300 100");

  await page.keyboard.press("Control+z");
  await expect(pathData(page)).toHaveValue("M100 100 L300 100");

  const canvas = (await page.getByRole("application").boundingBox())!;
  await page.mouse.move(canvas.x + 30, canvas.y + canvas.height - 30);
  await page.mouse.down();
  await page.mouse.move(canvas.x + 130, canvas.y + canvas.height - 80, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator("[data-anchor]")).toHaveCount(2);
  await expect(pathData(page)).toHaveValue("M100 100 L300 100");
});
