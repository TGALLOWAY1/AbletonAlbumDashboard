import { remainingSortValue } from "@/lib/estimates";
import { milestoneIndex, type MilestoneKey } from "@/lib/milestones";

/**
 * The orders the Finish Five pipeline can be read in.
 *
 *   priority    the hand-dragged pin order — the only one that can be dragged.
 *   remaining   least work left first; unestimated songs last, because not
 *               knowing is not the same as nearly done.
 *   recent      most recently worked first; never-worked songs last.
 *   stage       furthest milestone first — what is closest to the finish.
 *
 * Every non-priority order is a *view*: it never writes `pin_order`, and ties
 * keep priority order, so re-sorting can not quietly reprioritise the list.
 */
export const PIPELINE_SORTS = ["priority", "remaining", "recent", "stage"] as const;
export type PipelineSort = (typeof PIPELINE_SORTS)[number];

export const PIPELINE_SORT_LABELS: Record<PipelineSort, string> = {
  priority: "Priority",
  remaining: "Least remaining",
  recent: "Recently worked",
  stage: "Closest to finish",
};

export function isPipelineSort(value: unknown): value is PipelineSort {
  return typeof value === "string" && (PIPELINE_SORTS as readonly string[]).includes(value);
}

export type PipelineSortable = {
  hoursRemaining: number | null;
  /** ISO timestamp, or null for a track never worked on. */
  lastWorkedAt: string | null;
  milestone: MilestoneKey;
};

/** `items` must already be in priority order; the result is a new array. */
export function sortPipeline<T extends PipelineSortable>(
  items: T[],
  sort: PipelineSort,
): T[] {
  if (sort === "priority") return [...items];
  const key = (item: T): number => {
    switch (sort) {
      case "remaining":
        return remainingSortValue(item.hoursRemaining);
      case "recent":
        return item.lastWorkedAt
          ? -new Date(item.lastWorkedAt).getTime()
          : Number.POSITIVE_INFINITY;
      case "stage":
        return -milestoneIndex(item.milestone);
    }
  };
  // Decorate with the original index: `Array.prototype.sort` is stable, but
  // comparing Infinity with Infinity yields NaN, which is not a valid result.
  return items
    .map((item, index) => ({ item, index, value: key(item) }))
    .sort((a, b) => (a.value === b.value ? a.index - b.index : a.value < b.value ? -1 : 1))
    .map(({ item }) => item);
}
