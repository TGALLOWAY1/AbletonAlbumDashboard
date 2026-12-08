/**
 * What a session hand-off's "next action" does to a track's task list.
 *
 * There is no stored "next action" on a track — the next thing to do is the
 * top of its open task list (see CLAUDE.md). So when a hand-off names what to
 * do next, it does not write a flag; it makes that the top of the list:
 *
 *   keep      the text is empty, or already *is* the top task — nothing to do.
 *   promote   the text matches an open task further down — move it to the top.
 *   create    the text is new — add it as a task, at the top.
 *
 * Matching ignores case and surrounding space, so re-typing an existing task
 * promotes it instead of duplicating it. Pure, so the rule is testable without
 * a database.
 */
export type NextActionPlan =
  | { kind: "keep" }
  | { kind: "promote"; taskId: string; orderedIds: string[] }
  | { kind: "create"; description: string; orderedIds: string[] };

/** `actions.description` is capped at 300 by `addTrackTodo`'s schema. */
export const MAX_NEXT_ACTION_LENGTH = 300;

function normalize(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function planNextAction(
  /** The track's open tasks, in list order (top first). */
  openTasks: { id: string; description: string }[],
  text: string,
): NextActionPlan {
  const description = text.trim().replace(/\s+/g, " ");
  if (description === "") return { kind: "keep" };

  const wanted = normalize(description);
  const index = openTasks.findIndex((t) => normalize(t.description) === wanted);
  if (index === 0) return { kind: "keep" };

  const ids = openTasks.map((t) => t.id);
  if (index > 0) {
    const taskId = ids[index];
    return {
      kind: "promote",
      taskId,
      orderedIds: [taskId, ...ids.filter((id) => id !== taskId)],
    };
  }
  return {
    kind: "create",
    description: description.slice(0, MAX_NEXT_ACTION_LENGTH),
    // The new task's id is not known yet; the caller prepends it.
    orderedIds: ids,
  };
}
