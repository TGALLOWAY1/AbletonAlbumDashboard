import { z } from "zod";
import {
  Activity,
  BarChart3,
  CalendarDays,
  Clock,
  Compass,
  Disc3,
  Headphones,
  History,
  Layers,
  ListTodo,
  Pin,
  Sparkles,
  StickyNote,
  Target,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { RangeKey } from "@/lib/analytics";
import type { GridBounds } from "@/lib/dashboard/grid";
import {
  PIPELINE_SORTS,
  PIPELINE_SORT_LABELS,
  type PipelineSort,
} from "@/lib/pipeline";

/**
 * The widget registry — what a widget *is*, with nothing about how it draws.
 *
 * Everything the dashboard needs to know about a kind of widget without
 * rendering one lives here: its name and blurb for the gallery, the sizes it
 * offers, how small it may be dragged, whether a second copy makes sense, and
 * the shape of its settings. It is plain data plus Zod schemas, so the gallery
 * and the edit controls (client), the save action (server) and the layout
 * parser (both, and unit tests) all read one definition.
 *
 * The component that actually draws a widget is registered separately, in
 * `src/components/dashboard/widgets/index.tsx`, because those are server
 * components and this file must stay importable from the browser. The two
 * are held in step by the type system: that map is a
 * `Record<WidgetType, …>`, so a widget defined here with no renderer there is
 * a compile error, not a blank card.
 *
 * ADDING A WIDGET
 *   1. Add an entry to `WIDGETS` below.
 *   2. Write its component and add it to the renderer map.
 * Nothing in the grid, the gallery, the settings dialog or the persistence
 * layer needs to change — they all iterate this registry.
 */

// ---------------------------------------------------------------- sizes ----

/**
 * The named sizes, in grid cells (columns × rows on the 12-column grid).
 *
 * A widget can be dragged to any size its bounds allow; these are the
 * one-click presets and the vocabulary the gallery uses to say what a widget
 * comes in. They are sizes of the *box* — what a widget shows at each one is
 * its own business, decided with container queries against the box it is
 * actually in (see `widget-parts.tsx`).
 */
export const WIDGET_SIZES = {
  small: { w: 3, h: 2, label: "Small", blurb: "A figure or a shortcut" },
  medium: { w: 3, h: 4, label: "Medium", blurb: "A summary you can act on" },
  wide: { w: 6, h: 3, label: "Wide", blurb: "A featured strip" },
  large: { w: 6, h: 5, label: "Large", blurb: "The full picture" },
} as const;

export type WidgetSizeKey = keyof typeof WIDGET_SIZES;

export const WIDGET_SIZE_KEYS = Object.keys(WIDGET_SIZES) as WidgetSizeKey[];

// ----------------------------------------------------------- categories ----

export const WIDGET_CATEGORIES = [
  { id: "tracks", label: "Tracks" },
  { id: "work", label: "Tasks & focus" },
  { id: "progress", label: "Progress" },
] as const;

export type WidgetCategory = (typeof WIDGET_CATEGORIES)[number]["id"];

// ------------------------------------------------------ settings fields ----

/**
 * How a setting is edited. The settings dialog draws a form from these, so a
 * widget describes its options instead of shipping its own dialog. `goals` is
 * the one bespoke editor; everything else is a generic control.
 */
export type ConfigField =
  | {
      kind: "select";
      key: string;
      label: string;
      options: readonly { value: string | number; label: string }[];
    }
  | {
      kind: "track";
      key: string;
      label: string;
      /** What choosing no track means for this widget. */
      noneLabel: string;
    }
  | {
      kind: "checks";
      key: string;
      label: string;
      options: readonly { value: string; label: string }[];
    }
  | { kind: "goals"; key: string; label: string };

// --------------------------------------------------------- shared enums ----

const RANGE_KEYS = ["7d", "30d", "3m", "6m", "1y"] as const satisfies readonly RangeKey[];

const RANGE_FIELD_OPTIONS = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "3m", label: "Last 3 months" },
  { value: "6m", label: "Last 6 months" },
  { value: "1y", label: "Last year" },
] as const;

/**
 * Every shortcut the Quick Actions widget knows, in the order they are
 * listed. The first ten are production actions — each opens the relevant
 * planner or workspace for the selected track — and the last four are the
 * original housekeeping ones. A widget shows up to `MAX_QUICK_FAVORITES` of
 * them as tiles (its setting) and keeps the rest one tap away in "More", so
 * nothing is ever unreachable because it was not picked.
 */
export const QUICK_ACTION_KEYS = [
  "sound-design",
  "arrangement",
  "listen",
  "refinement",
  "map-reference",
  "session-starter",
  "prepare-palette",
  "capture-idea",
  "mixing-pass",
  "completion-sprint",
  "start-session",
  "log-session",
  "add-track",
  "add-task",
  "add-bounces",
] as const;
export type QuickActionKey = (typeof QUICK_ACTION_KEYS)[number];

export const QUICK_ACTION_LABELS: Record<QuickActionKey, string> = {
  "sound-design": "Sound Design",
  arrangement: "Arrangement",
  listen: "Listen & Identify",
  refinement: "Refinement",
  "map-reference": "Map Reference",
  "session-starter": "Session Starter",
  "prepare-palette": "Prepare Palette",
  "capture-idea": "Capture Idea",
  "mixing-pass": "Mixing Pass",
  "completion-sprint": "Completion Sprint",
  "start-session": "Start session",
  "log-session": "Log session",
  "add-track": "Add track",
  "add-task": "Add task",
  "add-bounces": "Add bounces",
};

export const MAX_QUICK_FAVORITES = 6;

export const DEFAULT_QUICK_FAVORITES: QuickActionKey[] = [
  "sound-design",
  "arrangement",
  "listen",
  "refinement",
  "map-reference",
  "session-starter",
];

/** Focus-timer presets, in minutes. 0 is an open-ended session (count up). */
export const FOCUS_PRESET_MINUTES = [0, 15, 25, 45, 60, 90] as const;

/**
 * A goal is a target over a window, measured from records that already exist.
 *
 * There is no goals table and nothing increments: "3 sessions this week" is
 * counted off `sessions` every time it is drawn, the same way the learned
 * figure on /resources is a `count(...)` rather than a tally. A stored counter
 * cannot be un-done when a session is deleted; a derived one cannot be wrong.
 */
export const GOAL_METRICS = [
  // The outcome everything else is in service of.
  "songs_finished",
  // Then the outcomes along the way: what came of the work.
  "goals_reached",
  "sections",
  "bounces",
  "listens",
  "tasks",
  // Then activity: that the work happened.
  "sessions",
  "minutes",
  "days",
] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export const GOAL_METRIC_LABELS: Record<GoalMetric, string> = {
  songs_finished: "Songs finished",
  goals_reached: "Session goals reached",
  sections: "Sections established",
  bounces: "Bounces exported",
  listens: "Listening passes",
  tasks: "Tasks done",
  sessions: "Sessions",
  minutes: "Minutes of work",
  days: "Days worked",
};

export const GOAL_PERIODS = ["week", "month"] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];

export const MAX_GOALS = 5;

export const goalSchema = z.object({
  metric: z.enum(GOAL_METRICS),
  // The messages are what the settings dialog shows, so they are written for
  // the person filling it in, not for whoever reads a stack trace.
  target: z
    .number("Give each goal a target number.")
    .int("A goal's target is a whole number.")
    .min(1, "A goal's target must be at least 1.")
    .max(100_000, "That target is too large."),
  period: z.enum(GOAL_PERIODS),
});
export type Goal = z.infer<typeof goalSchema>;

const trackIdSchema = z.string().uuid().nullable();

// ------------------------------------------------------------ registry ----

type WidgetDefinition<C> = {
  /** What it is called everywhere a person reads it. */
  name: string;
  /** One sentence for the gallery: what it is for, not how it is built. */
  description: string;
  category: WidgetCategory;
  icon: LucideIcon;
  /** The presets offered, smallest first. The first is also the minimum box. */
  sizes: readonly WidgetSizeKey[];
  defaultSize: WidgetSizeKey;
  /**
   * Whether a second copy is meaningful. True for widgets whose settings make
   * each copy different (a task list per track); false where every copy would
   * show the same thing (there is one shortlist and one running timer).
   */
  multiple: boolean;
  config: z.ZodType<C>;
  defaultConfig: C;
  fields: readonly ConfigField[];
};

function define<C>(definition: WidgetDefinition<C>): WidgetDefinition<C> {
  return definition;
}

const noConfig = z.object({});

export const WIDGETS = {
  "current-track": define({
    name: "Current Track",
    description:
      "The song you are on — hours remaining, its milestone, the next action, its arrangement and the last hand-off, with one tap to resume.",
    category: "tracks",
    icon: Disc3,
    sizes: ["small", "medium", "wide", "large"],
    defaultSize: "large",
    multiple: true,
    config: z.object({ trackId: trackIdSchema }),
    defaultConfig: { trackId: null },
    fields: [
      {
        kind: "track",
        key: "trackId",
        label: "Track",
        noneLabel: "Follow the selected track",
      },
    ],
  }),
  // The type id predates the name: saved layouts hold "pinned-tracks".
  "pinned-tracks": define({
    name: "Finish Five Pipeline",
    description:
      "Your five songs in progress — each one's milestone, hours remaining and next action. Select one to point the dashboard at it.",
    category: "tracks",
    icon: Pin,
    sizes: ["medium", "wide", "large"],
    defaultSize: "medium",
    multiple: false,
    // `.default` rather than a bare enum: layouts saved before the pipeline
    // could be sorted hold `{}` here and must keep their widget.
    config: z.object({ sort: z.enum(PIPELINE_SORTS).default("priority") }),
    defaultConfig: { sort: "priority" as PipelineSort },
    fields: [
      {
        kind: "select",
        key: "sort",
        label: "Opens sorted by",
        options: PIPELINE_SORTS.map((value) => ({
          value,
          label: PIPELINE_SORT_LABELS[value],
        })),
      },
    ],
  }),
  "suno-queue": define({
    name: "Suno Round-trips",
    description:
      "Open Suno experiments by where they are stuck: ready to send, waiting, to review, to integrate.",
    category: "tracks",
    icon: Sparkles,
    sizes: ["small", "wide"],
    defaultSize: "wide",
    multiple: false,
    config: noConfig,
    defaultConfig: {},
    fields: [],
  }),
  tasks: define({
    name: "Tasks",
    description:
      "A task list you can add to, tick off and reorder — the selected track's remaining work, one fixed track's, or the studio's chores.",
    category: "work",
    icon: ListTodo,
    sizes: ["medium", "wide", "large"],
    defaultSize: "medium",
    multiple: true,
    // `source` came after `trackId`, so it defaults to "chosen": a Tasks
    // widget saved before it existed keeps showing the list it was set to.
    config: z.object({
      trackId: trackIdSchema,
      source: z.enum(["chosen", "selected"]).default("chosen"),
    }),
    defaultConfig: { trackId: null, source: "chosen" as const },
    fields: [
      {
        kind: "select",
        key: "source",
        label: "Shows",
        options: [
          { value: "selected", label: "The selected track's tasks" },
          { value: "chosen", label: "The list chosen below" },
        ],
      },
      {
        kind: "track",
        key: "trackId",
        label: "List",
        noneLabel: "Studio tasks",
      },
    ],
  }),
  "quick-actions": define({
    name: "Quick Actions",
    description:
      "Start the right kind of work on the selected song in one tap: sound design, arrangement, listening, refinement — up to six favorites, with the rest under More.",
    category: "work",
    icon: Zap,
    sizes: ["small", "medium", "wide"],
    defaultSize: "medium",
    multiple: false,
    config: z.object({
      actions: z
        .array(z.enum(QUICK_ACTION_KEYS))
        .min(1, "Keep at least one shortcut.")
        .max(
          MAX_QUICK_FAVORITES,
          `Pick up to ${MAX_QUICK_FAVORITES} favorites — the rest stay under More.`,
        ),
    }),
    defaultConfig: { actions: [...DEFAULT_QUICK_FAVORITES] as QuickActionKey[] },
    fields: [
      {
        kind: "checks",
        key: "actions",
        label: `Favorites (up to ${MAX_QUICK_FAVORITES})`,
        options: QUICK_ACTION_KEYS.map((key) => ({
          value: key,
          label: QUICK_ACTION_LABELS[key],
        })),
      },
    ],
  }),
  "focus-timer": define({
    name: "Focus Timer",
    description:
      "Run a timed session on a track without leaving the dashboard, then log it the usual way.",
    category: "work",
    icon: Clock,
    sizes: ["small", "medium", "large"],
    defaultSize: "medium",
    multiple: false,
    config: z.object({ minutes: z.number().int().min(0).max(240) }),
    defaultConfig: { minutes: 25 },
    fields: [
      {
        kind: "select",
        key: "minutes",
        label: "Default length",
        options: FOCUS_PRESET_MINUTES.map((m) => ({
          value: m,
          label: m === 0 ? "Open-ended" : `${m} minutes`,
        })),
      },
    ],
  }),
  "session-planner": define({
    name: "Session Planner",
    description:
      "Say how long you have and what kind of work it is; get one objective, a first move and a way to tell you are done. The timer takes over the card while the session runs.",
    category: "work",
    icon: Compass,
    sizes: ["medium", "wide", "large"],
    defaultSize: "medium",
    multiple: false,
    config: z.object({ trackId: z.string().uuid().nullable() }),
    defaultConfig: { trackId: null as string | null },
    fields: [
      {
        kind: "track",
        key: "trackId",
        label: "Track",
        noneLabel: "Follow the selected track",
      },
    ],
  }),
  "stage-workspace": define({
    name: "Stage Workspace",
    description:
      "What the selected song needs at the milestone it is on: sound gaps, unfinished sections, refinement or mix tasks, or the last blockers.",
    category: "tracks",
    icon: Layers,
    sizes: ["medium", "wide", "large"],
    defaultSize: "medium",
    multiple: true,
    config: z.object({ trackId: z.string().uuid().nullable() }),
    defaultConfig: { trackId: null as string | null },
    fields: [
      {
        kind: "track",
        key: "trackId",
        label: "Track",
        noneLabel: "Follow the selected track",
      },
    ],
  }),
  listening: define({
    name: "Listen & Identify",
    description:
      "Which pinned songs you have heard today, which have a new bounce or are overdue, and how many observations are waiting — with the way into each song's review page.",
    category: "tracks",
    icon: Headphones,
    sizes: ["medium", "wide", "large"],
    defaultSize: "medium",
    multiple: false,
    config: noConfig,
    defaultConfig: {},
    fields: [],
  }),
  "work-heatmap": define({
    name: "Work Heatmap",
    description:
      "Every day you worked, shaded by how long — a week, a month or a year at a glance.",
    category: "progress",
    icon: CalendarDays,
    sizes: ["medium", "wide", "large"],
    defaultSize: "wide",
    multiple: true,
    config: z.object({ range: z.enum(RANGE_KEYS) }),
    defaultConfig: { range: "30d" as RangeKey },
    fields: [
      { kind: "select", key: "range", label: "Opens on", options: RANGE_FIELD_OPTIONS },
    ],
  }),
  "progress-overview": define({
    name: "Progress Overview",
    description:
      "Hours left across your pinned songs, with tasks done, time logged and days worked beside it.",
    category: "progress",
    icon: Activity,
    sizes: ["small", "medium", "wide"],
    defaultSize: "medium",
    multiple: true,
    config: z.object({ range: z.enum(RANGE_KEYS) }),
    defaultConfig: { range: "30d" as RangeKey },
    fields: [
      { kind: "select", key: "range", label: "Measured over", options: RANGE_FIELD_OPTIONS },
    ],
  }),
  "recent-sessions": define({
    name: "Recent Sessions",
    description:
      "The last few sessions you logged — what you worked on, for how long, and when.",
    category: "progress",
    icon: History,
    sizes: ["medium", "wide", "large"],
    defaultSize: "wide",
    multiple: false,
    config: z.object({ limit: z.number().int().min(3).max(25) }),
    defaultConfig: { limit: 5 },
    fields: [
      {
        kind: "select",
        key: "limit",
        label: "Sessions listed",
        options: [
          { value: 5, label: "5" },
          { value: 10, label: "10" },
          { value: 20, label: "20" },
        ],
      },
    ],
  }),
  handoffs: define({
    name: "Recent Session Handoffs",
    description:
      "What your last sessions left for the next one: what changed, whether the goal was reached, and what to do next.",
    category: "work",
    icon: StickyNote,
    sizes: ["medium", "wide", "large"],
    defaultSize: "wide",
    multiple: true,
    config: z.object({
      scope: z.enum(["all", "selected"]).default("all"),
      limit: z.number().int().min(1).max(10).default(3),
    }),
    defaultConfig: { scope: "all" as const, limit: 3 },
    fields: [
      {
        kind: "select",
        key: "scope",
        label: "Shows",
        options: [
          { value: "all", label: "Every track" },
          { value: "selected", label: "The selected track" },
        ],
      },
      {
        kind: "select",
        key: "limit",
        label: "Hand-offs listed",
        options: [
          { value: 3, label: "3" },
          { value: 5, label: "5" },
          { value: 10, label: "10" },
        ],
      },
    ],
  }),
  "weekly-activity": define({
    name: "This Week",
    description: "Time logged on each day of the current week, Monday to Sunday.",
    category: "progress",
    icon: BarChart3,
    sizes: ["small", "medium", "wide"],
    defaultSize: "medium",
    multiple: false,
    config: noConfig,
    defaultConfig: {},
    fields: [],
  }),
  goals: define({
    name: "Weekly Outcomes",
    description:
      "What came of the week: session goals reached, sections established, tasks finished — each a target counted from what actually happened.",
    category: "progress",
    icon: Target,
    sizes: ["small", "medium", "wide"],
    defaultSize: "medium",
    multiple: true,
    config: z.object({ goals: z.array(goalSchema).max(MAX_GOALS) }),
    defaultConfig: {
      goals: [
        // A month, not a week: a finished song is the measure, and nobody
        // finishes one every week.
        { metric: "songs_finished", target: 1, period: "month" },
        { metric: "goals_reached", target: 3, period: "week" },
        { metric: "sections", target: 2, period: "week" },
        { metric: "tasks", target: 5, period: "week" },
      ] as Goal[],
    },
    fields: [{ kind: "goals", key: "goals", label: "Targets" }],
  }),
} as const;

export type WidgetType = keyof typeof WIDGETS;

export type WidgetConfig<T extends WidgetType> = z.infer<(typeof WIDGETS)[T]["config"]>;

/** What every widget component receives. */
export type WidgetProps<T extends WidgetType> = {
  /** This copy's settings, already validated against the widget's schema. */
  config: WidgetConfig<T>;
  /** Stable id of this copy on the dashboard — unique where the type is not. */
  instanceId: string;
  /**
   * The pinned track the dashboard is pointed at (`?track=`), or null for
   * the default — the top of the shortlist. Contextual widgets follow it; a
   * widget set to one specific track ignores it. See `selection.ts`.
   */
  selectedTrackId: string | null;
};

export const WIDGET_TYPES = Object.keys(WIDGETS) as WidgetType[];

/**
 * Types that used to exist under another name. A saved layout is data the
 * code cannot migrate in place, so a rename is recorded here and old layouts
 * keep working; a type that is neither current nor listed is dropped when the
 * layout is read (see `readLayout`).
 */
export const WIDGET_TYPE_ALIASES: Record<string, WidgetType> = {};

export function resolveWidgetType(raw: unknown): WidgetType | null {
  if (typeof raw !== "string") return null;
  if (Object.hasOwn(WIDGETS, raw)) return raw as WidgetType;
  return Object.hasOwn(WIDGET_TYPE_ALIASES, raw) ? WIDGET_TYPE_ALIASES[raw] : null;
}

/** The definition, widened so callers can treat every widget alike. */
export function widgetDefinition(type: WidgetType): WidgetDefinition<unknown> {
  return WIDGETS[type] as WidgetDefinition<unknown>;
}

/**
 * A widget's settings as stored, made safe to use. Anything that does not
 * match the schema — a shape from an older version, a hand-edited row — reads
 * back as the widget's defaults, so a bad setting costs a preference and
 * never a render.
 */
export function readWidgetConfig(type: WidgetType, raw: unknown): Record<string, unknown> {
  const definition = widgetDefinition(type);
  const parsed = definition.config.safeParse(raw);
  return (parsed.success ? parsed.data : definition.defaultConfig) as Record<string, unknown>;
}

/** The smallest box a widget may be: the least width and least height among its presets. */
export function widgetBounds(type: WidgetType): GridBounds {
  const sizes = widgetDefinition(type).sizes.map((key) => WIDGET_SIZES[key]);
  return {
    minW: Math.min(...sizes.map((s) => s.w)),
    minH: Math.min(...sizes.map((s) => s.h)),
  };
}

/** Which preset, if any, a box currently matches — for ticking the size menu. */
export function matchingSize(type: WidgetType, w: number, h: number): WidgetSizeKey | null {
  return (
    widgetDefinition(type).sizes.find(
      (key) => WIDGET_SIZES[key].w === w && WIDGET_SIZES[key].h === h,
    ) ?? null
  );
}
