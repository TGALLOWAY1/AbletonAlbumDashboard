import {
  PRODUCTION_ACTIVITIES,
  type ProductionActivityKey,
} from "@/lib/production-activities";

/**
 * What has been filled in on the wrap-up so far.
 *
 * It is part of the stopped session, not of the page: the session already
 * lives in the tab's storage so that it outlives a reload, and a wrap-up
 * that came back from one with the time intact but every answer blank had
 * kept the cheap half. A reload is also the *cure* for a page that cannot
 * save because it is out of date (`action-errors.ts`), so it has to be safe
 * to take.
 *
 * A key that is absent has not been touched, and the page shows what it
 * would have started with — the notes carried over from the session, the
 * track's next open task, its current estimate. A key that is present is
 * what the person left there, even if that is an empty string.
 */
export type WrapUpDraft = {
  whatChanged?: string;
  nextAction?: string;
  /** As typed. */
  hours?: string;
  note?: string;
  goalAchieved?: boolean | null;
  progressImpact?: number | null;
  enjoyment?: number | null;
  activities?: Record<ProductionActivityKey, { minutes: number; note: string }>;
};

const TEXT_KEYS = ["whatChanged", "nextAction", "hours", "note"] as const;
const RATING_KEYS = ["progressImpact", "enjoyment"] as const;

function readActivities(raw: unknown): WrapUpDraft["activities"] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  const activities = {} as NonNullable<WrapUpDraft["activities"]>;
  for (const { key } of PRODUCTION_ACTIVITIES) {
    const entry = source[key] as { minutes?: unknown; note?: unknown } | null | undefined;
    if (
      !entry ||
      typeof entry.minutes !== "number" ||
      !Number.isFinite(entry.minutes) ||
      entry.minutes < 0 ||
      typeof entry.note !== "string"
    ) {
      // A split with a hole in it is not a split; fall back to the one the
      // page would have offered.
      return undefined;
    }
    activities[key] = { minutes: entry.minutes, note: entry.note };
  }
  return activities;
}

/**
 * A draft as it comes back out of the tab's storage. Storage can be edited
 * by hand and may hold what an older build wrote, so anything that is not
 * the shape above is dropped rather than trusted — a dropped answer is a
 * field to fill in again, a trusted wrong one is a session saved wrong.
 */
export function readWrapUpDraft(raw: unknown): WrapUpDraft {
  if (!raw || typeof raw !== "object") return {};
  const source = raw as Record<string, unknown>;
  const draft: WrapUpDraft = {};
  for (const key of TEXT_KEYS) {
    if (typeof source[key] === "string") draft[key] = source[key];
  }
  for (const key of RATING_KEYS) {
    const value = source[key];
    if (value === null || (typeof value === "number" && Number.isFinite(value))) {
      draft[key] = value;
    }
  }
  if (source.goalAchieved === null || typeof source.goalAchieved === "boolean") {
    draft.goalAchieved = source.goalAchieved;
  }
  const activities = readActivities(source.activities);
  if (activities) draft.activities = activities;
  return draft;
}

/**
 * When a session being wrapped up started and ended.
 *
 * It ended when it was stopped. That is recorded with the session, and it is
 * the only honest answer: the page used to say "now, when this page opened",
 * which is the same moment the first time and a different one after a
 * reload — and after a reload the page first renders before the session has
 * been read back from storage, with no time worked at all. A two-hour
 * session saved from a reloaded page was stored as starting and ending at
 * the reload, zero seconds long.
 *
 * The start is the end less the time worked, so a pause shortens the session
 * rather than being counted — the same definition the starter wrap-up uses.
 *
 * `openedAtMs` is only for a session that got here without being stopped (a
 * paused one, opened by address): it has no stop time, so the page's opening
 * stands in for it.
 */
export function loggedWindow(input: {
  stoppedAtMs: number | null;
  accumulatedMs: number;
  openedAtMs: number;
}): { startedAt: Date; endedAt: Date } {
  const endedMs =
    input.stoppedAtMs != null && Number.isFinite(input.stoppedAtMs)
      ? input.stoppedAtMs
      : input.openedAtMs;
  const workedMs = Math.max(0, input.accumulatedMs);
  return { startedAt: new Date(endedMs - workedMs), endedAt: new Date(endedMs) };
}
