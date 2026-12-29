import { expect, test } from "@playwright/test";
import { settled, visit } from "./support/page";
import { admin, ensureTrack } from "./support/stack";

/**
 * The phone's track page is its own route (`/m/[trackId]`), with the three
 * panes behind tabs. The parity rule says what a track can do on one surface
 * it can do on the other; this checks the phone half of the two things the
 * desktop spec does most — adding a task and reading the log — and the two
 * things only a phone can get wrong: the route it lands on, and a page wider
 * than the screen.
 */
test.describe.configure({ mode: "serial" });

const SONG = "Phone Test Song";
const TASK = "Check the mix in the car";

let trackId = "";

test.beforeAll(async () => {
  trackId = await ensureTrack(SONG);
  await admin().from("actions").delete().eq("track_id", trackId);
});

/** No element may make the page wider than the screen: Safari shrinks the whole page to fit. */
async function expectNoSidewaysScroll(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "the page is wider than the screen").toBeLessThanOrEqual(0);
}

test("a track link opens the phone's page, three tabs and all", async ({ page }) => {
  // The address every card and link uses is the desktop one.
  await visit(page, `/tracks/${trackId}`);
  await expect(page).toHaveURL(new RegExp(`/m/${trackId}$`));
  await expect(page.getByRole("heading", { level: 1, name: SONG })).toBeVisible();

  const tabs = page.getByRole("tablist").getByRole("tab");
  await expect(tabs).toHaveText(["Tasks", "Notes", "Log"]);
  await expect(page.getByRole("tab", { name: "Tasks" })).toHaveAttribute("aria-selected", "true");
  await expectNoSidewaysScroll(page);
});

test("a task added on the phone is stored, and is the same list the desktop reads", async ({ page }) => {
  await visit(page, `/m/${trackId}`);
  await page.getByPlaceholder("Add a task…").fill(TASK);
  await page.getByPlaceholder("Add a task…").press("Enter");

  await expect(page.getByRole("button", { name: new RegExp(`^Reorder "${TASK}"`) })).toBeEnabled();
  await expect
    .poll(async () => {
      const { data } = await admin()
        .from("actions")
        .select("description, completed_at")
        .eq("track_id", trackId);
      return data;
    })
    .toEqual([{ description: TASK, completed_at: null }]);
  await expectNoSidewaysScroll(page);
});

test("the tabs change the view without leaving a trail in history", async ({ page }) => {
  await visit(page, "/tracks");
  await page.getByRole("link", { name: SONG }).first().click();
  await expect(page).toHaveURL(new RegExp(`/m/${trackId}$`));
  await settled(page);

  await page.getByRole("tab", { name: "Log" }).click();
  await expect(page).toHaveURL(new RegExp(`/m/${trackId}\\?pane=log$`));
  await expect(page.getByRole("tab", { name: "Log" })).toHaveAttribute("aria-selected", "true");
  await expectNoSidewaysScroll(page);

  await page.getByRole("tab", { name: "Notes" }).click();
  await expect(page).toHaveURL(new RegExp(`/m/${trackId}\\?pane=notes$`));
  await expectNoSidewaysScroll(page);

  // A tab is a change of view, not of place: one Back leaves the track.
  await page.goBack();
  await expect(page).toHaveURL(/\/tracks$/);
});

test("ticking the task on the phone moves it to the log", async ({ page }) => {
  await visit(page, `/m/${trackId}`);
  const row = page.getByRole("listitem").filter({
    has: page.getByRole("button", { name: TASK, exact: true }),
  });
  await row.getByRole("checkbox", { name: "Mark done" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^Reorder "${TASK}"`) })).toHaveCount(0);

  await page.getByRole("tab", { name: "Log" }).click();
  await expect(page.getByText(TASK).first()).toBeVisible();
});
