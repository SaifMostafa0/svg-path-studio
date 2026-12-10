// Captures docs/screenshot.png from a running instance of the app.
// Usage: npm run build && npm start, then `npm run screenshot [url]`.
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3000";
const out = process.argv[3] ?? "docs/screenshot.png";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await page.goto(url);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.locator('[data-anchor="0:1"]').waitFor();
// Select a point so its Bézier handles are visible.
await page.locator('[data-anchor="0:1"]').click();
await page.mouse.move(0, 0);
await page.screenshot({ path: out });
await browser.close();
console.log(`Saved ${out}`);
