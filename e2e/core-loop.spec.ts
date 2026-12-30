import { expect, test, type Page } from "@playwright/test";
import { settled, visit } from "./support/page";
import { admin } from "./support/stack";

/**
 * The loop the app exists for, start to finish, on an empty studio:
 * add a song, give it a task, sit down to a session, stop, hand off, and find
 * what happened in the song's log.
 *
 * Every step here crosses the browser, a server action, PostgREST and a real
 * Postgres with all the migrations applied — the seams the unit tests cannot
 * reach. The steps share one song, so they run in order and stop at the
 * first failure.
 */
test.describe.configure({ mode: "serial" });

const SONG = "Smoke Test Song";
const TASK = "Rewrite the bassline";
const CHANGED = "New bass fill before the break";
const NEXT = "Automate the filter on the lead";
const EXTRA = "Bounce a rough mix";

let trackId = "";

async function openTrack(page: Page) {
  await visit(page, `/tracks/${trackId}`);
  await expect(page.getByRole("heading", { level: 1, name: SONG })).toBeVisible();
}

test("an empty studio offers one thing: add your first song", async ({ page }) => {
  await visit(page, "/");
  const firstSong = page.getByRole("region", { name: "Add your first song" });
  await expect(firstSong).toBeVisible();
  // One card, not ten widgets each saying they have nothing to show.
  await expect(page.locator(".dash-grid")).toHaveCount(0);

  await firstSong.getByRole("link", { name: "Add a song" }).click();
  await expect(page).toHaveURL(/\/tracks\/new$/);
});

test("a new song is created, opened and pinned", async ({ page }) => {
  await visit(page, "/tracks/new");
  await page.getByLabel("Name").fill(SONG);
  await page.getByRole("button", { name: "Create track" }).click();

  await expect(page).toHaveURL(/\/tracks\/[0-9a-f-]{36}$/);
  await settled(page);
  trackId = new URL(page.url()).pathname.split("/").pop() ?? "";
  await expect(page.getByRole("heading", { level: 1, name: SONG })).toBeVisible();

  // An active song is pinned while there is room, so the dashboard is not
  // left empty behind it.
  await expect(page.getByRole("button", { name: `Unpin ${SONG} from the dashboard` })).toBeVisible();
  // Nobody has pointed it anywhere, so it is at the start — and unestimated,
  // which is not the same as zero hours.
  await expect(page.getByRole("radio", { name: "Ideation" })).toBeChecked();
  await expect(page.getByRole("button", { name: /is unestimated/ })).toBeVisible();

  const { data } = await admin().from("tracks").select("name, status, pinned_at").eq("id", trackId).single();
  expect(data).toMatchObject({ name: SONG, status: "active" });
  expect(data?.pinned_at).not.toBeNull();
});

test("the dashboard now shows the song instead of the first-run card", async ({ page }) => {
  await visit(page, "/");
  await expect(page.getByRole("region", { name: "Add your first song" })).toHaveCount(0);
  await expect(page.locator(".dash-grid")).toBeVisible();
  await expect(page.getByRole("main").getByText(SONG).first()).toBeVisible();
});

test("a task added on the track page is the song's next action", async ({ page }) => {
  await openTrack(page);
  await page.getByPlaceholder("Add a task…").fill(TASK);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await expect(page.getByRole("button", { name: TASK, exact: true })).toBeVisible();
  await expect(page.getByText("1 open")).toBeVisible();

  // Survives a reload: it was stored, not just drawn optimistically.
  await page.reload();
  await settled(page);
  await expect(page.getByRole("button", { name: TASK, exact: true })).toBeVisible();
});

test("a session is started, stopped and handed off", async ({ page }) => {
  await openTrack(page);
  await page.getByRole("main").getByRole("link", { name: "Start focus session", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/focus/${trackId}`));
  await settled(page);

  // The runner opens already planned, and the plan is the top of the list.
  const plan = page.getByRole("region", { name: "Session plan" });
  await expect(plan.getByText(TASK).first()).toBeVisible();

  await page.getByRole("button", { name: /Start \d+-minute session/ }).click();
  await expect(page.getByRole("button", { name: "Stop & log" })).toBeVisible();
  await expect(page.getByLabel("This session's goal")).toHaveValue(TASK);

  // Let the clock move so the session has a length worth recording.
  await expect(page.getByText(/00:00:0[2-9]/).first()).toBeVisible();
  await page.getByRole("button", { name: "Stop & log" }).click();

  await expect(page).toHaveURL(/\/focus\/log$/);
  await expect(page.getByRole("heading", { level: 1, name: "Wrap up" })).toBeVisible();
  await page.getByRole("button", { name: "Reached it" }).click();
  await page.getByLabel("What changed?").fill(CHANGED);
  await page.getByRole("combobox", { name: "Next action" }).fill(NEXT);
  await page.getByLabel("Hours remaining").fill("6");
  await page.getByRole("button", { name: "Save session" }).click();

  // Saving leaves the wrap-up; it is a finished page, not one to come back to.
  await expect(page).not.toHaveURL(/\/focus\/log$/);

  const db = admin();
  const { data: sessions } = await db
    .from("sessions")
    .select("status, improved, goal, goal_achieved, handoff_next, workflow, ended_at")
    .eq("track_id", trackId);
  expect(sessions).toHaveLength(1);
  expect(sessions?.[0]).toMatchObject({
    status: "completed",
    improved: CHANGED,
    goal: TASK,
    goal_achieved: true,
    handoff_next: NEXT,
  });
  expect(sessions?.[0].ended_at).not.toBeNull();

  // Reaching the goal ticked the task it was seeded from; the hand-off's
  // next action is now the whole open list, and so the top of it. The
  // estimate was written to the log as typed, not calculated.
  const { data: tasks } = await db
    .from("actions")
    .select("description, completed_at")
    .eq("track_id", trackId)
    .order("created_at", { ascending: true });
  expect(tasks?.map((t) => [t.description, t.completed_at !== null])).toEqual([
    [TASK, true],
    [NEXT, false],
  ]);
  const { data: estimates } = await db.from("track_estimates").select("hours").eq("track_id", trackId);
  expect(estimates?.map((e) => Number(e.hours))).toEqual([6]);
});

test("the track page shows what the session left behind", async ({ page }) => {
  await openTrack(page);
  // The log's row for the session says what changed, not just when.
  await expect(page.getByText(CHANGED).first()).toBeVisible();
  // The next action from the hand-off is the task list now.
  await expect(page.getByRole("button", { name: /^Reorder "/ })).toHaveAccessibleName(
    new RegExp(`Reorder "${NEXT}", position 1 of 1`),
  );
  // And the estimate is on the header, where a percentage used to be.
  await expect(page.getByRole("main").getByText(/6\s?h/).first()).toBeVisible();
});

test("ticking a task takes it off the open list", async ({ page }) => {
  await openTrack(page);
  await page.getByPlaceholder("Add a task…").fill(EXTRA);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("2 open")).toBeVisible();
  // The row is drawn before it is stored, and a tick on a row with no id yet
  // is ignored by design. Its drag handle is disabled for exactly that long.
  await expect(page.getByRole("button", { name: new RegExp(`^Reorder "${EXTRA}"`) })).toBeEnabled();

  const row = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: EXTRA, exact: true }) });
  await row.getByRole("checkbox", { name: "Mark done" }).click();
  await expect(page.getByText("1 open")).toBeVisible();

  await expect
    .poll(async () => {
      const { data } = await admin()
        .from("actions")
        .select("completed_at")
        .eq("track_id", trackId)
        .eq("description", EXTRA)
        .single();
      return data?.completed_at ?? null;
    })
    .not.toBeNull();
  // It leaves the open list, and the hand-off's task is the list again.
  await expect(page.getByRole("button", { name: /^Reorder "/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Reorder "/ })).toHaveAccessibleName(
    new RegExp(`Reorder "${NEXT}", position 1 of 1`),
  );
  // What was ticked is in the song's log, with the session.
  await expect(page.getByText(EXTRA).first()).toBeVisible();
});

test("moving the milestone is stored as the song's own pointer", async ({ page }) => {
  await openTrack(page);
  await page.getByRole("radio", { name: "Arrangement" }).click();
  await expect(page.getByRole("radio", { name: "Arrangement" })).toBeChecked();
  await expect
    .poll(async () => {
      const { data } = await admin().from("tracks").select("milestone").eq("id", trackId).single();
      return data?.milestone;
    })
    .toBe("arrangement");
});
