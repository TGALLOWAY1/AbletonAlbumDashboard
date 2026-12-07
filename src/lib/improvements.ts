import {
  OBSERVATION_CATEGORIES,
  OBSERVATION_CATEGORY_INFO,
  isPending,
  sortByTime,
  toTaskPriority,
  type Observation,
  type ObservationCategory,
  type TaskPriority,
} from "@/lib/observations";
import { formatMinutes, taskDetails } from "@/lib/task-details";
import type { ActionRow } from "@/lib/types";

/**
 * The refinement workspace's model: everything a listening pass left to act
 * on, as one list. Pure, like `task-order.ts`.
 *
 * An *improvement* is either a task that was made from observations, or an
 * observation still waiting on a decision. Putting both in one list is the
 * point of the workspace — the user sees what was heard and what was planned
 * side by side, picks a related handful, and starts a session on them —
 * while keeping the two honest: an observation is not silently promoted to
 * work, it sits here marked as not yet a task.
 */
export type ImprovementMoment = {
  observationId: string;
  seconds: number | null;
  versionId: string | null;
  versionLabel: string;
};

export type Improvement = {
  /** `task:<id>` or `obs:<id>` — unique across both kinds. */
  key: string;
  kind: "task" | "observation";
  taskId: string | null;
  observationIds: string[];
  title: string;
  /** The observation's own note; empty for a task (its title is the note). */
  note: string;
  /** Every category among its observations, in vocabulary order. */
  categories: ObservationCategory[];
  sectionId: string | null;
  sectionName: string;
  /** Null for an observation, and for a task nobody has marked. */
  priority: TaskPriority | null;
  estimatedMinutes: number | null;
  moments: ImprovementMoment[];
};

function categoriesOf(observations: readonly Observation[]): ObservationCategory[] {
  const present = new Set(observations.map((o) => o.category));
  return OBSERVATION_CATEGORIES.filter((c) => present.has(c));
}

function momentsOf(observations: readonly Observation[]): ImprovementMoment[] {
  return sortByTime(observations).map((o) => ({
    observationId: o.id,
    seconds: o.timeSeconds,
    versionId: o.versionId,
    versionLabel: o.versionLabel,
  }));
}

/** One section name for a group of observations, when they share it. */
function sharedSection(observations: readonly Observation[]): { id: string | null; name: string } {
  const names = new Set(observations.map((o) => o.sectionName.trim()).filter(Boolean));
  if (names.size !== 1) return { id: null, name: "" };
  const ids = new Set(observations.map((o) => o.sectionId));
  return { id: ids.size === 1 ? ([...ids][0] ?? null) : null, name: [...names][0] };
}

/**
 * Build the list from a track's open tasks and its observations.
 *
 * Tasks come first, in the task list's own (hand-set) order, and only the
 * ones that came from listening — a task with no observations belongs to the
 * Tasks pane, not here. Then every pending observation, by moment.
 */
export function buildImprovements({
  tasks,
  observations,
}: {
  tasks: readonly ActionRow[];
  observations: readonly Observation[];
}): Improvement[] {
  const byTask = new Map<string, Observation[]>();
  for (const o of observations) {
    if (!o.actionId) continue;
    byTask.set(o.actionId, [...(byTask.get(o.actionId) ?? []), o]);
  }

  const fromTasks: Improvement[] = [];
  for (const task of tasks) {
    const sources = byTask.get(task.id);
    if (!sources || task.completed_at != null) continue;
    const section = sharedSection(sources);
    fromTasks.push({
      key: `task:${task.id}`,
      kind: "task",
      taskId: task.id,
      observationIds: sources.map((o) => o.id),
      title: task.description,
      note: "",
      categories: categoriesOf(sources),
      sectionId: task.section_id ?? section.id,
      sectionName: section.name,
      priority: toTaskPriority(task.priority),
      estimatedMinutes: taskDetails(task).estimatedMinutes,
      moments: momentsOf(sources),
    });
  }

  const fromObservations: Improvement[] = sortByTime(observations.filter(isPending)).map((o) => ({
    key: `obs:${o.id}`,
    kind: "observation",
    taskId: null,
    observationIds: [o.id],
    title: o.category === "note" && o.note.trim() ? o.note.trim() : o.label,
    note: o.category === "note" ? "" : o.note.trim(),
    categories: [o.category],
    sectionId: o.sectionId,
    sectionName: o.sectionName.trim(),
    priority: null,
    estimatedMinutes: null,
    moments: momentsOf([o]),
  }));

  return [...fromTasks, ...fromObservations];
}

// -------------------------------------------------------------- filtering ----

export type PriorityFilter = TaskPriority | "unset";

export type ImprovementFilter = {
  category: ObservationCategory | null;
  /** A section name, lower-cased; "" for "in no section". */
  section: string | null;
  priority: PriorityFilter | null;
};

export const NO_FILTER: ImprovementFilter = { category: null, section: null, priority: null };

function sectionKey(item: Pick<Improvement, "sectionName">): string {
  return item.sectionName.trim().toLowerCase();
}

export function filterImprovements(
  list: readonly Improvement[],
  filter: ImprovementFilter,
): Improvement[] {
  return list.filter((item) => {
    if (filter.category && !item.categories.includes(filter.category)) return false;
    if (filter.section != null && sectionKey(item) !== filter.section) return false;
    if (filter.priority) {
      if (filter.priority === "unset" ? item.priority != null : item.priority !== filter.priority) {
        return false;
      }
    }
    return true;
  });
}

export type FilterOption<T extends string> = { value: T; label: string; count: number };

/** The categories actually present, in vocabulary order — never all twelve. */
export function categoryOptions(list: readonly Improvement[]): FilterOption<ObservationCategory>[] {
  return OBSERVATION_CATEGORIES.map((category) => ({
    value: category,
    label: OBSERVATION_CATEGORY_INFO[category].label,
    count: list.filter((item) => item.categories.includes(category)).length,
  })).filter((option) => option.count > 0);
}

/** The sections present, in first-appearance order; "no section" last. */
export function sectionOptions(list: readonly Improvement[]): FilterOption<string>[] {
  const seen = new Map<string, FilterOption<string>>();
  for (const item of list) {
    const key = sectionKey(item);
    const option = seen.get(key) ?? {
      value: key,
      label: item.sectionName.trim() || "No section",
      count: 0,
    };
    option.count += 1;
    seen.set(key, option);
  }
  const all = [...seen.values()];
  return [...all.filter((o) => o.value !== ""), ...all.filter((o) => o.value === "")];
}

// --------------------------------------------------------------- grouping ----

export const IMPROVEMENT_GROUPINGS = ["type", "section", "priority", "effort"] as const;
export type ImprovementGrouping = (typeof IMPROVEMENT_GROUPINGS)[number];

export const IMPROVEMENT_GROUPING_LABELS: Record<ImprovementGrouping, string> = {
  type: "Type",
  section: "Section",
  priority: "Priority",
  effort: "Effort",
};

export type EffortBucket = "quick" | "medium" | "long" | "unestimated";

/** Up to a quarter of an hour, up to half an hour, longer — or not said. */
export function effortBucket(minutes: number | null): EffortBucket {
  if (minutes == null || minutes <= 0) return "unestimated";
  if (minutes <= 15) return "quick";
  if (minutes <= 30) return "medium";
  return "long";
}

const EFFORT_LABELS: Record<EffortBucket, string> = {
  quick: "Quick — 15 min or less",
  medium: "Medium — up to 30 min",
  long: "Longer than 30 min",
  unestimated: "No estimate",
};
const EFFORT_ORDER: EffortBucket[] = ["quick", "medium", "long", "unestimated"];

const PRIORITY_GROUPS: { key: string; label: string }[] = [
  { key: "required", label: "Required" },
  { key: "optional", label: "Optional" },
  { key: "unset", label: "Not decided" },
];

export type ImprovementGroup = {
  key: string;
  label: string;
  items: Improvement[];
  /** Minutes of the items that carry an estimate. */
  minutes: number;
};

function group(key: string, label: string, items: Improvement[]): ImprovementGroup {
  return {
    key,
    label,
    items,
    minutes: items.reduce((sum, item) => sum + (item.estimatedMinutes ?? 0), 0),
  };
}

/**
 * The list under headings. Every item appears exactly once: by type an item
 * with several categories goes under its first, so the group sizes add up to
 * the list and selecting a group never double-counts.
 */
export function groupImprovements(
  list: readonly Improvement[],
  by: ImprovementGrouping,
): ImprovementGroup[] {
  if (by === "type") {
    return OBSERVATION_CATEGORIES.map((category) =>
      group(
        category,
        OBSERVATION_CATEGORY_INFO[category].label,
        list.filter((item) => (item.categories[0] ?? "note") === category),
      ),
    ).filter((g) => g.items.length > 0);
  }
  if (by === "section") {
    return sectionOptions(list).map((option) =>
      group(
        option.value || "none",
        option.label,
        list.filter((item) => sectionKey(item) === option.value),
      ),
    );
  }
  if (by === "priority") {
    return PRIORITY_GROUPS.map(({ key, label }) =>
      group(
        key,
        label,
        list.filter((item) => (item.priority ?? "unset") === key),
      ),
    ).filter((g) => g.items.length > 0);
  }
  return EFFORT_ORDER.map((bucket) =>
    group(
      bucket,
      EFFORT_LABELS[bucket],
      list.filter((item) => effortBucket(item.estimatedMinutes) === bucket),
    ),
  ).filter((g) => g.items.length > 0);
}

// -------------------------------------------------------------- selection ----

export type SelectionSummary = {
  count: number;
  /** Minutes of the selected items that carry an estimate. */
  minutes: number;
  /** How many selected items have no estimate — the total leaves them out. */
  unestimated: number;
};

export function summarizeSelection(items: readonly Improvement[]): SelectionSummary {
  return {
    count: items.length,
    minutes: items.reduce((sum, item) => sum + (item.estimatedMinutes ?? 0), 0),
    unestimated: items.filter((item) => item.estimatedMinutes == null).length,
  };
}

/** "3 selected · 45m" — and it says so when some of that is unestimated. */
export function selectionText(summary: SelectionSummary): string {
  const parts = [`${summary.count} selected`];
  if (summary.minutes > 0) {
    parts.push(
      summary.unestimated > 0
        ? `${formatMinutes(summary.minutes)} + ${summary.unestimated} unestimated`
        : formatMinutes(summary.minutes),
    );
  }
  return parts.join(" · ");
}

/**
 * A session length for the selection: the estimates, rounded up to the next
 * quarter of an hour. Null when nothing selected is estimated — the session
 * then runs open-ended rather than against a length nobody chose.
 */
export function sessionMinutesFor(summary: SelectionSummary): number | null {
  if (summary.minutes <= 0) return null;
  return Math.min(240, Math.max(15, Math.ceil(summary.minutes / 15) * 15));
}

/**
 * The goal a refinement session started from this selection carries. One
 * item is its own goal; several are named by what they have in common.
 */
export function sessionGoalFor(items: readonly Improvement[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0].title;
  const categories = new Set(items.flatMap((item) => item.categories));
  // Named only when every item is in it: "in Intro" over a selection that
  // also holds something from the drop would be wrong, not merely vague.
  const sections = new Set(items.map((item) => item.sectionName.trim()));
  const what =
    categories.size === 1
      ? OBSERVATION_CATEGORY_INFO[[...categories][0]].label.toLowerCase()
      : null;
  const where = sections.size === 1 ? [...sections][0] || null : null;
  const subject = what ? `${what} improvements` : "improvements";
  return `Resolve ${items.length} ${subject}${where ? ` in ${where}` : ""}`;
}
