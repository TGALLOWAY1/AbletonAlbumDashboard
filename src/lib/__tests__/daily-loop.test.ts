import { readFileSync } from "node:fs";
import path from "node:path";
import { compile } from "tailwindcss";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { carrySessionNotes, MAX_WHAT_CHANGED_LENGTH } from "@/lib/handoff";
import { createHoldQueue } from "@/lib/hold-queue";
import { APP_CHROME, MOBILE_NAV_HEIGHT_REM } from "@/lib/layout-chrome";
import { FOCUS_START_PARAM, focusHref } from "@/lib/session-kinds";

// The loop a producer runs every day: open the app, start a session, stop
// it, say what happened, see it in the song's log. Each step used to cost
// more than it should — Start was a scroll away, the wrap-up was a long form,
// a mis-tapped delete was final, and the log said when but not what. These
// tests hold the rules that fixed that.

const REPO_ROOT = path.resolve(__dirname, "../../..");

function source(file: string) {
  return readFileSync(path.join(REPO_ROOT, file), "utf8");
}

/** The code alone — comments explain the rules and so name them. */
function code(file: string) {
  return source(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

describe("a held delete can be taken back until it is sent", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("carries the action out once, when the time runs out", () => {
    const queue = createHoldQueue(5000);
    const sent = vi.fn();
    queue.hold("a", sent);
    expect(queue.has("a")).toBe(true);
    vi.advanceTimersByTime(4999);
    expect(sent).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(queue.has("a")).toBe(false);
  });

  it("never carries out an action that was taken back", () => {
    const queue = createHoldQueue(5000);
    const sent = vi.fn();
    queue.hold("a", sent);
    vi.advanceTimersByTime(3000);
    expect(queue.cancel("a")).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(sent).not.toHaveBeenCalled();
  });

  it("says so when Undo arrives too late", () => {
    // The caller un-hides the row only on `true`. A row brought back after
    // its delete was sent would be a row that vanishes on the next refresh.
    const queue = createHoldQueue(5000);
    queue.hold("a", () => {});
    vi.advanceTimersByTime(5000);
    expect(queue.cancel("a")).toBe(false);
    expect(queue.cancel("never-held")).toBe(false);
  });

  it("does not restart the clock when the same id is held twice", () => {
    const queue = createHoldQueue(5000);
    const first = vi.fn();
    const second = vi.fn();
    queue.hold("a", first);
    vi.advanceTimersByTime(4000);
    queue.hold("a", second);
    vi.advanceTimersByTime(1000);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it("sends everything still waiting when the caller is going away", () => {
    const queue = createHoldQueue(5000);
    const expired = vi.fn();
    queue.hold("a", expired);
    queue.hold("b", expired);
    queue.hold("c", expired);
    queue.cancel("b");

    const flushed: string[] = [];
    queue.flush((id) => flushed.push(id));
    expect(flushed).toEqual(["a", "c"]);

    // Flushed is sent: the timers must not send it a second time.
    vi.advanceTimersByTime(60_000);
    expect(expired).not.toHaveBeenCalled();
    queue.flush((id) => flushed.push(id));
    expect(flushed).toEqual(["a", "c"]);
  });

  it("is what the task list deletes through", () => {
    const list = code("src/components/mobile/track-todo-list.tsx");
    expect(list).toContain("createHoldQueue(");
    // Undo only un-hides a row whose delete was really cancelled.
    expect(list).toMatch(/if \(held\.cancel\(id\)\) release\(id\)/);
    // Leaving the page sends what is held rather than dropping it.
    expect(list).toContain("visibilitychange");
    expect(list).toMatch(/held\.flush\(/);
  });
});

describe("session notes are carried into the wrap-up, once", () => {
  it("become “what changed” for a session on a song", () => {
    expect(carrySessionNotes({ notes: "New bass fill", hasTrack: true })).toEqual({
      whatChanged: "New bass fill",
      note: "",
    });
  });

  it("stay the session's note when there is no song to hand off to", () => {
    expect(carrySessionNotes({ notes: "Sorted samples", hasTrack: false })).toEqual({
      whatChanged: "",
      note: "Sorted samples",
    });
  });

  it("stay a note when they are too long for “what changed”", () => {
    // The save rejects more than the column's limit; long notes must not
    // turn into a failed save or be cut.
    const long = "x".repeat(MAX_WHAT_CHANGED_LENGTH + 1);
    expect(carrySessionNotes({ notes: long, hasTrack: true })).toEqual({
      whatChanged: "",
      note: long,
    });
    const fits = "x".repeat(MAX_WHAT_CHANGED_LENGTH);
    expect(carrySessionNotes({ notes: fits, hasTrack: true }).whatChanged).toBe(fits);
  });

  it("is never in both places", () => {
    for (const hasTrack of [true, false]) {
      for (const notes of ["", "short", "y".repeat(5000), null, undefined]) {
        const out = carrySessionNotes({ notes, hasTrack });
        expect(out.whatChanged === "" || out.note === "").toBe(true);
        expect(out.whatChanged + out.note).toBe(notes ?? "");
      }
    }
  });

  it("matches the limit the save action enforces", () => {
    expect(source("src/app/actions/sessions.ts")).toContain(
      `improved: z.string().max(${MAX_WHAT_CHANGED_LENGTH})`,
    );
  });
});

describe("“Resume production” starts the session, once", () => {
  it("puts the start flag on the link only when asked", () => {
    expect(focusHref("t1")).toBe("/focus/t1");
    expect(focusHref("t1", { start: true })).toBe(`/focus/t1?${FOCUS_START_PARAM}=1`);
    expect(focusHref("t1", { kind: "mixing", minutes: 45, start: true })).toBe(
      `/focus/t1?kind=mixing&minutes=45&${FOCUS_START_PARAM}=1`,
    );
  });

  it("is what the Current Track card links with", () => {
    const card = code("src/components/dashboard/widgets/current-track.tsx");
    expect(card.match(/focusHref\(track\.id, \{ start: true \}\)/g)).toHaveLength(2);
    expect(card).not.toContain("href={`/focus/${track.id}`}");
  });

  it("is read from the live URL and removed before the session starts", () => {
    const runner = code("src/components/focus-runner.tsx");
    const effect = runner.slice(
      runner.indexOf("const startFlagRead"),
      runner.indexOf("const activeFocusPath"),
    );
    // Not a prop from the server page: the router restores that page's
    // rendered copy on Back, flag and all.
    expect(runner).not.toMatch(/autoStart/);
    expect(effect).toContain("window.location.href");
    // Waits for a stored session to be restored, so it cannot overwrite one.
    expect(effect).toContain("ctx.isHydrated");
    const removed = effect.indexOf(`searchParams.delete(FOCUS_START_PARAM)`);
    const replaced = effect.indexOf("history.replaceState");
    const started = effect.indexOf("start()");
    expect(removed).toBeGreaterThan(-1);
    expect(replaced).toBeGreaterThan(removed);
    expect(started).toBeGreaterThan(replaced);
  });
});

describe("Cancel on the “session started” toast", () => {
  it("cannot throw away a session that was already stopped", () => {
    // The toast outlives a quick Stop by a few seconds and is drawn on every
    // page. A plain `reset` there would discard a session waiting to be
    // logged.
    const runner = code("src/components/focus-runner.tsx");
    expect(runner).toContain('action: { label: "Cancel", onClick: ctx.cancelStart }');

    const provider = code("src/components/focus-session-provider.tsx");
    const cancel = provider.slice(
      provider.indexOf("const cancelStart"),
      provider.indexOf("const setTodos"),
    );
    expect(cancel).toMatch(
      /prev\.phase === "running" \|\| prev\.phase === "paused" \? INITIAL_STATE : prev/,
    );
  });
});

describe("the phone's action bar", () => {
  const utilities = APP_CHROME.phoneActionBar.split(/\s+/);

  it("is pinned directly above the bottom nav", () => {
    expect(utilities).toContain("max-md:fixed");
    expect(utilities).toContain(
      `max-md:bottom-[calc(${MOBILE_NAV_HEIGHT_REM}rem+env(safe-area-inset-bottom))]`,
    );
  });

  it("changes nothing from md: up, where there is a sidebar and no bottom nav", () => {
    // `inset-x-0` on a desktop would run the bar under the sidebar.
    for (const utility of utilities) expect(utility).toMatch(/^max-md:/);
  });

  it("is used, and marked, by the runner and the wrap-up", () => {
    for (const file of [
      "src/components/focus-runner.tsx",
      "src/components/focus/session-log-page.tsx",
    ]) {
      const text = code(file);
      expect(text).toContain("APP_CHROME.phoneActionBar");
      expect(text).toContain("data-phone-bar");
    }
    expect(code("src/components/session-starters/detail.tsx")).toContain("data-phone-bar");
  });

  it("lifts toasts clear of itself", async () => {
    const css = source("src/app/globals.css");
    const compiler = await compile(css, {
      base: path.join(REPO_ROOT, "src/app"),
      loadStylesheet: async (id, base) => {
        const file =
          id === "tailwindcss"
            ? path.join(REPO_ROOT, "node_modules/tailwindcss/index.css")
            : path.resolve(base, id);
        return { path: file, base: path.dirname(file), content: readFileSync(file, "utf8") };
      },
    });
    const built = compiler.build(["bottom-24"]).replace(/\s+/g, " ");
    const rule = built.match(
      /body:has\(\[data-phone-bar\]\) \[data-toast-region\] \{ bottom: calc\(([\d.]+)rem \+ env\(safe-area-inset-bottom\)\); \}/,
    );
    // One rem term on purpose. Written as a sum of two beside the env(),
    // the dev server's CSS step dropped the rule without a word — which
    // this test cannot see, since it compiles with Tailwind alone.
    expect(rule).not.toBeNull();
    // Nav, then the bar (0.75rem padding either side of a 2.75rem button).
    expect(Number(rule![1])).toBeGreaterThanOrEqual(MOBILE_NAV_HEIGHT_REM + 4.25);
  });

  it("gives a toast a button to press", () => {
    const toast = code("src/components/toast.tsx");
    expect(toast).toContain("action?: ToastAction");
    expect(toast).toMatch(/<button[\s\S]*?t\.action\?\.onClick\(\)/);
  });
});

describe("the track log says what happened, not only when", () => {
  const pane = code("src/components/track/track-log-pane.tsx");

  it("prints what changed, the goal and the hand-off note", () => {
    expect(pane).toContain("session.improved");
    expect(pane).toContain("session.handoff_next");
    expect(pane).toContain("What changed:");
    expect(pane).toContain("Left as next:");
  });

  it("opens a row that only has a hand-off", () => {
    // `hasDetail` decides whether a row is a disclosure at all; a session
    // whose only content is "what changed" must not render as a bare line.
    const hasDetail = pane.slice(pane.indexOf("const hasDetail"), pane.indexOf("const headline"));
    expect(hasDetail).toContain("whatChanged");
    expect(hasDetail).toContain("nextAction");
  });
});
