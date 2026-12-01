import { test as base, expect } from "@playwright/test";

// Every test gets a `page` that fails automatically if the app throws an
// uncaught error or logs a console.error while it runs -- this is the main
// value of an E2E suite for a codebase with almost no unit-testable UI logic
// (see src/*.test.js instead for the pure-function coverage): most real
// regressions here have been silent runtime errors (a missing import, a
// prop renamed in one file but not its call site), not wrong output.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (msg) => {
      // "Failed to load resource" is Chrome's own generic network-failure
      // log for any sub-resource (a blocked/slow CDN, a flaky connection),
      // not a signal about app code (e.g. an audio clip blocked in a
      // locked-down sandbox network). Everything else still fails the
      // test, including a real JS error merely logged via console.error.
      if (msg.type() === "error" && !/Failed to load resource/.test(msg.text())) {
        errors.push(`console.error: ${msg.text()}`);
      }
    });
    // Playwright fixture callback, not a React hook.
    // oxlint-disable-next-line react-hooks/rules-of-hooks
    await use(page);
    expect(errors, `Unexpected console/page errors:\n${errors.join("\n")}`).toEqual([]);
  },
});

export { expect };

// Dismisses the first-launch Spotlight tour if it's showing -- every test
// that isn't specifically about the tour itself wants a clean Home screen.
export async function skipTour(page) {
  // The tour can mount a moment after the page does, so wait briefly for
  // it rather than checking once; a page that won't show it (already
  // dismissed) just costs the short wait.
  const skip = page.locator('button:has-text("Skip")');
  try {
    await skip.waitFor({ state: "visible", timeout: 2500 });
  } catch {
    return;
  }
  await skip.click();
}
