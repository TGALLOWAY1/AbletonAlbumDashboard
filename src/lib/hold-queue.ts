/**
 * Actions that are announced now and carried out a little later, so they can
 * be taken back in between — the mechanism behind "Deleted … Undo".
 *
 * Holding is what makes the undo exact. A delete that is sent and then
 * reversed by re-creating the row gives back a different row: a new id, the
 * bottom of the order, and none of the links that pointed at the old one. A
 * delete that was never sent has nothing to reverse.
 *
 * It owns nothing but timers. What "carry out" means is the caller's: the
 * callback given to `hold` runs if the time runs out, and `flush` hands every
 * id still waiting to a callback of its own — for the moment the caller is
 * about to go away (an unmount, a hidden page) and a timer may never fire.
 * Either way an id is carried out at most once, and never after `cancel`.
 */
export type HoldQueue = {
  /** True while `id` is waiting. */
  has(id: string): boolean;
  /** Start waiting. A second hold on the same id is ignored. */
  hold(id: string, onExpire: () => void): void;
  /** Take it back. False when it was not waiting (already carried out). */
  cancel(id: string): boolean;
  /** Carry out everything still waiting, now, through `send`. */
  flush(send: (id: string) => void): void;
};

export function createHoldQueue(delayMs: number): HoldQueue {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    has: (id) => timers.has(id),
    hold(id, onExpire) {
      if (timers.has(id)) return;
      timers.set(
        id,
        setTimeout(() => {
          // Off the queue first: `onExpire` may ask `has`, and a late
          // `cancel` must report that there was nothing left to take back.
          timers.delete(id);
          onExpire();
        }, delayMs),
      );
    },
    cancel(id) {
      const timer = timers.get(id);
      if (timer === undefined) return false;
      clearTimeout(timer);
      timers.delete(id);
      return true;
    },
    flush(send) {
      const ids = [...timers.keys()];
      for (const id of ids) {
        clearTimeout(timers.get(id));
        timers.delete(id);
        send(id);
      }
    },
  };
}
