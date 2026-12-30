import { expect, type Page } from "@playwright/test";

/**
 * Wait until the page has finished streaming in.
 *
 * These pages are sent in pieces: the shell first, then each slow section as
 * its data arrives. A late piece is delivered as a hidden `<div id="S:…">`
 * and swapped into place a moment later, so for that moment the page holds
 * the section twice — and "the Add a task field" names two elements. A
 * person never sees it; a test that looks the instant the page loads does.
 * When no such block is left, what is on screen is all there is.
 *
 * It deliberately does *not* wait for the network to go quiet. A change made
 * while the page is still fetching its links ahead has to work too — that is
 * the window in which Next 16.2 left a saved change on screen as "saving"
 * (docs/testing.md, "What the browser tests found").
 */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
}

/** `page.goto`, then wait for the stream to finish. */
export async function visit(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await settled(page);
}
