"use client";
import { useState, useSyncExternalStore } from "react";
// Transient form drafts survive tab/editor changes, never substitute for committed designs.
const drafts = new Map<string, unknown>();
let epoch = 0;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export function useDraft<T>(
  key: string,
  initial: T,
): [T, (next: T) => void, () => void] {
  const currentEpoch = useSyncExternalStore(
    subscribe,
    () => epoch,
    () => 0,
  );
  const [state, setState] = useState(() => ({
    epoch: currentEpoch,
    value: (drafts.get(key) as T | undefined) ?? initial,
  }));
  const value = state.epoch === currentEpoch ? state.value : initial;
  const update = (next: T) => {
    drafts.set(key, next);
    setState({ epoch: currentEpoch, value: next });
    changed();
  };
  const clear = () => {
    drafts.delete(key);
    changed();
  };
  return [value, update, clear];
}
export function useDraftCount() {
  return useSyncExternalStore(
    subscribe,
    () => drafts.size,
    () => 0,
  );
}
export function hasDrafts() {
  return drafts.size > 0;
}
export function discardDrafts() {
  drafts.clear();
  epoch++;
  changed();
}
