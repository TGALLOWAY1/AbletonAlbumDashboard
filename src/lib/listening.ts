import { differenceInCalendarDays } from "date-fns";

/**
 * Where a song stands as something to listen to (migration 0042,
 * `track_listens`). Pure: every state here is read off two timestamps and
 * the clock, so nothing has to be reset at midnight and nothing can be left
 * saying "heard today" tomorrow.
 *
 * The habit this supports is hearing each pinned song once a day. That is
 * the whole rule — a day is the reader's calendar day, so the caller passes
 * `now` from the browser, never from the server (see `useIsClient`).
 */
export const LISTEN_OVERDUE_DAYS = 3;

export type ListeningState =
  /** Nothing to hear: no bounce has been uploaded. */
  | "no_bounce"
  /** A bounce newer than the last listen — or one never listened to. */
  | "new_bounce"
  | "heard_today"
  /** Heard recently, not yet today. */
  | "due"
  /** Not heard for `LISTEN_OVERDUE_DAYS` or more. */
  | "overdue";

export type ListeningInput = {
  /** When the newest bounce was uploaded. Null when there is none. */
  latestBounceAt: string | null;
  /** The newest listen. Null when the song has never been listened to here. */
  lastListenedAt: string | null;
};

export type ListeningStatus = {
  state: ListeningState;
  /** Calendar days since the last listen. Null when there was none. */
  daysSince: number | null;
};

function parse(iso: string | null): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function listeningStatus(input: ListeningInput, now: Date): ListeningStatus {
  const bounce = parse(input.latestBounceAt);
  const listened = parse(input.lastListenedAt);
  const daysSince = listened ? Math.max(0, differenceInCalendarDays(now, listened)) : null;

  if (!bounce) return { state: "no_bounce", daysSince };
  if (!listened || listened.getTime() < bounce.getTime()) {
    return { state: "new_bounce", daysSince };
  }
  if (daysSince === 0) return { state: "heard_today", daysSince };
  if (daysSince != null && daysSince >= LISTEN_OVERDUE_DAYS) return { state: "overdue", daysSince };
  return { state: "due", daysSince };
}

/** The line under a song's name: what to know, in a few words. */
export function listeningText(status: ListeningStatus): string {
  switch (status.state) {
    case "no_bounce":
      return "No bounce yet";
    case "new_bounce":
      return status.daysSince == null ? "Not listened to yet" : "New bounce to hear";
    case "heard_today":
      return "Heard today";
    case "due":
      return status.daysSince === 1 ? "Heard yesterday" : `Heard ${status.daysSince} days ago`;
    case "overdue":
      return `Not heard for ${status.daysSince} days`;
  }
}

/** Is there something to listen to that has not been heard today? */
export function wantsListen(status: ListeningStatus): boolean {
  return status.state === "new_bounce" || status.state === "due" || status.state === "overdue";
}

/**
 * The order to listen in: what has waited longest first. A new bounce leads
 * (it is the reason to listen at all), then overdue, then merely due; songs
 * heard today and songs with nothing to hear sink to the bottom. Stable
 * within a state, so the pipeline's own order breaks ties.
 */
const STATE_RANK: Record<ListeningState, number> = {
  new_bounce: 0,
  overdue: 1,
  due: 2,
  heard_today: 3,
  no_bounce: 4,
};

export function byListeningNeed<T extends { status: ListeningStatus }>(rows: readonly T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        STATE_RANK[a.row.status.state] - STATE_RANK[b.row.status.state] || a.index - b.index,
    )
    .map((entry) => entry.row);
}

export type ListeningSummary = {
  /** Songs that have a bounce — the only ones that can be heard. */
  listenable: number;
  heardToday: number;
  overdue: number;
};

export function summarizeListening(statuses: readonly ListeningStatus[]): ListeningSummary {
  return {
    listenable: statuses.filter((s) => s.state !== "no_bounce").length,
    heardToday: statuses.filter((s) => s.state === "heard_today").length,
    overdue: statuses.filter((s) => s.state === "overdue").length,
  };
}

/**
 * Two plays of one song within this long are one listening pass. Without it
 * a pause, a seek back and a second press of Play would log three.
 */
export const LISTEN_DEDUPE_MINUTES = 30;

/** Seconds of playback before a visit counts as having listened. */
export const LISTEN_AFTER_SECONDS = 20;
