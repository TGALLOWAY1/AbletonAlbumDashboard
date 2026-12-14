"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Compass, Pause, Play, RefreshCw, Square, X } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { SessionTodoChecklist } from "@/components/session-todo-checklist";
import { TrackTodoList } from "@/components/mobile/track-todo-list";
import { TrackPicker, type PickableTrack } from "@/components/track-picker";
import { SessionTypePicker } from "@/components/session-type-picker";
import { useFocusSession } from "@/components/focus-session-provider";
import { useToast } from "@/components/toast";
import {
  canSelectSessionType,
  resolveTrackSelection,
  shouldReseedGoal,
} from "@/lib/focus-runner";
import type { ActionRow, SessionTypeRow, TrackRow } from "@/lib/types";
import { focusSessionPath } from "@/lib/starter-run";
import { replaceRoute } from "@/lib/nav-stack";
import {
  PlanAlternatives,
  PlanAssets,
  PlanDetails,
  PlanEnergyChips,
  PlanKindSelect,
  PlanTimeChips,
  PlanWhy,
} from "@/components/planner/plan-parts";
import { useSessionPlan } from "@/components/planner/use-session-plan";
import { targetMinutes } from "@/lib/focus-timer";
import {
  FOCUS_START_PARAM,
  SESSION_KIND_INFO,
  SESSION_KIND_PARAM,
  type SessionKind,
} from "@/lib/session-kinds";
import { cn } from "@/lib/utils";
import { APP_CHROME } from "@/lib/layout-chrome";
import type { PlannerTrack } from "@/lib/session-planner";
import { kindForSessionType, sessionTypeIdForPlan } from "@/lib/session-vocabulary";
import type { StudioAsset } from "@/lib/studio-assets";

export function FocusRunner({
  track,
  sessionType,
  sessionTypes,
  tracks,
  trackTodos,
  plannerTrack = null,
  studioAssets,
  initialKind = null,
  initialMinutes = null,
}: {
  track: TrackRow | null;
  sessionType?: SessionTypeRow | null;
  sessionTypes?: SessionTypeRow[];
  tracks?: PickableTrack[];
  trackTodos?: ActionRow[];
  /** What the planner reads off this page's track; null on `/focus/new`. */
  plannerTrack?: PlannerTrack | null;
  /** What the studio already has, for "from your studio" beside the plan. */
  studioAssets?: StudioAsset[];
  /** `?kind=` — arriving from a quick action opens the page already planned. */
  initialKind?: SessionKind | null;
  /** `?minutes=` */
  initialMinutes?: number | null;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const ctx = useFocusSession();
  const { toast } = useToast();
  const kindFieldId = useId();

  // A session on a song opens planned — the kind its milestone calls for, or
  // the one a quick action arrived with — so it starts with an objective and
  // an expected output by default. "No plan" puts back the open-ended runner
  // this page has always been, which is also how a track-less session opens
  // unless a kind came with it.
  //
  // A session type that arrived with the page (`?type=`, carried across a
  // track switch) is a choice already made, and while a plan is showing the
  // type picker is not. So on a song the type is read as the kind it means
  // ("Mixing" plans a mixing session), and one that means no kind — the
  // user's own "Drum & Bass Design" — opens with no plan, where its picker
  // is on screen. Never silently dropped.
  const typeKind = plannerTrack && sessionType ? kindForSessionType(sessionType.name) : null;
  const startingKind = initialKind ?? typeKind;
  const [planning, setPlanning] = useState(
    initialKind != null || (plannerTrack != null && (sessionType == null || typeKind != null)),
  );
  const planner = useSessionPlan({
    track: plannerTrack,
    initialKind: startingKind,
    initialMinutes,
    assets: studioAssets,
  });
  // On a phone the plan opens as its conclusion — the kind, the length and
  // the objective — with the controls that change it behind "Change". Shown
  // whole, it was several screens between the song's name and the clock. The
  // wide arrangement has a column for it and always shows everything.
  const [planOpen, setPlanOpen] = useState(false);
  const planBodyId = useId();

  // The next action is the top of the open task list — an ordering, not a
  // stored flag — so the session goal and the track page always agree about
  // what "next" means without a second copy of the row.
  const nextTask = trackTodos?.[0] ?? null;

  // This page "owns" the running session when its track matches (track mode)
  // or when the active session has no track (track-less mode).
  const pageOwnsSession = !ctx.starter && (track ? ctx.trackId === track.id : ctx.trackId === null);

  const isOtherSessionActive =
    ctx.phase !== "idle" && !pageOwnsSession;

  // The moment this page's session stops, send the user to the full-screen
  // production-logging page. The FocusSessionProvider lives in the root layout,
  // so its state survives this client navigation.
  //
  // It *replaces* this page: a stopped session cannot be resumed, so the timer
  // has nothing left to offer, and leaving it in history made Back on the log
  // page land here — where this effect sent the user straight back to the
  // log. Back from the log now goes to wherever the session was started.
  useEffect(() => {
    if (pageOwnsSession && ctx.phase === "stopped") {
      replaceRoute(router, pathname, "/focus/log");
    }
  }, [pageOwnsSession, ctx.phase, router, pathname]);

  // Before Start, the session type picker is local state seeded from the
  // `?type=` the sidebar's start button may have arrived with. Once a
  // session is running, `ctx.sessionTypeId` is the only copy that matters —
  // the picker writes straight to it so the log page (which reads the
  // context directly) sees the change immediately.
  const [pendingSessionTypeId, setPendingSessionTypeId] = useState<string | null>(
    sessionType?.id ?? null,
  );
  const phaseForType = pageOwnsSession ? ctx.phase : "idle";
  const effectiveSessionTypeId =
    phaseForType === "idle" ? pendingSessionTypeId : ctx.sessionTypeId;
  const effectiveSessionType =
    sessionTypes?.find((t) => t.id === effectiveSessionTypeId) ?? null;

  // The goal re-seeds from the (new) track's top task whenever the attached
  // track changes underneath a running session, unless the user has typed
  // their own goal — see `shouldReseedGoal`. Read off individually rather
  // than as `ctx.x` so the effect only reruns when one of these actually
  // changes, not on every ~250ms timer tick.
  const { phase: ctxPhase, goalTrackId, goalEdited, seedGoal } = ctx;
  useEffect(() => {
    if (!pageOwnsSession || ctxPhase === "idle") return;
    const trackId = track?.id ?? null;
    if (shouldReseedGoal({ trackId, goalTrackId, goalEdited })) {
      seedGoal(trackId, nextTask?.description ?? "");
    }
  }, [
    pageOwnsSession,
    ctxPhase,
    track?.id,
    goalTrackId,
    goalEdited,
    seedGoal,
    nextTask?.description,
  ]);

  const handleTrackChange = (nextId: string | null) => {
    const running = pageOwnsSession && ctx.phase !== "idle";
    // A running session with a kind answers to the kind, not to a type the
    // page is no longer showing: one that is about a song cannot lose it.
    if (running && ctx.kind && nextId === null && SESSION_KIND_INFO[ctx.kind].needsTrack) {
      toast(
        `${SESSION_KIND_INFO[ctx.kind].label} sessions are about one song — stop this one to start a session without a track.`,
      );
      return;
    }
    // The type only has a say while it is on screen (see `asksSessionType`).
    const typeDecides = running ? ctx.kind == null : !planning;
    const result = resolveTrackSelection({
      nextTrackId: nextId,
      sessionTypeRequiresTrack: typeDecides && (effectiveSessionType?.requires_track ?? false),
      sessionTypeName: effectiveSessionType?.name,
    });
    if (!result.allowed) {
      toast(result.reason);
      return;
    }
    // A running/paused session carries its identity in the provider, not the
    // URL — patch it before navigating so the new page recognizes ownership
    // (and keeps ticking) the instant it mounts, instead of a frame where it
    // looks like a session running "elsewhere".
    if (running) {
      const nextTrack = nextId ? (tracks?.find((t) => t.id === nextId) ?? null) : null;
      ctx.setTrack(nextId, nextTrack?.name ?? null);
      replaceRoute(router, pathname, result.path);
      return;
    }
    // Before Start there's no session in the provider to carry the picked
    // type across the navigation, so it rides the same `?type=` query the
    // sidebar's start button already uses — both focus pages read it.
    // A plan in progress rides along the same way, so picking the song for
    // an "Arrangement" session does not throw the kind away.
    const params = new URLSearchParams();
    if (pendingSessionTypeId) params.set("type", pendingSessionTypeId);
    if (planning) {
      params.set(SESSION_KIND_PARAM, planner.kind);
      params.set("minutes", String(planner.minutes));
    }
    const query = params.size > 0 ? `?${params}` : "";
    replaceRoute(router, pathname, `${result.path}${query}`);
  };

  const handleSessionTypeChange = (nextId: string | null) => {
    const type = nextId ? (sessionTypes?.find((t) => t.id === nextId) ?? null) : null;
    const currentTrackId = track?.id ?? null;
    if (type && !canSelectSessionType(type, currentTrackId)) {
      toast(`${type.name} sessions require a track.`);
      return;
    }
    if (pageOwnsSession && ctx.phase !== "idle") {
      ctx.setSessionType(nextId);
    } else {
      setPendingSessionTypeId(nextId);
    }
  };

  /** Start this page's session. False when something stopped it (and said so). */
  const start = (): boolean => {
    // A session type flagged requires_track can't run track-less from
    // /focus/new. Only asked of a type the user can see: with a plan showing
    // the type follows the kind, and the kind has its own check below.
    if (!planning && !track && effectiveSessionType?.requires_track) {
      toast(`${effectiveSessionType.name} sessions require a track.`);
      return false;
    }
    if (planning) {
      if (planner.blocked) {
        toast(`${SESSION_KIND_INFO[planner.kind].label} sessions are about one song — pick a track first.`);
        return false;
      }
      // A planned session is asked what it is for once. Its type — the
      // colour it takes in the history — follows from the kind.
      const onTrack = track != null && planner.plan.trackId != null;
      planner.start({
        sessionTypeId: sessionTypeIdForPlan({
          kind: planner.kind,
          types: sessionTypes ?? [],
          pickedTypeId: pendingSessionTypeId,
          hasTrack: onTrack,
        }),
      });
      // An open-ended kind (Create, Build, Perform) runs without a track, so
      // its session belongs to the track-less runner, not this track's page.
      if (track && planner.plan.trackId == null) replaceRoute(router, pathname, "/focus/new");
      return true;
    }
    ctx.start({
      trackId: track?.id ?? null,
      trackName: track?.name ?? effectiveSessionType?.name ?? null,
      sessionTypeId: effectiveSessionType?.id ?? null,
      // Committing to one outcome up front; the log page asks whether you
      // got there. Defaults to the top open task.
      goal: nextTask?.description ?? "",
    });
    return true;
  };

  // "Resume production" on the dashboard arrives with `?start=1`: the button
  // said what it would do, so the session begins rather than waiting for a
  // second press on Start. The flag is read from the live URL — not handed
  // down by the server page, whose rendered copy the router restores on Back
  // — and removed before anything else, so Back and reload cannot start
  // another. It waits for the provider to restore a stored session first: on
  // a hard load that happens after this page's first effects, and starting
  // then would overwrite a session that was already running.
  const startFlagRead = useRef(false);
  useEffect(() => {
    if (!ctx.isHydrated || startFlagRead.current) return;
    startFlagRead.current = true;
    const url = new URL(window.location.href);
    if (url.searchParams.get(FOCUS_START_PARAM) !== "1") return;
    url.searchParams.delete(FOCUS_START_PARAM);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    if (isOtherSessionActive) return;
    if (ctx.phase === "paused") {
      ctx.resume();
    } else if (ctx.phase === "idle" && start()) {
      // One press started a timer, so one press takes it back.
      toast(
        planning
          ? `Started a ${planner.plan.minutes}-minute ${SESSION_KIND_INFO[planner.kind].label} session`
          : "Session started",
        { duration: 6000, action: { label: "Cancel", onClick: ctx.cancelStart } },
      );
    }
  });

  const activeFocusPath = focusSessionPath(ctx);

  if (isOtherSessionActive) {
    return (
      <ActiveElsewhereNotice
        activeTrackName={ctx.starter?.template.name ?? ctx.trackName}
        onReturn={() => router.push(activeFocusPath)}
        onStopAndLog={() => {
          ctx.stop();
          router.push(activeFocusPath);
        }}
      />
    );
  }

  const phase = pageOwnsSession ? ctx.phase : "idle";
  const elapsedMs = pageOwnsSession ? ctx.elapsedMs : 0;
  const todos = pageOwnsSession ? ctx.todos : [];
  const notes = pageOwnsSession ? ctx.notes : "";
  const goal = pageOwnsSession ? ctx.goal : "";

  const headline = track?.name ?? effectiveSessionType?.name ?? "Focus";

  // The session type is asked for only when nothing else says what the
  // session is: under "No plan" before Start, and during a session that was
  // started without a kind. A planned session's type follows its kind
  // (`session-vocabulary.ts`), so asking again would be the same question in
  // a second vocabulary.
  const asksSessionType = phase === "idle" ? !planning : ctx.kind == null;

  // The arrangement follows the page's own width, not the viewport's — the
  // sidebar takes 16rem of a desktop window. Under 56rem (`@4xl`) this is the
  // single centred column a phone has always had, untouched: the wrappers
  // added for the wide arrangement are `contents` or hidden there. From 56rem
  // the column becomes a two-column grid — the work (header, plan and tasks)
  // on the left, the session (clock, goal, notes, pickers, controls) down a
  // card on the right — by placing the same elements, not by rendering a
  // second copy.
  //
  // Document order is unchanged, so Tab and a screen reader still go header,
  // plan, tasks, goal, notes, pickers, controls, which is also the order on
  // screen. The clock is the one thing drawn out of order (top of the card)
  // and it is not focusable. The card is a backdrop in the grid rather than a
  // wrapper, because its contents come from two parents in the phone column.
  return (
    <div className="@container">
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-10 text-center max-md:pb-16 @4xl:mx-auto @4xl:grid @4xl:max-w-7xl @4xl:grid-cols-[minmax(0,1fr)_24rem] @4xl:grid-rows-[auto_auto_auto_auto_auto_1fr] @4xl:items-start @4xl:gap-x-10 @4xl:gap-y-5">
        <div
          aria-hidden
          className="hidden rounded-lg border border-border bg-surface shadow-sm @4xl:col-start-2 @4xl:row-start-2 @4xl:row-end-6 @4xl:block @4xl:self-stretch"
        />
        <div className="flex w-full justify-start @4xl:col-span-2 @4xl:row-start-1">
          {/* A real step back, not a link to the track: pushing the track
              again made the track's own Back arrow return here, and this one
              return there, for ever. */}
          {track ? (
            <BackLink fallback={`/tracks/${track.id}`} label="Back to track" />
          ) : (
            <BackLink fallback="/" label="Back to Home" />
          )}
        </div>

        <div className="flex flex-col gap-3 @4xl:contents">
          <div className="contents @4xl:col-start-1 @4xl:row-start-2 @4xl:row-end-7 @4xl:flex @4xl:min-w-0 @4xl:flex-col @4xl:gap-3 @4xl:text-left">
            <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
              {track ? "Focus" : "Session"}
            </div>
            <h1 className="text-4xl font-semibold tracking-tight">{headline}</h1>
            {track && (
              <p className="text-lg text-muted-foreground">
                {nextTask
                  ? nextTask.description
                  : "No open tasks — add one below to anchor the session."}
              </p>
            )}
            {phase === "idle" &&
              (planning ? (
                <section
                  aria-label="Session plan"
                  className="mx-auto mt-2 flex w-full max-w-md flex-col gap-3 rounded-xl border border-border bg-surface p-4 text-left @4xl:mx-0 @4xl:max-w-none"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="min-w-0 text-sm font-semibold">
                      Session plan
                      {!planOpen && (
                        // Its own line: beside the heading it wrapped after
                        // the separator on a 375px phone.
                        <span className="block truncate text-xs font-normal text-muted-foreground @4xl:hidden">
                          {SESSION_KIND_INFO[planner.kind].label} · {planner.plan.minutes} min
                        </span>
                      )}
                    </h2>
                    <div className="flex shrink-0 items-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-muted-foreground pointer-coarse:h-9 @4xl:hidden"
                        aria-expanded={planOpen}
                        aria-controls={planBodyId}
                        onClick={() => setPlanOpen((open) => !open)}
                      >
                        {planOpen ? "Done" : "Change"}
                        <ChevronDown
                          className={cn("h-3.5 w-3.5 transition-transform", planOpen && "rotate-180")}
                          aria-hidden
                        />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="-mr-2 h-7 px-2 text-xs text-muted-foreground pointer-coarse:h-9"
                        onClick={() => setPlanning(false)}
                      >
                        <X className="h-3.5 w-3.5" />
                        No plan
                      </Button>
                    </div>
                  </div>
                  {/* `contents`, so the section's own gap still spaces these. */}
                  <div
                    id={planBodyId}
                    className={planOpen ? "contents" : "hidden @4xl:contents"}
                  >
                    <PlanTimeChips value={planner.minutes} onChange={planner.setMinutes} />
                    {plannerTrack && (
                      <PlanEnergyChips value={planner.energy} onChange={planner.setEnergy} />
                    )}
                    <div className="flex items-center gap-2">
                      <label htmlFor={kindFieldId} className="shrink-0 text-xs text-muted-foreground">
                        Focus
                      </label>
                      <PlanKindSelect id={kindFieldId} value={planner.kind} onChange={planner.setKind} />
                      {planner.hasAnother && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 shrink-0 px-2 text-xs pointer-coarse:h-10"
                          onClick={planner.another}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Another
                        </Button>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {!planner.plan.grounded
                        ? "First step"
                        : planner.recommended
                          ? "Recommended"
                          : "Your pick"}
                    </div>
                    <p className="mt-0.5 wrap-anywhere text-base font-semibold leading-snug">
                      {planner.plan.objective}
                    </p>
                    <p className="mt-1 wrap-anywhere text-xs text-muted-foreground">
                      {planner.plan.reason}
                    </p>
                    {planner.recommendation && (
                      <PlanWhy
                        recommendation={planner.recommendation}
                        className={cn("mt-2", !planOpen && "hidden @4xl:block")}
                      />
                    )}
                  </div>
                  <div className={planOpen ? "contents" : "hidden @4xl:contents"}>
                    <PlanAlternatives
                      alternatives={planner.alternatives}
                      currentKind={planner.kind}
                      onChoose={planner.choose}
                    />
                    <PlanDetails plan={planner.plan} />
                    <PlanAssets suggestions={planner.suggestions} />
                  </div>
                </section>
              ) : (
                <div className="mx-auto mt-1 @4xl:mx-0">
                  <Button type="button" variant="outline" size="sm" onClick={() => setPlanning(true)}>
                    <Compass className="h-4 w-4" />
                    Plan this session
                  </Button>
                </div>
              ))}
            {phase !== "idle" && pageOwnsSession && ctx.kind && (
              <section
                aria-label="Session plan"
                className="mx-auto mt-2 flex w-full max-w-md flex-col gap-3 rounded-xl border border-border bg-surface p-4 text-left @4xl:mx-0 @4xl:max-w-none"
              >
                <h2 className="text-sm font-semibold">
                  {SESSION_KIND_INFO[ctx.kind].label} session
                  {ctx.targetMs != null && (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {targetMinutes(ctx.targetMs)} min planned
                    </span>
                  )}
                </h2>
                <PlanDetails
                  plan={{
                    objective: ctx.brief?.objective ?? ctx.goal,
                    output: SESSION_KIND_INFO[ctx.kind].output,
                    definitionOfDone: ctx.brief?.definitionOfDone ?? SESSION_KIND_INFO[ctx.kind].doneWhen,
                    startingAction: ctx.brief?.startingAction ?? "Open the project and begin.",
                    tasks: (ctx.brief?.items ?? []).map((description, index) => ({
                      id: `item-${index}`,
                      description,
                      stage: null,
                      estimatedMinutes: null,
                      sectionId: null,
                      priority: null,
                    })),
                    resources: ctx.brief?.resources ?? [],
                    rule: SESSION_KIND_INFO[ctx.kind].rule ?? null,
                  }}
                />
              </section>
            )}
            <div className="mx-auto mt-2 w-full max-w-md text-left @4xl:mx-0 @4xl:max-w-none">
              {track ? (
                <TrackTodoList
                  trackId={track.id}
                  initial={trackTodos ?? []}
                  variant="mobile"
                />
              ) : (
                <SessionTodoChecklist
                  items={todos}
                  onChange={ctx.setTodos}
                  placeholder="Add a task for this session…"
                />
              )}
            </div>
          </div>
          <div className="contents @4xl:col-start-2 @4xl:row-start-3 @4xl:flex @4xl:flex-col @4xl:gap-5 @4xl:px-6">
            {phase !== "idle" && (
              <div className="mx-auto mt-1 w-full max-w-md text-left @4xl:mt-0 @4xl:max-w-none">
                <Label htmlFor="focus-goal" className="text-xs text-muted-foreground">
                  This session&apos;s goal
                </Label>
                <Input
                  id="focus-goal"
                  value={goal}
                  onChange={(e) => ctx.setGoal(e.target.value)}
                  placeholder="One outcome you're aiming for…"
                  className="mt-1"
                />
              </div>
            )}
            <div className="mx-auto mt-1 w-full max-w-md text-left @4xl:mt-0 @4xl:max-w-none">
              <Label htmlFor="focus-notes" className="text-xs text-muted-foreground">
                Session notes
              </Label>
              <Textarea
                id="focus-notes"
                value={notes}
                onChange={(e) => ctx.setNotes(e.target.value)}
                rows={3}
                placeholder="Jot ideas, blockers, or thoughts as they come up…"
                className="mt-1"
              />
            </div>
          </div>
        </div>

        <div className="font-mono text-7xl tabular-nums @4xl:col-start-2 @4xl:row-start-2 @4xl:self-center @4xl:px-6 @4xl:pt-6 @4xl:text-center @4xl:text-6xl">
          {formatHMS(elapsedMs)}
        </div>

        {/* Track and session type — pick or change either before Start and
            while running. One row from `md:`, stacked on a phone and in the
            wide arrangement's card. */}
        <div className="mx-auto flex w-full max-w-md flex-col gap-3 text-left md:flex-row md:items-start @4xl:col-start-2 @4xl:row-start-4 @4xl:max-w-none @4xl:flex-col @4xl:items-stretch @4xl:px-6">
          {tracks && (
            <TrackPicker
              tracks={tracks}
              value={track?.id ?? null}
              onChange={handleTrackChange}
              size="lg"
              className="md:flex-1"
            />
          )}
          {asksSessionType && sessionTypes && sessionTypes.length > 0 && (
            <div className="flex min-w-0 flex-col gap-1 md:flex-1">
              <SessionTypePicker
                types={sessionTypes}
                value={effectiveSessionTypeId}
                onChange={handleSessionTypeChange}
                isDisabled={(t) => !canSelectSessionType(t, track?.id ?? null)}
                disabledHint="Requires a track — pick one first."
                size="lg"
              />
              {!track &&
                sessionTypes.some(
                  (t) => t.id !== effectiveSessionTypeId && t.requires_track,
                ) && (
                  <p className="text-xs text-muted-foreground">
                    Some session types need a track — pick one above to unlock them.
                  </p>
                )}
            </div>
          )}
        </div>

        {/* On a phone these are a bar fixed above the bottom nav — the bar the
            session-starter page has — because Start used to be the last thing
            on a page several screens long, and Stop the last thing under a
            task list. `max-md:` and not a container query: the bar is placed
            against the viewport, and what it must clear (the bottom nav)
            exists below `md:` only. From `md:` up they are in the flow, where
            they have always been. It is one element in both, so there is one
            Start button. The positioning is `APP_CHROME.phoneActionBar`. */}
        <div
          data-phone-bar
          className={cn(
            "flex flex-wrap items-center justify-center gap-3 max-md:flex-nowrap max-md:[&>button]:min-w-0 max-md:[&>button]:flex-1 @4xl:col-start-2 @4xl:row-start-5 @4xl:w-full @4xl:px-6 @4xl:pb-6 @4xl:*:flex-1",
            APP_CHROME.phoneActionBar,
          )}
        >
          {phase !== "idle" && (
            // The big clock scrolls away with the page; the bar does not.
            <span
              aria-hidden
              className="shrink-0 font-mono text-base tabular-nums text-muted-foreground md:hidden"
            >
              {formatHMS(elapsedMs)}
            </span>
          )}
          {phase === "idle" && (
            <Button size="lg" onClick={start}>
              <Play className="h-5 w-5" />
              {planning ? `Start ${planner.plan.minutes}-minute session` : "Start session"}
            </Button>
          )}
          {phase === "running" && (
            <>
              <Button size="lg" variant="outline" onClick={ctx.pause}>
                <Pause className="h-5 w-5" />
                Pause
              </Button>
              <Button size="lg" variant="accent" onClick={ctx.stop}>
                <Square className="h-5 w-5" />
                Stop &amp; log
              </Button>
            </>
          )}
          {phase === "paused" && (
            <>
              <Button size="lg" onClick={ctx.resume}>
                <Play className="h-5 w-5" />
                Resume
              </Button>
              <Button size="lg" variant="accent" onClick={ctx.stop}>
                <Square className="h-5 w-5" />
                Stop &amp; log
              </Button>
            </>
          )}
          {phase === "stopped" && (
            <Button size="lg" onClick={() => replaceRoute(router, pathname, "/focus/log")}>
              <Square className="h-5 w-5" />
              Log session
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function ActiveElsewhereNotice({
  activeTrackName,
  onReturn,
  onStopAndLog,
}: {
  activeTrackName: string | null;
  onReturn: () => void;
  onStopAndLog: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-6 text-center">
      <div className="flex flex-col gap-2">
        <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
          Focus
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">
          A session is already running
        </h1>
        <p className="text-muted-foreground">
          You have an active focus session on{" "}
          <span className="font-medium text-foreground">
            {activeTrackName ?? "another track"}
          </span>
          . Return to it or stop and log it before starting a new one.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button size="lg" onClick={onReturn}>
          Return to session
        </Button>
        <Button size="lg" variant="outline" onClick={onStopAndLog}>
          Stop &amp; log
        </Button>
      </div>
    </div>
  );
}

function formatHMS(totalMs: number) {
  const totalSeconds = Math.max(0, Math.floor(totalMs / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h.toString().padStart(2, "0")}:${m
    .toString()
    .padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}
