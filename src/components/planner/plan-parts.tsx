"use client";

import Link from "next/link";
import { ArrowUpRight, TriangleAlert } from "lucide-react";
import {
  ENERGY_LABELS,
  ENERGY_LEVELS,
  type Energy,
  type SessionRecommendation,
} from "@/lib/recommendations";
import { PLANNER_MINUTES, type SessionPlan } from "@/lib/session-planner";
import { STUDIO_ASSET_LABELS, type AssetSuggestion } from "@/lib/studio-assets";
import { formatMinutes } from "@/lib/task-details";
import {
  SESSION_KIND_INFO,
  SESSION_KINDS,
  type SessionKind,
} from "@/lib/session-kinds";
import { planDetailRows } from "@/lib/session-vocabulary";
import { cn } from "@/lib/utils";

/**
 * The pieces a session plan is drawn from, shared by the dashboard's Session
 * Planner widget and the focus runner so the two cannot describe the same
 * plan differently.
 */

/** 15m / 30m / 45m / 60m. A radio group: one length is always chosen. */
export function PlanTimeChips({
  value,
  onChange,
  className,
}: {
  value: number;
  onChange: (minutes: number) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label="Time available" className={cn("grid grid-cols-4 gap-1.5", className)}>
      {PLANNER_MINUTES.map((minutes) => {
        const on = minutes === value;
        return (
          <button
            key={minutes}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(minutes)}
            className={cn(
              "h-8 rounded-md border text-xs font-medium tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
              on
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-surface text-muted-foreground hover:bg-surface-2 hover:text-foreground",
            )}
          >
            {minutes}m
          </button>
        );
      })}
    </div>
  );
}

/**
 * How much creative energy there is to spend. It re-ranks the
 * recommendation — low energy favours listening and deciding, high favours
 * sound design and arranging — and never hides anything.
 */
export function PlanEnergyChips({
  value,
  onChange,
  className,
}: {
  value: Energy;
  onChange: (energy: Energy) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="shrink-0 text-xs text-muted-foreground" aria-hidden>
        Energy
      </span>
      <div role="radiogroup" aria-label="Creative energy" className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
        {ENERGY_LEVELS.map((level) => {
          const on = level === value;
          return (
            <button
              key={level}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(level)}
              className={cn(
                "h-7 rounded-md border text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
                on
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-surface text-muted-foreground hover:bg-surface-2 hover:text-foreground",
              )}
            >
              {ENERGY_LABELS[level]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Why this session: the facts that put it where it is in the ranking, and
 * the one reason to think twice when there is one. A recommendation the user
 * cannot question is one they cannot trust, so these are always reachable.
 */
export function PlanWhy({
  recommendation,
  limit,
  className,
}: {
  recommendation: Pick<SessionRecommendation, "why" | "caveat">;
  /** Show only the first few reasons, where there is no room for all. */
  limit?: number;
  className?: string;
}) {
  const why = limit ? recommendation.why.slice(0, limit) : recommendation.why;
  if (why.length === 0 && !recommendation.caveat) return null;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {why.length > 0 && (
        <ul className="flex list-disc flex-col gap-0.5 pl-4 text-xs leading-snug text-muted-foreground">
          {why.map((line) => (
            <li key={line} className="wrap-anywhere">
              {line}
            </li>
          ))}
        </ul>
      )}
      {recommendation.caveat && (
        <p className="flex items-start gap-1.5 wrap-anywhere text-xs leading-snug text-foreground">
          <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-warning" />
          <span>{recommendation.caveat}</span>
        </p>
      )}
    </div>
  );
}

/**
 * The ranking's best few as a list to pick from: what each session would
 * be, and about how long its work is when the track says. The current one is
 * marked; choosing another swaps the plan above it.
 */
export function PlanAlternatives({
  alternatives,
  currentKind,
  onChoose,
  className,
}: {
  alternatives: SessionRecommendation[];
  currentKind: string;
  onChoose: (position: number) => void;
  className?: string;
}) {
  if (alternatives.length < 2) return null;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        Ranked by impact and fit
      </div>
      <ol className="mt-1 flex flex-col gap-1">
        {alternatives.map((rec, position) => {
          const on = rec.kind === currentKind;
          return (
            <li key={rec.kind}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onChoose(position)}
                className={cn(
                  "flex w-full items-baseline gap-2 rounded-md border px-2 py-1.5 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-2.5",
                  on
                    ? "border-primary/40 bg-primary/10"
                    : "border-border bg-surface hover:bg-surface-2",
                )}
              >
                <span className="shrink-0 tabular-nums text-muted-foreground">{position + 1}</span>
                <span className="min-w-0 flex-1 wrap-anywhere font-medium text-foreground">
                  {rec.plan.objective}
                </span>
                {rec.workMinutes != null && (
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatMinutes(rec.workMinutes)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * What the studio already has for this session — presets, starters, Push
 * layouts, templates — each a link to its own page. Nothing is recreated
 * here; this only saves the search.
 */
export function PlanAssets({
  suggestions,
  className,
}: {
  suggestions: AssetSuggestion[];
  className?: string;
}) {
  if (suggestions.length === 0) return null;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        From your studio
      </div>
      <ul className="mt-1 flex flex-col gap-1">
        {suggestions.map(({ asset, reason }) => (
          <li key={`${asset.type}:${asset.id}`}>
            <Link
              href={asset.href}
              className="flex items-start gap-2 rounded-md border border-border bg-surface px-2 py-1.5 text-xs outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-2.5"
            >
              <span className="min-w-0 flex-1">
                <span className="block wrap-anywhere font-medium text-foreground">{asset.name}</span>
                <span className="block wrap-anywhere text-muted-foreground">
                  {STUDIO_ASSET_LABELS[asset.type]} · {reason}
                </span>
              </span>
              <ArrowUpRight aria-hidden className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What the session is for. A native select: nine options, one tap on a phone. */
export function PlanKindSelect({
  id,
  value,
  onChange,
  className,
}: {
  id: string;
  value: SessionKind;
  onChange: (kind: SessionKind) => void;
  className?: string;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value as SessionKind)}
      className={cn(
        "h-8 w-full min-w-0 rounded-md border border-border bg-surface px-2 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
        className,
      )}
    >
      {SESSION_KINDS.map((kind) => (
        <option key={kind} value={kind}>
          {SESSION_KIND_INFO[kind].label}
        </option>
      ))}
    </select>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-0.5 wrap-anywhere text-sm leading-snug text-foreground">{children}</dd>
    </div>
  );
}

/**
 * What a plan says beyond its objective: the first move, the expected
 * output, the kind's rule and where the relevant material is — plus how to
 * tell it is done and the tasks it takes on, when those say something the
 * objective did not (`planDetailRows`).
 */
export function PlanDetails({
  plan,
  className,
}: {
  plan: Pick<
    SessionPlan,
    "objective" | "output" | "definitionOfDone" | "startingAction" | "tasks" | "resources" | "rule"
  >;
  className?: string;
}) {
  const rows = planDetailRows(plan);
  return (
    <dl className={cn("flex flex-col gap-2.5", className)}>
      <Row label="Start by">{plan.startingAction}</Row>
      {rows.doneWhen && <Row label="Done when">{rows.doneWhen}</Row>}
      <Row label="Expected output">{plan.output}</Row>
      {rows.tasks.length > 0 && (
        <Row label={rows.tasksLabel}>
          <ul className="flex list-disc flex-col gap-0.5 pl-4">
            {rows.tasks.map((task) => (
              <li key={task.id}>{task.description}</li>
            ))}
          </ul>
        </Row>
      )}
      {plan.rule && <Row label="Keep in mind">{plan.rule}</Row>}
      {plan.resources.length > 0 && <PlanResources resources={plan.resources} />}
    </dl>
  );
}

export function PlanResources({
  resources,
  className,
}: {
  resources: { label: string; href: string }[];
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {resources.map((r) => (
        <Link
          key={r.href}
          href={r.href}
          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-foreground outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {r.label}
          <ArrowUpRight aria-hidden className="size-3 text-muted-foreground" />
        </Link>
      ))}
    </div>
  );
}
