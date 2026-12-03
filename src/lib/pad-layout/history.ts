/**
 * Undo and redo for the Pad Layout Designer: a stack of whole documents.
 *
 * A layout is at most 128 small entries, so each step keeps the entire
 * document rather than a diff — there is no inverse operation to get wrong,
 * and "undo" is exactly "show the previous document". Like a stack of
 * tracing paper: every edit lays a new sheet on top, undo lifts one off, and
 * drawing on a sheet after lifting some throws the lifted ones away.
 */

export const HISTORY_LIMIT = 200;

export type History<T> = {
  past: T[];
  present: T;
  future: T[];
};

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/**
 * Record an edit. An edit that changed nothing (the operations return the
 * same object when they are no-ops) is not a step: undo should never appear
 * to do nothing.
 */
export function pushHistory<T>(history: History<T>, next: T): History<T> {
  if (next === history.present) return history;
  const past = [...history.past, history.present];
  if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
  return { past, present: next, future: [] };
}

export function canUndo<T>(history: History<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: History<T>): boolean {
  return history.future.length > 0;
}

export function undo<T>(history: History<T>): History<T> {
  if (!canUndo(history)) return history;
  const past = history.past.slice(0, -1);
  return {
    past,
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}

export function redo<T>(history: History<T>): History<T> {
  if (!canRedo(history)) return history;
  const [present, ...future] = history.future;
  return { past: [...history.past, history.present], present, future };
}
