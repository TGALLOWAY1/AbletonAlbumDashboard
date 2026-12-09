"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AudioLines, RotateCcw } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useFocusSession } from "@/components/focus-session-provider";
import { useToast } from "@/components/toast";
import { completeSession, loadHandoffContext } from "@/app/actions/sessions";
import type { HandoffContext } from "@/lib/data/handoff";
import { formatHoursNumber, parseHours } from "@/lib/estimates";
import {
  SessionHandoffCard,
  type HandoffDraft,
} from "./session-handoff-card";
import {
  PRODUCTION_ACTIVITIES,
  type ProductionActivityKey,
} from "@/lib/production-activities";
import {
  type SessionTypeRow,
  type TrackRow,
} from "@/lib/types";
import { SessionOverviewCard } from "./session-overview-card";
import {
  ProductionActivityGrid,
  type ActivityState,
} from "./production-activity-grid";
import { SessionOutcomeRating } from "./session-outcome-rating";
import { SessionCompletionSummary } from "./session-completion-summary";
import { StarterSessionWrapUp } from "@/components/session-starters/session-wrap-up";
import { leaveFor } from "@/lib/nav-stack";

const EMPTY_ACTIVITIES: ActivityState = Object.fromEntries(
  PRODUCTION_ACTIVITIES.map((a) => [a.key, { minutes: 0, note: "" }]),
) as ActivityState;

export function SessionLogPage({
  tracks,
  sessionTypes,
}: {
  tracks: TrackRow[];
  sessionTypes: SessionTypeRow[];
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "/focus/log";
  const ctx = useFocusSession();
  const [pending, startTx] = useTransition();
  const [settled, setSettled] = useState(false);
  // Set just before the session is reset on the way out (saved or
  // discarded). The reset lands a render before the route change does, and
  // without this the page flashed "No session to log" beside the
  // "Session logged" toast.
  const [leaving, setLeaving] = useState(false);
  const { toast } = useToast();

  // Freeze the start/end window once, when the page first has a session, so the
  // displayed "Started" time and the saved start/end don't drift on re-render.
  const [timeWindow] = useState(() => {
    const ended = new Date();
    const started = new Date(ended.getTime() - ctx.accumulatedMs);
    return { startedAt: started, endedAt: ended };
  });

  const [activities, setActivities] = useState<ActivityState>(EMPTY_ACTIVITIES);
  const [goalAchieved, setGoalAchieved] = useState<boolean | null>(null);
  const [progressImpact, setProgressImpact] = useState<number | null>(null);
  const [enjoyment, setEnjoyment] = useState<number | null>(null);
  const [generalNote, setGeneralNote] = useState(() => ctx.notes ?? "");

  // The hand-off. Its prefill (the track's open tasks and current estimate)
  // is fetched once the stopped session's track is known — that lives in the
  // browser, so the server could not preload it. A field the user has typed
  // in is never overwritten when the prefill lands.
  const [handoff, setHandoff] = useState<HandoffDraft>({
    whatChanged: "",
    nextAction: "",
    hours: "",
  });
  const [handoffTouched, setHandoffTouched] = useState<Set<keyof HandoffDraft>>(
    () => new Set(),
  );
  const [handoffContext, setHandoffContext] = useState<HandoffContext | null>(null);
  const handoffTrackId = ctx.phase === "stopped" ? ctx.trackId : null;
  useEffect(() => {
    if (!handoffTrackId) return;
    let cancelled = false;
    loadHandoffContext(handoffTrackId).then((context) => {
      if (!cancelled) setHandoffContext(context);
    });
    return () => {
      cancelled = true;
    };
  }, [handoffTrackId]);
  const patchHandoff = (patch: Partial<HandoffDraft>) => {
    setHandoff((prev) => ({ ...prev, ...patch }));
    setHandoffTouched((prev) => {
      const next = new Set(prev);
      (Object.keys(patch) as (keyof HandoffDraft)[]).forEach((k) => next.add(k));
      return next;
    });
  };

  // Give sessionStorage a tick to hydrate before deciding there's no session
  // (covers a hard reload landing directly on /focus/log).
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), 80);
    return () => clearTimeout(id);
  }, []);

  const hasSession = ctx.phase === "stopped" || ctx.accumulatedMs > 0;

  const track = ctx.trackId
    ? (tracks.find((t) => t.id === ctx.trackId) ?? null)
    : null;
  const sessionType = ctx.sessionTypeId
    ? (sessionTypes.find((t) => t.id === ctx.sessionTypeId) ?? null)
    : null;
  const contextLabel =
    track?.name ?? ctx.trackName ?? sessionType?.name ?? "Focus session";

  // The open task the session's goal was seeded from, if it still is one.
  // Reaching the goal offers to tick it, and the next action then defaults to
  // the task after it — the list moves on without being opened.
  const openTasks = useMemo(() => handoffContext?.openTasks ?? [], [handoffContext]);
  const goalText = ctx.goal.trim().toLowerCase();
  const goalTask =
    goalText === ""
      ? null
      : (openTasks.find((t) => t.description.trim().toLowerCase() === goalText) ??
        null);
  const willCompleteGoalTask = goalAchieved === true && goalTask != null;
  const remainingTasks = willCompleteGoalTask
    ? openTasks.filter((t) => t.id !== goalTask.id)
    : openTasks;
  const suggestedNext = remainingTasks[0]?.description ?? "";
  const currentHours = handoffContext?.hoursRemaining ?? null;
  const handoffDraft: HandoffDraft = {
    whatChanged: handoff.whatChanged,
    nextAction: handoffTouched.has("nextAction") ? handoff.nextAction : suggestedNext,
    hours: handoffTouched.has("hours")
      ? handoff.hours
      : currentHours == null
        ? ""
        : formatHoursNumber(currentHours),
  };

  const sessionMinutes = Math.round(ctx.accumulatedMs / 60_000);
  const totalTracked = useMemo(
    () =>
      PRODUCTION_ACTIVITIES.reduce(
        (sum, a) => sum + activities[a.key].minutes,
        0,
      ),
    [activities],
  );

  const patchActivity = (
    key: ProductionActivityKey,
    patch: Partial<{ minutes: number; note: string }>,
  ) => {
    setActivities((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  };

  const resetActivities = () => setActivities(EMPTY_ACTIVITIES);

  // One-tap logging: assign the whole session to a single activity. The grid
  // below stays available for fine-tuning longer sessions.
  const applyPreset = (key: ProductionActivityKey) => {
    const minutes = Math.max(1, sessionMinutes);
    setActivities((prev) => {
      const next = { ...prev };
      PRODUCTION_ACTIVITIES.forEach((a) => {
        next[a.key] = {
          ...next[a.key],
          minutes: a.key === key ? minutes : 0,
        };
      });
      return next;
    });
  };

  const presetKey = useMemo(() => {
    const nonZero = PRODUCTION_ACTIVITIES.filter(
      (a) => activities[a.key].minutes > 0,
    );
    return nonZero.length === 1 ? nonZero[0].key : null;
  }, [activities]);

  const autoBalance = () => {
    const active = PRODUCTION_ACTIVITIES.filter(
      (a) => activities[a.key].minutes > 0,
    );
    if (active.length === 0 || sessionMinutes <= 0) return;
    const per = Math.max(0, Math.round(sessionMinutes / active.length / 5) * 5);
    setActivities((prev) => {
      const next = { ...prev };
      active.forEach((a, i) => {
        // Put the rounding remainder on the first activity so the total lands
        // exactly on the tracked session duration.
        const mins =
          i === 0 ? sessionMinutes - per * (active.length - 1) : per;
        next[a.key] = { ...next[a.key], minutes: Math.max(0, mins) };
      });
      return next;
    });
  };

  const discard = () => {
    if (
      !window.confirm(
        "Discard this session without saving? Your tracked time and notes will be lost.",
      )
    )
      return;
    setLeaving(true);
    ctx.reset();
    leaveFor(router, pathname, track ? `/tracks/${track.id}` : "/");
  };

  const save = () => {
    const hours = parseHours(handoffDraft.hours);
    if (track && handoffDraft.hours.trim() !== "" && hours == null) {
      toast("Hours remaining needs a number, like 3.5 — or clear the field.");
      return;
    }

    startTx(async () => {
      try {
        const result = await completeSession({
          trackId: ctx.trackId,
          sessionTypeId: ctx.sessionTypeId,
          startedAt: timeWindow.startedAt.toISOString(),
          endedAt: timeWindow.endedAt.toISOString(),
          notesMd: generalNote.trim(),
          // The goal has its own columns since migration 0040; the action
          // falls back to the notes line on a database without them.
          goal: ctx.goal.trim(),
          goalAchieved,
          workflow: ctx.kind,
          improved: track ? handoffDraft.whatChanged.trim() : "",
          nextAction: track ? handoffDraft.nextAction.trim() : "",
          hoursRemaining: track ? hours : null,
          actionId: willCompleteGoalTask ? goalTask.id : null,
          completeAction: willCompleteGoalTask,
          enjoymentRating: enjoyment,
          progressImpact,
          activities: PRODUCTION_ACTIVITIES.map((a) => ({
            key: a.key,
            minutes: activities[a.key].minutes,
            note: activities[a.key].note,
          })),
          // Track sessions own their to-dos via the track itself; only the
          // track-less flow carries an ephemeral checklist worth persisting.
          todos: track
            ? undefined
            : ctx.todos
                .map((t) => ({ description: t.description.trim(), done: t.done }))
                .filter((t) => t.description.length > 0),
        });
        // Saved; anything here is a part of the hand-off that did not land.
        result.warnings.forEach((warning) => toast(warning));
        setLeaving(true);
        ctx.reset();
        // Back to where the session started rather than a fresh copy of it:
        // a pushed track page put this finished log, and the timer, behind
        // the track's own Back arrow.
        leaveFor(router, pathname, track ? `/tracks/${track.id}` : "/");
      } catch (e) {
        toast((e as Error).message);
      }
    });
  };

  // --- Render guards -------------------------------------------------------
  if (leaving) {
    return (
      <div
        role="status"
        className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground"
      >
        Taking you back…
      </div>
    );
  }
  if (ctx.starter && ctx.phase === "stopped") {
    return <StarterSessionWrapUp onLeave={() => setLeaving(true)} />;
  }

  if (!hasSession) {
    if (!settled) {
      return (
        <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">
          Preparing your session…
        </div>
      );
    }
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 text-center">
        <h1 className="text-xl font-semibold">No session to log</h1>
        <p className="text-muted-foreground">
          Start a focus session, then stop it to log how you spent your time.
        </p>
        <Button asChild>
          <Link href="/">Back to Home</Link>
        </Button>
      </div>
    );
  }

  // One column under 56rem of page width (a phone, or a narrow window beside
  // the sidebar). From there, two: what happened — the overview, the goal,
  // the hand-off and the time breakdown — on the left, and the verdict and
  // Save on the right. The column wrappers are `contents` in the narrow
  // layout, so it is the same column it always was, and both read in
  // document order.
  return (
    <div className="@container">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4 pb-8 @4xl:grid @4xl:max-w-7xl @4xl:grid-cols-[minmax(0,1fr)_20rem] @4xl:items-start @4xl:gap-6 @6xl:grid-cols-[minmax(0,1fr)_24rem]">
        {/* Header */}
        <div className="flex items-center gap-2 @4xl:col-span-2">
          {/* Not the timer: a stopped session cannot restart, and the timer
              forwards a stopped session straight back here. The session stays
              stopped and unlogged, and the focus pill offers to log it. */}
          <BackLink
            fallback={track ? `/tracks/${track.id}` : "/"}
            label="Back"
            variant="icon"
            className="h-9 w-9"
          />
          <div className="flex flex-1 items-center justify-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
              <AudioLines className="h-4 w-4" aria-hidden />
            </span>
            <h1 className="text-lg font-semibold tracking-tight">
              New Focus Session
            </h1>
          </div>
          <span className="w-9" aria-hidden />
        </div>

        <div className="contents @4xl:flex @4xl:min-w-0 @4xl:flex-col @4xl:gap-4">
          <SessionOverviewCard
            startedAt={timeWindow.startedAt}
            durationMinutes={sessionMinutes}
            onEnd={discard}
            ended
          />

          {/* Goal check */}
          {ctx.goal.trim() && (
            <Card className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Session goal
              </div>
              <p className="mt-1 text-sm font-medium">{ctx.goal}</p>
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  variant={goalAchieved === true ? "default" : "outline"}
                  onClick={() =>
                    setGoalAchieved(goalAchieved === true ? null : true)
                  }
                >
                  Reached it
                </Button>
                <Button
                  size="sm"
                  variant={goalAchieved === false ? "accent" : "outline"}
                  onClick={() =>
                    setGoalAchieved(goalAchieved === false ? null : false)
                  }
                >
                  Not yet
                </Button>
              </div>
              {willCompleteGoalTask && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Saving ticks this off the track&apos;s task list.
                </p>
              )}
            </Card>
          )}

          {track && (
            <SessionHandoffCard
              trackName={track.name}
              draft={handoffDraft}
              onChange={patchHandoff}
              openTasks={remainingTasks}
              currentHours={currentHours}
            />
          )}

          {/* Time allocation */}
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">How did you spend your time?</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {contextLabel} · Tap what you mostly did, or break it down in
                  detail below.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={resetActivities}
                className="shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset All
              </Button>
            </div>

            {/* One-tap presets: the fast path for short sessions */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {PRODUCTION_ACTIVITIES.map((a) => (
                <button key={a.key} type="button" onClick={() => applyPreset(a.key)}>
                  <Badge
                    variant={presetKey === a.key ? "primary" : "default"}
                    className="cursor-pointer"
                  >
                    {a.label}
                  </Badge>
                </button>
              ))}
            </div>

            <div className="mt-4 @container">
              <ProductionActivityGrid values={activities} onChange={patchActivity} />
            </div>
          </Card>
        </div>

        <div className="contents @4xl:flex @4xl:flex-col @4xl:gap-4">
          <SessionOutcomeRating
            progressImpact={progressImpact}
            enjoyment={enjoyment}
            onProgressImpactChange={setProgressImpact}
            onEnjoymentChange={setEnjoyment}
          />

          {/* General note */}
          <Textarea
            value={generalNote}
            onChange={(e) => setGeneralNote(e.target.value)}
            rows={2}
            placeholder="Add general note about this session…"
            className="bg-surface"
          />


          <SessionCompletionSummary
            totalTracked={totalTracked}
            sessionMinutes={sessionMinutes}
            onAutoBalance={autoBalance}
            onReset={resetActivities}
          />

          <Button size="lg" className="w-full" onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save Session"}
          </Button>
        </div>
      </div>
    </div>
  );
}
