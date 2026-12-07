"use client";

import { useMemo } from "react";
import type { EstimatePoint } from "@/lib/estimates";
import { estimateTrend, trendSentence, trendText } from "@/lib/estimate-trend";
import { useIsClient } from "@/lib/use-is-client";

/**
 * The trend of a song's hours-remaining estimates, in words.
 *
 * "In three weeks" depends on what day it is for the reader, so the text
 * waits for the browser (see `useIsClient`); until then the element holds a
 * non-breaking space so nothing shifts when it arrives.
 *
 * `form="sentence"` is the full description for the page the trend is the
 * subject of; `form="short"` is the few words a card has room for, and it
 * renders nothing at all when there is no trend yet — one estimate is a
 * figure, not a direction.
 */
export function EstimateTrendLine({
  points,
  form = "sentence",
  className,
}: {
  points: EstimatePoint[];
  form?: "sentence" | "short";
  className?: string;
}) {
  const isClient = useIsClient();
  const text = useMemo(() => {
    if (!isClient) return null;
    const now = new Date();
    const trend = estimateTrend(points, now);
    return form === "short" ? trendText(trend, now) : trendSentence(trend, now);
  }, [isClient, points, form]);

  if (form === "short") {
    if (!text) return null;
    return <span className={className}>{text}</span>;
  }
  return <p className={className}>{text ?? " "}</p>;
}
