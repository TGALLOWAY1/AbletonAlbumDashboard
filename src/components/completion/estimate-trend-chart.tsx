"use client";

import { useMemo, useState } from "react";
import { formatHoursNumber, type EstimatePoint } from "@/lib/estimates";
import { trendChart, type TrendChartPoint } from "@/lib/estimate-trend";
import { formatDayMonth } from "@/lib/local-day";
import { useIsClient } from "@/lib/use-is-client";
import { cn } from "@/lib/utils";

/**
 * The hours-remaining log as a step line: the user's estimate holds until
 * they change it, then jumps. One series, so one hue (the app's green) and
 * no legend — the heading names it.
 *
 * Geometry is percentages of the plot, never measured pixels: the line is an
 * SVG stretched to the box (`preserveAspectRatio="none"` with a
 * non-scaling stroke), and the dots and labels are HTML positioned over it,
 * so nothing is distorted and nothing moves after hydration. The y axis
 * starts at zero because hours left is a quantity — half the hours should
 * look like half.
 *
 * A `title` tooltip never fires on touch, so — like the work heatmap's trail
 * — the chart names the hovered, tapped or focused estimate in a readout
 * line underneath. With nothing picked the readout is the current figure.
 * The full list of estimates under the chart is its table view.
 */
export function EstimateTrendChart({
  points,
  className,
}: {
  /** Oldest first, as `TrackWithDetails.estimates` carries them. */
  points: EstimatePoint[];
  className?: string;
}) {
  // The x axis runs to "now" and dates print in the reader's own day, so the
  // plot waits for the browser; the box holds its height until then.
  const isClient = useIsClient();
  const model = useMemo(
    () => (isClient ? trendChart(points, new Date()) : null),
    [isClient, points],
  );
  const [picked, setPicked] = useState<number | null>(null);

  if (!model) {
    return <div aria-hidden className={cn("h-44", className)} />;
  }

  const pts = model.points;
  const last = pts[pts.length - 1];
  const active: TrendChartPoint = picked != null && pts[picked] ? pts[picked] : last;

  // Step-after: hold each value until the next estimate, and the newest one
  // to the right edge — it is still the current figure.
  let line = "";
  pts.forEach((p, i) => {
    const x = p.x * 100;
    const y = (1 - p.y) * 100;
    line += i === 0 ? `M ${x} ${y}` : ` H ${x} V ${y}`;
  });
  line += " H 100";
  const area = `${line} V 100 H ${pts[0].x * 100} Z`;

  /** The estimate in force at a pointer position: the last one at or before it. */
  const pick = (clientX: number, box: DOMRect) => {
    const x = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    let index = 0;
    pts.forEach((p, i) => {
      if (p.x <= x + 0.0001) index = i;
    });
    setPicked(index);
  };

  const day = (iso: string) => formatDayMonth(new Date(iso), { withYear: false, utc: false });
  const ticks = [model.max, model.max / 2, 0];

  return (
    <div className={className}>
      <div className="flex gap-2">
        {/* Y axis: three ticks, top / middle / zero. */}
        <div className="relative h-36 w-9 shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {ticks.map((value, i) => (
            <span
              key={value}
              className="absolute right-0 -translate-y-1/2 leading-none"
              style={{ top: `${i * 50}%` }}
            >
              {formatHoursNumber(value)} h
            </span>
          ))}
        </div>

        <div
          className="relative h-36 min-w-0 flex-1 touch-pan-y"
          onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setPicked(null)}
        >
          {/* Gridlines: hairline, solid, recessive. */}
          {ticks.map((value, i) => (
            <div
              key={value}
              aria-hidden
              className="absolute inset-x-0 h-px bg-border"
              style={{ top: `${i * 50}%` }}
            />
          ))}

          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible text-primary"
          >
            <path d={area} fill="currentColor" fillOpacity={0.1} />
            <path
              d={line}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          {/* The crosshair finds the estimate under the pointer. */}
          {picked != null && (
            <div
              aria-hidden
              className="absolute inset-y-0 w-px bg-foreground/25"
              style={{ left: `${active.x * 100}%` }}
            />
          )}

          {/* One dot per estimate: 8px with a surface ring, and a larger
              invisible hit area that is also the keyboard stop. */}
          {pts.map((p, i) => (
            <button
              key={p.at}
              type="button"
              aria-label={`~${formatHoursNumber(p.hours)} hours remaining, set ${day(p.at)}`}
              onFocus={() => setPicked(i)}
              onBlur={() => setPicked(null)}
              className="group absolute flex size-6 -translate-x-1/2 translate-y-1/2 items-center justify-center rounded-full outline-none"
              style={{ left: `${p.x * 100}%`, bottom: `${p.y * 100}%` }}
            >
              <span
                className={cn(
                  "block rounded-full bg-primary ring-2 ring-surface transition-[width,height] group-focus-visible:ring-ring",
                  i === (picked ?? pts.length - 1) ? "size-2.5" : "size-2",
                )}
              />
            </button>
          ))}
        </div>
      </div>

      {/* X axis: where the log starts, and now. */}
      <div className="mt-1.5 flex justify-between pl-11 text-[11px] text-muted-foreground">
        <span>{day(model.start)}</span>
        <span>Today</span>
      </div>

      {/* The readout: text in text ink, the dot carries the series. */}
      <p className="mt-2 flex items-center gap-2 text-sm" aria-live="polite">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />
        <span className="font-semibold tabular-nums">~{formatHoursNumber(active.hours)} h</span>
        <span className="text-muted-foreground">
          {active === last ? `current estimate, set ${day(active.at)}` : `set ${day(active.at)}`}
        </span>
      </p>

      {/* The table view: every estimate, newest first. */}
      {pts.length > 1 && (
        <details className="mt-2">
          <summary className="cursor-pointer rounded text-xs font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-1.5">
            All {pts.length} estimates
          </summary>
          <table className="mt-2 w-full max-w-xs text-left text-xs">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">Set on</th>
                <th className="py-1 pr-3 font-medium">Hours remaining</th>
                <th className="py-1 font-medium">Change</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...pts].reverse().map((p, i, reversed) => {
                const before = reversed[i + 1];
                const delta = before ? p.hours - before.hours : null;
                return (
                  <tr key={p.at} className="border-t border-border">
                    <td className="py-1 pr-3">{day(p.at)}</td>
                    <td className="py-1 pr-3">~{formatHoursNumber(p.hours)} h</td>
                    <td className="py-1 text-muted-foreground">
                      {delta == null
                        ? "First estimate"
                        : delta === 0
                          ? "—"
                          : `${delta > 0 ? "+" : "−"}${formatHoursNumber(Math.abs(delta))} h`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
