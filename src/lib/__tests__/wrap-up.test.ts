import { describe, expect, it } from "vitest";
import { PRODUCTION_ACTIVITIES } from "@/lib/production-activities";
import { loggedWindow, readWrapUpDraft } from "@/lib/wrap-up";

const HOUR = 60 * 60 * 1000;
const STOPPED = Date.UTC(2026, 11, 30, 18, 45, 0);

describe("loggedWindow", () => {
  it("ends when the session was stopped and starts the time worked before that", () => {
    const window = loggedWindow({
      stoppedAtMs: STOPPED,
      accumulatedMs: 2 * HOUR,
      openedAtMs: STOPPED + 5_000,
    });
    expect(window.endedAt.getTime()).toBe(STOPPED);
    expect(window.startedAt.getTime()).toBe(STOPPED - 2 * HOUR);
  });

  it("does not move when the page is opened again later", () => {
    const first = loggedWindow({ stoppedAtMs: STOPPED, accumulatedMs: HOUR, openedAtMs: STOPPED + 1_000 });
    const reloaded = loggedWindow({ stoppedAtMs: STOPPED, accumulatedMs: HOUR, openedAtMs: STOPPED + 3 * HOUR });
    expect(reloaded).toEqual(first);
  });

  // What a reload used to save: the page rendered before the session came
  // back from storage, froze "now" with no time worked, and stored that.
  it("is as long as the time worked, never zero for a session that ran", () => {
    const window = loggedWindow({ stoppedAtMs: STOPPED, accumulatedMs: 90 * 60_000, openedAtMs: STOPPED + HOUR });
    expect(window.endedAt.getTime() - window.startedAt.getTime()).toBe(90 * 60_000);
  });

  it("leaves a pause out, rather than counting it", () => {
    // Stopped three hours after starting, having worked two of them.
    const window = loggedWindow({ stoppedAtMs: STOPPED, accumulatedMs: 2 * HOUR, openedAtMs: STOPPED });
    expect(window.startedAt.getTime()).toBe(STOPPED - 2 * HOUR);
  });

  it("uses the page's opening for a session that was never stopped", () => {
    const opened = STOPPED + 10_000;
    const window = loggedWindow({ stoppedAtMs: null, accumulatedMs: HOUR, openedAtMs: opened });
    expect(window.endedAt.getTime()).toBe(opened);
    expect(window.startedAt.getTime()).toBe(opened - HOUR);
  });

  it("is not thrown by a stop time or a length that storage mangled", () => {
    const opened = STOPPED;
    expect(loggedWindow({ stoppedAtMs: Number.NaN, accumulatedMs: HOUR, openedAtMs: opened }).endedAt.getTime()).toBe(opened);
    const negative = loggedWindow({ stoppedAtMs: STOPPED, accumulatedMs: -5, openedAtMs: opened });
    expect(negative.startedAt.getTime()).toBe(STOPPED);
  });
});

describe("readWrapUpDraft", () => {
  const activities = Object.fromEntries(
    PRODUCTION_ACTIVITIES.map((a, i) => [a.key, { minutes: i === 0 ? 45 : 0, note: i === 0 ? "bass" : "" }]),
  );

  it("is empty for a session that never reached the wrap-up", () => {
    expect(readWrapUpDraft(undefined)).toEqual({});
    expect(readWrapUpDraft(null)).toEqual({});
    expect(readWrapUpDraft("draft")).toEqual({});
  });

  it("gives back what was filled in", () => {
    const draft = {
      whatChanged: "Tightened the low end",
      nextAction: "Print the stems",
      hours: "3.5",
      note: "Monitors were too loud",
      goalAchieved: true,
      progressImpact: 4,
      enjoyment: 5,
      activities,
    };
    expect(readWrapUpDraft(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
  });

  it("keeps a field that was deliberately emptied apart from one never touched", () => {
    const draft = readWrapUpDraft({ whatChanged: "", goalAchieved: null });
    expect(draft).toEqual({ whatChanged: "", goalAchieved: null });
    expect("nextAction" in draft).toBe(false);
  });

  it("drops anything that is not the shape it wrote", () => {
    expect(
      readWrapUpDraft({
        whatChanged: 7,
        nextAction: ["x"],
        hours: 3.5,
        goalAchieved: "yes",
        progressImpact: "4",
        enjoyment: Number.NaN,
        unknown: "kept?",
      }),
    ).toEqual({});
  });

  it("drops a time split with a hole in it, whole", () => {
    const [first] = PRODUCTION_ACTIVITIES;
    const missing = { ...activities };
    delete missing[first.key];
    expect(readWrapUpDraft({ activities: missing })).toEqual({});
    expect(readWrapUpDraft({ activities: { ...activities, [first.key]: { minutes: -1, note: "" } } })).toEqual({});
    expect(readWrapUpDraft({ activities: { ...activities, [first.key]: { minutes: "45", note: "" } } })).toEqual({});
  });
});
