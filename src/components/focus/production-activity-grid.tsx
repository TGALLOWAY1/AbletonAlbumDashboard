"use client";

import { ProductionActivityCard } from "./production-activity-card";
import {
  PRODUCTION_ACTIVITIES,
  type ProductionActivityKey,
} from "@/lib/production-activities";

export type ActivityState = Record<
  ProductionActivityKey,
  { minutes: number; note: string }
>;

/**
 * 3-column responsive grid of the nine production activities, matching the
 * mockup. Pure controlled component — all state lives in the parent.
 *
 * Three across in a phone-width card, four and then five as the card widens
 * (the log page's wide arrangement). The columns follow the nearest
 * `@container`, which the caller provides, not the viewport.
 */
export function ProductionActivityGrid({
  values,
  onChange,
}: {
  values: ActivityState;
  onChange: (
    key: ProductionActivityKey,
    patch: Partial<{ minutes: number; note: string }>,
  ) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2.5 @2xl:grid-cols-4 @4xl:grid-cols-5">
      {PRODUCTION_ACTIVITIES.map((activity) => {
        const v = values[activity.key];
        return (
          <ProductionActivityCard
            key={activity.key}
            activity={activity}
            minutes={v.minutes}
            note={v.note}
            onMinutesChange={(minutes) => onChange(activity.key, { minutes })}
            onNoteChange={(note) => onChange(activity.key, { note })}
          />
        );
      })}
    </div>
  );
}
