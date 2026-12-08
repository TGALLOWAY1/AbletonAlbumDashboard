import { formatHoursNumber, type EstimatePoint } from "@/lib/estimates";

/**
 * Which way a song's hours-remaining estimate has been moving.
 *
 * It reads the log `track_estimates` already keeps (migration 0040) and
 * nothing else — pure, like `task-order.ts`. The estimate is the user's own
 * and is never calculated, so neither is this: it only compares the figure
 * they hold now with the figure they held a few weeks ago.
 *
 * Three answers, none of them a verdict. An estimate that went **up** is the
 * user learning the song is bigger than it looked, which is information, not
 * failure; the wording everywhere says "grew", never "behind".
 */

/** How far back "a few weeks ago" is. */
export const TREND_WINDOW_DAYS = 28;

/** A change smaller than this is the same estimate, said twice. */
export const TREND_FLAT_HOURS = 0.5;

export type TrendDirection = "converging" | "flat" | "growing";

export type EstimateTrend =
  /** Nobody has estimated this song. Never the same as flat, or as zero. */
  | { state: "none" }
  /** One estimate: a figure, but nothing to compare it with yet. */
  | { state: "single"; current: number; at: string }
  | {
      state: "trend";
      direction: TrendDirection;
      current: number;
      /** The estimate that was current at the start of the window. */
      baseline: number;
      /** `current - baseline`: negative is less work left. */
      delta: number;
      /** When the comparison starts — the moment `baseline` was recorded,
       *  or for a flat trend the moment the estimate last moved. */
      since: string;
      /** The highest the estimate has ever been. */
      peak: number;
    };

const DAY_MS = 86_400_000;

/**
 * The trend of one song's estimates. `points` are oldest first, as
 * `TrackWithDetails.estimates` carries them.
 *
 * The baseline is the estimate that was in force `TREND_WINDOW_DAYS` ago —
 * the last one recorded on or before that day. A song first estimated inside
 * the window is compared with its first estimate instead, so a new song
 * still gets a trend as soon as it has two figures.
 */
export function estimateTrend(points: readonly EstimatePoint[], now: Date): EstimateTrend {
  if (points.length === 0) return { state: "none" };
  const last = points[points.length - 1];
  if (points.length === 1) return { state: "single", current: last.hours, at: last.at };

  const cutoff = now.getTime() - TREND_WINDOW_DAYS * DAY_MS;
  let baseline = points[0];
  for (const point of points) {
    if (new Date(point.at).getTime() <= cutoff) baseline = point;
  }

  const delta = last.hours - baseline.hours;
  const peak = points.reduce((max, p) => Math.max(max, p.hours), 0);
  const direction: TrendDirection =
    Math.abs(delta) < TREND_FLAT_HOURS ? "flat" : delta < 0 ? "converging" : "growing";

  // A flat estimate is "holding since it last moved", which is the newest
  // point when nothing has changed inside the window.
  const since = direction === "flat" && baseline === last ? last.at : baseline.at;
  // When every estimate is older than the window the baseline *is* the
  // current one, and what matters is how long it has sat there.
  return {
    state: "trend",
    direction,
    current: last.hours,
    baseline: baseline.hours,
    delta,
    since,
    peak,
  };
}

/** "today", "3 days", "2 weeks", "5 months" — a span, for "in the last …". */
export function spanText(sinceIso: string, now: Date): string {
  const days = Math.max(0, Math.floor((now.getTime() - new Date(sinceIso).getTime()) / DAY_MS));
  if (days === 0) return "today";
  if (days < 14) return `${days} ${days === 1 ? "day" : "days"}`;
  if (days < 60) return `${Math.round(days / 7)} weeks`;
  return `${Math.round(days / 30)} months`;
}

export const TREND_LABELS: Record<TrendDirection, string> = {
  converging: "Converging",
  flat: "Holding steady",
  growing: "Growing in scope",
};

/**
 * One line for a card: "Down 3 h in 2 weeks", "Holding at ~6 h for 3 weeks",
 * "Up 2 h in 9 days". Null when there is nothing to say yet.
 */
export function trendText(trend: EstimateTrend, now: Date): string | null {
  if (trend.state !== "trend") return null;
  const span = spanText(trend.since, now);
  if (trend.direction === "flat") {
    return span === "today"
      ? `Holding at ~${formatHoursNumber(trend.current)} h`
      : `Holding at ~${formatHoursNumber(trend.current)} h for ${span}`;
  }
  const amount = formatHoursNumber(Math.abs(trend.delta));
  const verb = trend.direction === "converging" ? "Down" : "Up";
  return span === "today" ? `${verb} ${amount} h today` : `${verb} ${amount} h in ${span}`;
}

/**
 * A sentence for the place the trend is the subject (the finish line page).
 * It describes; it does not grade.
 */
export function trendSentence(trend: EstimateTrend, now: Date): string {
  if (trend.state === "none") {
    return "No estimate yet. Set the hours you think are left and this will show whether the song is getting closer.";
  }
  if (trend.state === "single") {
    return "One estimate so far. Update it whenever your sense of what is left changes, and the trend will appear here.";
  }
  const span = spanText(trend.since, now);
  const over = span === "today" ? "today" : `over ${span}`;
  switch (trend.direction) {
    case "converging":
      return `Your estimate has come down from ~${formatHoursNumber(trend.baseline)} h to ~${formatHoursNumber(trend.current)} h ${over}. The song is converging.`;
    case "growing":
      return `Your estimate has gone up from ~${formatHoursNumber(trend.baseline)} h to ~${formatHoursNumber(trend.current)} h ${over}. That usually means the song grew, or you learned how much it needs — worth checking what is truly required.`;
    case "flat":
      return span === "today"
        ? `Your estimate is ~${formatHoursNumber(trend.current)} h.`
        : `Your estimate has stayed at about ~${formatHoursNumber(trend.current)} h for ${span}. If you have worked on it since, it may be worth a fresh look at the figure.`;
  }
}

/**
 * The same comparison across several songs — the pinned ones.
 *
 * Only songs with a trend of their own take part: a song estimated once has
 * nothing to compare, and adding its figure to "now" but not to "then" would
 * read as the pipeline growing. `compared` says how many that leaves, so the
 * line never stands for songs it does not include.
 */
export type PipelineTrend = {
  compared: number;
  delta: number;
  converging: number;
  flat: number;
  growing: number;
};

export function pipelineTrend(
  tracks: readonly { estimates: readonly EstimatePoint[] }[],
  now: Date,
): PipelineTrend {
  const out: PipelineTrend = { compared: 0, delta: 0, converging: 0, flat: 0, growing: 0 };
  for (const track of tracks) {
    const trend = estimateTrend(track.estimates, now);
    if (trend.state !== "trend") continue;
    out.compared += 1;
    out.delta += trend.delta;
    out[trend.direction] += 1;
  }
  return out;
}

/** "Down 4 h across 3 songs in the last 4 weeks", or null with none compared. */
export function pipelineTrendText(trend: PipelineTrend): string | null {
  if (trend.compared === 0) return null;
  const songs = `${trend.compared} ${trend.compared === 1 ? "song" : "songs"}`;
  if (Math.abs(trend.delta) < TREND_FLAT_HOURS) return `Estimates steady across ${songs}`;
  const verb = trend.delta < 0 ? "Down" : "Up";
  return `${verb} ${formatHoursNumber(Math.abs(trend.delta))} h across ${songs}`;
}

// ------------------------------------------------------------------ chart ----

/**
 * The estimate log as a step line: the figure holds until the next one is
 * recorded, then jumps. `x` and `y` are 0..1 of the plot (y = 0 is the
 * bottom), so the component only multiplies by its own size.
 *
 * The x axis runs from the first estimate to now — the last step is extended
 * to the right edge, because the newest estimate is still the current one.
 * The y axis starts at zero: hours left is a quantity, and "halved" should
 * look like half.
 */
export type TrendChartPoint = { x: number; y: number; hours: number; at: string };

export type TrendChartModel = {
  points: TrendChartPoint[];
  /** The top of the y axis, in hours. */
  max: number;
  start: string;
  end: string;
};

/** A round ceiling at or above `value`: 1, 2, 4, 5, 8, 10, 20, 40, 50, … */
export function niceCeiling(value: number): number {
  if (value <= 1) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 4, 5, 8, 10]) {
    if (value <= step * power) return step * power;
  }
  return 10 * power;
}

export function trendChart(points: readonly EstimatePoint[], now: Date): TrendChartModel | null {
  if (points.length === 0) return null;
  const start = new Date(points[0].at).getTime();
  const end = Math.max(now.getTime(), new Date(points[points.length - 1].at).getTime());
  const span = Math.max(1, end - start);
  const max = niceCeiling(points.reduce((m, p) => Math.max(m, p.hours), 0));
  return {
    max,
    start: points[0].at,
    end: new Date(end).toISOString(),
    points: points.map((p) => ({
      x: (new Date(p.at).getTime() - start) / span,
      y: p.hours / max,
      hours: p.hours,
      at: p.at,
    })),
  };
}
