"use client";

import {
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, RotateCcw } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
  PRODUCTION_ACTIVITY_LABELS,
  type ProductionActivityKey,
} from "@/lib/production-activities";
import { activityPrefill } from "@/lib/session-vocabulary";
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
import { cn } from "@/lib/utils";
import { carrySessionNotes } from "@/lib/handoff";
import { APP_CHROME } from "@/lib/layout-chrome";

/**
 * Whether the optional half of the wrap-up was left open last time. Someone
 * who rates every session should not have to open it every session; someone
 * who never does should not have to scroll past it. It is a preference about
 * this form, so it lives in the browser and not in the database.
 */
const DETAIL_OPEN_KEY = "finish-five:wrap-up-detail";

// localStorage is an external store, so it is read through
// useSyncExternalStore rather than mirrored into state in an effect, so the
// server render and the first client render agree.
const detailListeners = new Set<() => void>();

function subscribeDetail(onChange: () => void): () => void {
  detailListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    detailListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readDetailOpen(): boolean {
  try {
    return window.localStorage.getItem(DETAIL_OPEN_KEY) === "1";
  } catch {
    // Private browsing can refuse storage; the form just opens closed.
    return false;
  }
}

function writeDetailOpen(open: boolean) {
  try {
    window.localStorage.setItem(DETAIL_OPEN_KEY, open ? "1" : "0");
  } catch {
    // See readDetailOpen. The toggle then does nothing, which is the honest
    // result when nothing can be remembered — but it should still open, so
    // fall through to the in-memory flag.
  }
  detailOverride = open;
  detailListeners.forEach((notify) => notify());
}

// What the toggle was last set to in this tab, for when storage refuses.
let detailOverride: boolean | null = null;

function useDetailOpen(): boolean {
  return useSyncExternalStore(
    subscribeDetail,
    () => detailOverride ?? readDetailOpen(),
    () => false,
  );
}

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
  const noteId = useId();
  const detailId = useId();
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

  // The time split, once someone has touched it. Until then it is read off
  // the session (below), not copied in at mount: a hard reload restores the
  // session after this page's first render, the same reason the carried
  // notes are derived.
  const [activityEdits, setActivityEdits] = useState<ActivityState | null>(null);
  const [goalAchieved, setGoalAchieved] = useState<boolean | null>(null);
  const [progressImpact, setProgressImpact] = useState<number | null>(null);
  const [enjoyment, setEnjoyment] = useState<number | null>(null);
  // Notes typed while the timer ran are carried into the wrap-up rather than
  // asked for again: into "What changed" when the session was on a song, into
  // the session note when it was not. They are read off the session until the
  // field is edited — not copied at mount — because a hard reload restores
  // the session a tick after this page first renders.
  const [generalNote, setGeneralNote] = useState("");
  const [noteTouched, setNoteTouched] = useState(false);

  // The time breakdown, the ratings and the extra note are all optional and
  // were most of this page's length, so they sit behind one disclosure.
  const detailOpen = useDetailOpen();
  const toggleDetail = () => writeDetailOpen(!detailOpen);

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
  // Where the notes typed during the session start out — see
  // `carrySessionNotes`.
  const carried = carrySessionNotes({ notes: ctx.notes, hasTrack: track != null });
  const handoffDraft: HandoffDraft = {
    whatChanged: handoffTouched.has("whatChanged")
      ? handoff.whatChanged
      : carried.whatChanged,
    nextAction: handoffTouched.has("nextAction") ? handoff.nextAction : suggestedNext,
    hours: handoffTouched.has("hours")
      ? handoff.hours
      : currentHours == null
        ? ""
        : formatHoursNumber(currentHours),
  };

  // With a song, the session's notes went into the hand-off above; the
  // general note is then a second, optional field and starts empty.
  const noteValue = noteTouched ? generalNote : carried.note;
  const changeNote = (value: string) => {
    setGeneralNote(value);
    setNoteTouched(true);
  };

  const sessionMinutes = Math.round(ctx.accumulatedMs / 60_000);

  // A planned session already said what it was for. Its time is filed under
  // the activity that kind means (`session-vocabulary.ts`) unless the split
  // is opened and changed — the kinds with no such activity stay empty.
  const prefill = useMemo(
    () => activityPrefill(ctx.kind, sessionMinutes),
    [ctx.kind, sessionMinutes],
  );
  const seededActivities: ActivityState = useMemo(
    () =>
      prefill
        ? { ...EMPTY_ACTIVITIES, [prefill.key]: { minutes: prefill.minutes, note: "" } }
        : EMPTY_ACTIVITIES,
    [prefill],
  );
  const activities = activityEdits ?? seededActivities;
  const setActivities = (update: (prev: ActivityState) => ActivityState) =>
    setActivityEdits((prev) => update(prev ?? seededActivities));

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

  const resetActivities = () => setActivityEdits(EMPTY_ACTIVITIES);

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
          notesMd: noteValue.trim(),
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

  const detailFilled =
    totalTracked > 0 ||
    progressImpact != null ||
    enjoyment != null ||
    (track != null && noteValue.trim() !== "");

  const saveButton = (
    <Button size="lg" className="w-full" onClick={save} disabled={pending}>
      {pending ? "Saving…" : "Save session"}
    </Button>
  );

  // The wrap-up is the three things the next session needs — did it reach
  // its goal, what changed, what comes next — and Save. On a phone that is
  // one screen. Everything else the page used to ask (how the minutes split
  // across activities, two ratings, a second note) is optional and sits
  // behind "Add detail", below Save.
  //
  // One column under 56rem of page width (a phone, or a narrow window beside
  // the sidebar). From there, two: what happened on the left, Save and the
  // optional detail on the right. The column wrappers are `contents` in the
  // narrow layout, and both arrangements read in document order.
  return (
    <div className="@container">
      <div
        className={cn(
          "mx-auto flex w-full max-w-xl flex-col gap-4 pb-8 max-md:pb-20 @4xl:grid @4xl:max-w-7xl @4xl:items-start @4xl:gap-6",
          // Closed, the right column holds a button and a line of text. Open,
          // it holds the activity grid, which needs half the page to keep
          // its steppers usable.
          detailOpen
            ? "@4xl:grid-cols-2"
            : "@4xl:grid-cols-[minmax(0,1fr)_20rem] @6xl:grid-cols-[minmax(0,1fr)_24rem]",
        )}
      >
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
          <h1 className="flex-1 text-center text-lg font-semibold tracking-tight">
            Wrap up
          </h1>
          <span className="w-9" aria-hidden />
        </div>

        <div className="contents @4xl:flex @4xl:min-w-0 @4xl:flex-col @4xl:gap-4">
          <SessionOverviewCard
            label={contextLabel}
            startedAt={timeWindow.startedAt}
            durationMinutes={sessionMinutes}
            onDiscard={discard}
          />

          {/* Goal check */}
          {ctx.goal.trim() && (
            <Card className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Session goal
              </div>
              <p className="mt-1 wrap-anywhere text-sm font-medium">{ctx.goal}</p>
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  variant={goalAchieved === true ? "default" : "outline"}
                  aria-pressed={goalAchieved === true}
                  onClick={() =>
                    setGoalAchieved(goalAchieved === true ? null : true)
                  }
                >
                  Reached it
                </Button>
                <Button
                  size="sm"
                  variant={goalAchieved === false ? "accent" : "outline"}
                  aria-pressed={goalAchieved === false}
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

          {track ? (
            <SessionHandoffCard
              trackName={track.name}
              draft={handoffDraft}
              onChange={patchHandoff}
              openTasks={remainingTasks}
              currentHours={currentHours}
            />
          ) : (
            // No song, so no hand-off: the one thing worth keeping is the note.
            <Card className="flex flex-col gap-1.5 p-5">
              <Label htmlFor={noteId}>Notes</Label>
              <Textarea
                id={noteId}
                value={noteValue}
                onChange={(e) => changeNote(e.target.value)}
                rows={3}
                placeholder="What you worked on, and anything worth remembering"
                className="bg-surface"
              />
            </Card>
          )}
        </div>

        <div className="contents @4xl:flex @4xl:flex-col @4xl:gap-4">
          {/* On a phone Save is a bar pinned above the bottom nav, as Start
              and Stop are on the runner: every field on this page is
              optional, so saving must not be at the end of them. */}
          <div data-phone-bar className={APP_CHROME.phoneActionBar}>
            {saveButton}
          </div>

          <Button
            type="button"
            variant="ghost"
            className="w-full justify-between text-muted-foreground"
            aria-expanded={detailOpen}
            aria-controls={detailId}
            onClick={toggleDetail}
          >
            <span>
              {detailOpen
                ? "Hide detail"
                : detailFilled
                  ? "Detail added — show it"
                  : "Add detail"}
              {!detailOpen && !detailFilled && (
                <span className="font-normal">
                  {" "}
                  · time split, ratings{track ? ", a note" : ""}
                </span>
              )}
            </span>
            <ChevronDown
              className={cn("h-4 w-4 transition-transform", detailOpen && "rotate-180")}
              aria-hidden
            />
          </Button>

          {/* `contents` so the cards stay direct children of whichever column
              they are in; hidden, they take no part in the layout at all. */}
          <div id={detailId} className={detailOpen ? "contents" : "hidden"}>
            {/* Time allocation */}
            <Card className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">How did you spend your time?</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {prefill && activityEdits == null
                      ? `Filed under ${PRODUCTION_ACTIVITY_LABELS[prefill.key]}, from the session's plan. Change it if the time went elsewhere.`
                      : "Tap what you mostly did, or break it down below."}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resetActivities}
                  className="shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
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

            <SessionCompletionSummary
              totalTracked={totalTracked}
              sessionMinutes={sessionMinutes}
              onAutoBalance={autoBalance}
              onReset={resetActivities}
            />

            <SessionOutcomeRating
              progressImpact={progressImpact}
              enjoyment={enjoyment}
              onProgressImpactChange={setProgressImpact}
              onEnjoymentChange={setEnjoyment}
            />

            {track && (
              <Textarea
                value={noteValue}
                onChange={(e) => changeNote(e.target.value)}
                rows={2}
                aria-label="General note about this session"
                placeholder="Anything else about this session…"
                className="bg-surface"
              />
            )}

            {/* The detail is longer than a wide window is tall; nobody
                should have to scroll back up past it to save. On a phone the
                pinned bar already is that button. */}
            <div className="max-md:hidden">{saveButton}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
