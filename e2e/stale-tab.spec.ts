import { expect, test, type Page } from "@playwright/test";
import { settled, visit } from "./support/page";
import { admin, ensureTrack } from "./support/stack";

/**
 * A page left open across an update, and the save it then cannot make.
 *
 * A page calls the server by the names its own build gave the server's
 * functions. After a deploy those names can be different, so a tab that was
 * opened before it asks for something the server no longer has by that name
 * and is turned away before anything runs. That is what happened the first
 * time the app was updated with a tab still open on a song: "Log past
 * session" answered with `Server Action "40…" was not found on the server`,
 * for three seconds, and nothing was saved.
 *
 * It cannot be prevented from here — the old page is already loaded — so
 * these are about the way out: the page says what happened, offers the
 * reload that fixes it, and the reload costs nothing that was entered.
 * See docs/conventions.md, "A page from before the last update".
 */

const SONG = "Stale Tab Song";
const GOAL = "Balance the kick and the bass";
const OWNER_ID = "00000000-0000-0000-0000-000000000001";

let trackId = "";

test.beforeAll(async () => {
  const db = admin();
  trackId = await ensureTrack(SONG, db);
  const { data: tasks } = await db.from("actions").select("id").eq("track_id", trackId);
  if (!tasks?.length) {
    const made = await db
      .from("actions")
      .insert({ track_id: trackId, owner_id: OWNER_ID, description: GOAL });
    if (made.error) throw new Error(`Could not add a task: ${made.error.message}`);
  }
});

/**
 * Make this page behave as one from an older build does: every server
 * action it sends carries an id the server has never heard of. The server's
 * answer — and so everything the page then does — is the real one.
 * Returns the way back to a page the server recognises.
 */
async function becomeOutOfDate(page: Page): Promise<() => Promise<void>> {
  const everything = "**/*";
  await page.route(everything, async (route) => {
    const request = route.request();
    const headers = request.headers();
    if (request.method() !== "POST" || !headers["next-action"]) {
      await route.continue();
      return;
    }
    await route.continue({
      headers: { ...headers, "next-action": `40${"0".repeat(40)}` },
    });
  });
  return () => page.unroute(everything);
}

const toasts = (page: Page) => page.locator("[data-toast-region]");

/** The message, as the person reads it — and none of the framework's. */
async function expectOutOfDateMessage(page: Page, promise: RegExp): Promise<void> {
  await expect(toasts(page)).toContainText("Finish Five was updated after you opened this page");
  await expect(toasts(page)).toContainText(promise);
  await expect(toasts(page)).not.toContainText(/Server Action|nextjs\.org|Minified/);
  await expect(toasts(page).getByRole("button", { name: "Reload" })).toBeVisible();
}

async function reloadFromTheMessage(page: Page): Promise<void> {
  await Promise.all([
    page.waitForEvent("load"),
    toasts(page).getByRole("button", { name: "Reload" }).click(),
  ]);
  await settled(page);
}

const sessionsOnTrack = async () => {
  const { data, error } = await admin()
    .from("sessions")
    .select("started_at, ended_at, duration_seconds, improved, handoff_next, goal_achieved, notes_md")
    .eq("track_id", trackId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data;
};

test("a timed session survives the reload an out-of-date page needs", async ({ page }) => {
  await visit(page, `/focus/${trackId}`);
  await page.getByRole("button", { name: /Start \d+-minute session/ }).click();
  await expect(page.getByText(/00:00:0[3-9]/).first()).toBeVisible();
  await page.getByRole("button", { name: "Stop & log" }).click();
  const stoppedBy = Date.now();

  await expect(page.getByRole("heading", { level: 1, name: "Wrap up" })).toBeVisible();
  await page.getByRole("button", { name: "Not yet" }).click();
  await page.getByLabel("What changed?").fill("Tightened the low end");
  await page.getByRole("combobox", { name: "Next action" }).fill("Print the stems");
  await page.getByLabel("Hours remaining").fill("4");

  const upToDateAgain = await becomeOutOfDate(page);
  await page.getByRole("button", { name: "Save session" }).click();

  await expectOutOfDateMessage(page, /Your session and what you filled in here are kept/);
  // Asking again does not stack a second copy of the same explanation.
  await page.getByRole("button", { name: "Save session" }).click();
  await expect(toasts(page).getByRole("button", { name: "Reload" })).toHaveCount(1);
  // Turned away, not half done: the page stays put and nothing was stored.
  await expect(page).toHaveURL(/\/focus\/log$/);
  expect(await sessionsOnTrack()).toHaveLength(0);

  // A person reads the message before acting on it. The session must still
  // be as long as it was, and have ended when it ended — not at the reload.
  await page.waitForTimeout(3000);
  await upToDateAgain();
  await reloadFromTheMessage(page);
  const reloadedAt = Date.now();

  await expect(page.getByRole("heading", { level: 1, name: "Wrap up" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Not yet" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("What changed?")).toHaveValue("Tightened the low end");
  await expect(page.getByRole("combobox", { name: "Next action" })).toHaveValue("Print the stems");
  await expect(page.getByLabel("Hours remaining")).toHaveValue("4");

  await page.getByRole("button", { name: "Save session" }).click();
  await expect(page).not.toHaveURL(/\/focus\/log$/);

  const stored = await sessionsOnTrack();
  expect(stored).toHaveLength(1);
  const [session] = stored;
  expect(session).toMatchObject({
    improved: "Tightened the low end",
    handoff_next: "Print the stems",
    goal_achieved: false,
  });
  // It ran for a few seconds and was stopped before the reload. A reloaded
  // wrap-up used to store it as zero seconds long, ending at the reload.
  expect(session.duration_seconds).toBeGreaterThanOrEqual(3);
  expect(session.duration_seconds).toBeLessThan(30);
  const ended = new Date(session.ended_at).getTime();
  expect(ended).toBeLessThanOrEqual(stoppedBy);
  expect(reloadedAt - ended).toBeGreaterThanOrEqual(3000);

  const { data: estimates } = await admin().from("track_estimates").select("hours").eq("track_id", trackId);
  expect(estimates?.map((e) => Number(e.hours))).toEqual([4]);
});

test("the session form keeps what was entered across that reload", async ({ page }) => {
  await visit(page, `/tracks/${trackId}`);
  await page.getByRole("button", { name: "Log past session" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Duration (minutes)").fill("90");
  await form.getByLabel("Notes for next session").fill("Resample the pad an octave down");

  const before = (await sessionsOnTrack()).length;
  const upToDateAgain = await becomeOutOfDate(page);
  await form.getByRole("button", { name: "Save session" }).click();

  await expectOutOfDateMessage(page, /What you entered is kept — open this form again after reloading/);
  // The form is still there to copy from, and nothing was stored.
  await expect(form).toBeVisible();
  expect(await sessionsOnTrack()).toHaveLength(before);

  await upToDateAgain();
  await reloadFromTheMessage(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Log past session" }).click();
  await expect(form.getByLabel("Duration (minutes)")).toHaveValue("90");
  await expect(form.getByLabel("Notes for next session")).toHaveValue("Resample the pad an octave down");
  await expect(toasts(page)).toContainText("Back as you left it");

  await form.getByRole("button", { name: "Save session" }).click();
  await expect(form).toHaveCount(0);

  const stored = await sessionsOnTrack();
  expect(stored).toHaveLength(before + 1);
  expect(stored.at(-1)).toMatchObject({
    duration_seconds: 90 * 60,
    notes_md: "Resample the pad an octave down",
  });

  // Saved is done: the next session logged here starts from an empty form.
  await page.getByRole("button", { name: "Log past session" }).click();
  await expect(form.getByLabel("Duration (minutes)")).toHaveValue("");
  await expect(form.getByLabel("Notes for next session")).toHaveValue("");
});

test("a refusal the build cannot word is not shown in the framework's words", async ({ page }) => {
  // A production build does not send the browser the message a server action
  // threw — here, that the track is gone. Until those refusals are returned
  // rather than thrown, the page says plainly that it did not save.
  const doomed = await ensureTrack("Stale Tab Song, Deleted Meanwhile");
  await visit(page, `/tracks/${doomed}`);
  await page.getByRole("button", { name: "Log past session" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Duration (minutes)").fill("20");

  const gone = await admin().from("tracks").delete().eq("id", doomed);
  expect(gone.error).toBeNull();

  await form.getByRole("button", { name: "Save session" }).click();
  await expect(toasts(page)).toContainText("That did not save. Please try again.");
  await expect(toasts(page)).not.toContainText(/Minified|react\.dev|digest/i);
  await expect(form).toBeVisible();
});
