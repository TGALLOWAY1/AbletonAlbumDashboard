"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PLANNER_MINUTES, type SessionPlan } from "@/lib/session-planner";
import {
  SESSION_KIND_INFO,
  SESSION_KINDS,
  type SessionKind,
} from "@/lib/session-kinds";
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
 * Everything a plan says beyond its objective: the expected output, how to
 * tell it is done, the first move, the tasks it takes on, the kind's rule and
 * where the relevant material is.
 */
export function PlanDetails({
  plan,
  className,
}: {
  plan: Pick<
    SessionPlan,
    "output" | "definitionOfDone" | "startingAction" | "tasks" | "resources" | "rule"
  >;
  className?: string;
}) {
  return (
    <dl className={cn("flex flex-col gap-2.5", className)}>
      <Row label="Start by">{plan.startingAction}</Row>
      <Row label="Done when">{plan.definitionOfDone}</Row>
      <Row label="Expected output">{plan.output}</Row>
      {plan.tasks.length > 0 && (
        <Row label={plan.tasks.length === 1 ? "Task" : "Tasks"}>
          <ul className="flex list-disc flex-col gap-0.5 pl-4">
            {plan.tasks.map((task) => (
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
