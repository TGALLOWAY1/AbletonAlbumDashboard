import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, Layers, Plus } from "lucide-react";
import { WidgetBody, WidgetEmpty, WidgetHeader } from "@/components/dashboard/widget-parts";
import { Button } from "@/components/ui/button";
import {
  SECTION_STATUS_DOT_CLASSES,
  sectionCaption,
  unsettledSections,
} from "@/lib/arrangement";
import { WIDGETS, type WidgetProps } from "@/lib/dashboard/widgets";
import { getContextTrack } from "@/lib/data/dashboard";
import { getPlannerTrack } from "@/lib/data/planner";
import { getReferenceSections } from "@/lib/data/reference";
import { MILESTONE_LABELS, type MilestoneKey } from "@/lib/milestones";
import { groupPalette, paletteReadiness, readinessText } from "@/lib/palette";
import { compareToReference } from "@/lib/reference";
import { focusHref, kindForMilestone } from "@/lib/session-kinds";
import type { PlannerTask, PlannerTrack } from "@/lib/session-planner";
import { stepNotesHref } from "@/lib/step-notes";
import { formatMinutes } from "@/lib/task-details";
import {
  arrangementHref,
  finishHref,
  paletteHref,
  referenceHref,
  listenHref,
  refineHref,
} from "@/lib/track-links";
import type { TrackWithDetails } from "@/lib/types";
import { FINISHING_STEP_LABELS } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Stage Workspace — the slice of a song that matters at the milestone it is
 * on. Move the milestone, or select another track, and the card changes with
 * it: sound gaps at Sound Design, unfinished sections at Arrangement, the
 * refinement or mix list, the last blockers at Finish.
 *
 * It is a window, not a second editor. Everything in it links to the page
 * where that thing is worked on, and it deliberately does not redraw the
 * arrangement map the Current Track card already shows — at Arrangement it
 * lists what is *unfinished*, which the map does not put into words.
 *
 * A failed read throws, for the widget's error boundary to report.
 */
export async function StageWorkspaceWidget({
  config,
  selectedTrackId,
}: WidgetProps<"stage-workspace">) {
  const { track } = await getContextTrack(config.trackId, selectedTrackId);

  if (!track) {
    return (
      <>
        <WidgetHeader title={WIDGETS["stage-workspace"].name} />
        <WidgetBody>
          <WidgetEmpty
            icon={Layers}
            title="No track selected"
            hint="Pin a song to the pipeline and this card shows what it needs at its current milestone."
          />
        </WidgetBody>
      </>
    );
  }

  const planner = await getPlannerTrack(track);
  const milestone = planner.milestone;

  return (
    <>
      <WidgetHeader
        title={`${MILESTONE_LABELS[milestone]} workspace`}
        meta={track.name}
        action={
          <Link
            href={focusHref(track.id, { kind: kindForMilestone(milestone) })}
            aria-label={`Plan a ${MILESTONE_LABELS[milestone]} session on ${track.name}`}
            className="-mr-1.5 flex h-7 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-primary hover:bg-primary/10 pointer-coarse:h-9 pointer-coarse:px-2.5"
          >
            <span className="hidden @md/widget:inline">Plan session</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        }
      />
      <WidgetBody className="flex flex-col gap-3">
        {await renderStage(milestone, track, planner)}
      </WidgetBody>
    </>
  );
}

async function renderStage(
  milestone: MilestoneKey,
  track: TrackWithDetails,
  planner: PlannerTrack,
): Promise<ReactNode> {
  switch (milestone) {
    case "sound_design":
      return <SoundDesignStage track={track} planner={planner} />;
    case "arrangement":
      return <ArrangementStage track={track} planner={planner} />;
    case "refinement":
      return (
        <TaskStage
          track={track}
          tasks={planner.tasks.filter((t) => t.stage === "refinement")}
          allTasks={planner.tasks}
          heading="Refinement tasks"
          empty="No refinement tasks yet. Listen through the song and mark what stands out."
          pendingObservations={planner.pendingObservations}
          links={[
            { label: "Refinement workspace", href: refineHref(track.id) },
            { label: "Listen & Identify", href: listenHref(track.id) },
          ]}
        />
      );
    case "mixing": {
      const mixNotes = track.finishingSteps.find((s) => s.key === "mixing_tips");
      return (
        <TaskStage
          track={track}
          tasks={planner.tasks.filter((t) => t.stage === "mixing")}
          allTasks={planner.tasks}
          heading="Mix issues"
          empty="No mixing tasks yet. Note each technical problem as a task tagged Mixing."
          links={[
            {
              label: mixNotes?.noteCount
                ? `Mix notes (${mixNotes.noteCount})`
                : "Mix notes",
              href: stepNotesHref(track.id, "mixing_tips"),
            },
            { label: "Listen & Identify", href: listenHref(track.id) },
          ]}
        />
      );
    }
    case "finish":
      return <FinishStage track={track} planner={planner} />;
    case "ideation":
      return (
        <TaskStage
          track={track}
          tasks={planner.tasks.filter((t) => t.stage === "ideation")}
          allTasks={planner.tasks}
          heading="Idea tasks"
          empty="Nothing noted yet. Capture the core idea — one loop or one hook is enough to move on."
          links={[{ label: "Session starters", href: "/session-starters" }]}
        />
      );
  }
}

// ----------------------------------------------------------------- parts ----

function Figure({ value, label }: { value: ReactNode; label: string }) {
  return (
    <p className="shrink-0 text-sm text-muted-foreground">
      <span className="font-semibold text-foreground">{value}</span> {label}
    </p>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </h3>
  );
}

function Links({ links }: { links: { label: string; href: string }[] }) {
  return (
    <div className="mt-auto flex shrink-0 flex-wrap gap-1.5 pt-1">
      {links.map((l) => (
        <Button key={l.href} asChild size="sm" variant="outline" className="h-7 px-2 text-xs dash-stack:h-9">
          <Link href={l.href}>{l.label}</Link>
        </Button>
      ))}
    </div>
  );
}

function TaskList({ tasks }: { tasks: PlannerTask[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {tasks.map((task) => (
        <li key={task.id} className="flex items-baseline justify-between gap-2 py-1.5 text-sm">
          <span className="min-w-0 wrap-anywhere">{task.description}</span>
          {task.estimatedMinutes != null && (
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {formatMinutes(task.estimatedMinutes)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

// ----------------------------------------------------------- sound design ----

function SoundDesignStage({ track, planner }: { track: TrackWithDetails; planner: PlannerTrack }) {
  const readiness = paletteReadiness(planner.palette);
  const links = [
    { label: "Open palette", href: paletteHref(track.id) },
    { label: "Preset library", href: "/library" },
  ];

  if (readiness.total === 0) {
    return (
      <>
        <p className="text-sm text-muted-foreground">
          No sound palette yet. List what this song needs and the gaps show up here.
        </p>
        <Links links={[{ label: "Start the palette", href: paletteHref(track.id) }, links[1]]} />
      </>
    );
  }

  const gapGroups = groupPalette(readiness.gaps);
  return (
    <>
      <Figure
        value={`${readiness.requiredReady} of ${readiness.required}`}
        label={`required ${readiness.required === 1 ? "sound" : "sounds"} ready`}
      />
      {readiness.gaps.length === 0 ? (
        <p className="flex items-start gap-1.5 text-sm">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            {readiness.ready
              ? "Every required sound is ready — enough to arrange the whole song."
              : readinessText(readiness)}
          </span>
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <Heading>Missing</Heading>
          {gapGroups.map((group) => (
            <div key={group.category} className="flex flex-wrap items-center gap-1.5">
              <span className="w-14 shrink-0 text-xs text-muted-foreground">{group.category}</span>
              {group.items.map((item) => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1 rounded-md border border-dashed border-border px-1.5 py-0.5 text-xs"
                >
                  <Plus aria-hidden className="size-3 text-muted-foreground" />
                  {item.name}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      <Links links={links} />
    </>
  );
}

// ------------------------------------------------------------ arrangement ----

async function ArrangementStage({ track, planner }: { track: TrackWithDetails; planner: PlannerTrack }) {
  const unsettled = unsettledSections(track.sections);
  const reference = planner.hasReference ? await getReferenceSections(track.id) : [];
  const missing = compareToReference(track.sections, reference).missing;
  const links = [
    { label: "Open arrangement", href: arrangementHref(track.id) },
    {
      label: planner.hasReference ? "Reference structure" : "Map a reference",
      href: referenceHref(track.id),
    },
  ];

  if (track.sections.length === 0) {
    return (
      <>
        <p className="text-sm text-muted-foreground">
          No sections mapped yet. Lay the structure out first — empty sections are fine.
        </p>
        <Links links={[{ label: "Lay out sections", href: arrangementHref(track.id) }, links[1]]} />
      </>
    );
  }

  // Structural issues first: a section marked "issue" is the one that is
  // actually wrong, the rest are merely unfinished.
  const ordered = [...unsettled].sort(
    (a, b) => Number(b.status === "issue") - Number(a.status === "issue"),
  );
  const taskCount = new Map<string, number>();
  for (const task of planner.tasks) {
    if (task.sectionId) taskCount.set(task.sectionId, (taskCount.get(task.sectionId) ?? 0) + 1);
  }

  return (
    <>
      <Figure
        value={`${track.sections.length - unsettled.length} of ${track.sections.length}`}
        label="sections established"
      />
      {ordered.length === 0 ? (
        <p className="flex items-start gap-1.5 text-sm">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>Every section is established. Play it through start to finish.</span>
        </p>
      ) : (
        <div>
          <Heading>Still to do</Heading>
          <ul className="mt-1 flex flex-col divide-y divide-border">
            {ordered.map((section) => {
              const count = taskCount.get(section.id) ?? 0;
              return (
                <li key={section.id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span
                    aria-hidden
                    className={cn("size-2 shrink-0 rounded-full", SECTION_STATUS_DOT_CLASSES[section.status])}
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">{section.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {sectionCaption(section)}
                    {count > 0 ? ` · ${count} ${count === 1 ? "task" : "tasks"}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {missing.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Not in the song yet, from the reference:{" "}
          <span className="text-foreground">{missing.map((m) => m.name).join(", ")}</span>
        </p>
      )}
      <Links links={links} />
    </>
  );
}

// ------------------------------------------------- refinement / mix / idea ----

function TaskStage({
  track,
  tasks,
  allTasks,
  heading,
  empty,
  links,
  pendingObservations = 0,
}: {
  track: TrackWithDetails;
  tasks: PlannerTask[];
  allTasks: PlannerTask[];
  heading: string;
  empty: string;
  links: { label: string; href: string }[];
  /** Listening observations nobody has decided about yet. */
  pendingObservations?: number;
}) {
  const others = allTasks.length - tasks.length;
  return (
    <>
      {pendingObservations > 0 && (
        <Figure
          value={pendingObservations}
          label={`${pendingObservations === 1 ? "observation" : "observations"} from listening to decide`}
        />
      )}
      {tasks.length === 0 && pendingObservations > 0 ? null : tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div>
          <Heading>
            {heading} · {tasks.length}
          </Heading>
          <div className="mt-1">
            <TaskList tasks={tasks} />
          </div>
        </div>
      )}
      {others > 0 && (
        <p className="text-xs text-muted-foreground">
          {others} other open {others === 1 ? "task" : "tasks"} on {track.name}, at other stages.
        </p>
      )}
      <Links links={links} />
    </>
  );
}

// ------------------------------------------------------------------ finish ----

function FinishStage({ track, planner }: { track: TrackWithDetails; planner: PlannerTrack }) {
  const steps = track.finishingSteps.filter((s) => s.completedAt == null);
  const done = planner.tasks.length === 0 && steps.length === 0;
  // What blocks finishing is what is required — plus what nobody has decided
  // about yet, which is listed after it. Optional work never blocks, so once
  // anything has a priority it is left to the finish line's own page.
  const required = planner.tasks.filter((t) => t.priority === "required");
  const undecided = planner.tasks.filter((t) => t.priority == null);
  const sorted = planner.tasks.some((t) => t.priority != null);
  const blockers = sorted ? [...required, ...undecided] : planner.tasks;
  return (
    <>
      <Figure
        value={sorted ? required.length : planner.tasks.length}
        label={
          sorted
            ? `required ${required.length === 1 ? "task" : "tasks"} open${
                undecided.length > 0 ? ` · ${undecided.length} not decided` : ""
              } · ${steps.length} finishing ${steps.length === 1 ? "step" : "steps"} left`
            : `open ${planner.tasks.length === 1 ? "task" : "tasks"} · ${steps.length} finishing ${
                steps.length === 1 ? "step" : "steps"
              } left`
        }
      />
      {done && (
        <p className="flex items-start gap-1.5 text-sm">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>Nothing is left open. Listen once more, export, and mark it finished.</span>
        </p>
      )}
      {blockers.length > 0 && (
        <div>
          <Heading>Blockers</Heading>
          <div className="mt-1">
            <TaskList tasks={blockers} />
          </div>
        </div>
      )}
      {steps.length > 0 && (
        <div>
          <Heading>Final checks</Heading>
          <ul className="mt-1 flex flex-col divide-y divide-border">
            {steps.map((step) => (
              <li key={step.key}>
                <Link
                  href={stepNotesHref(track.id, step.key)}
                  className="flex items-center justify-between gap-2 py-1.5 text-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 wrap-anywhere">{FINISHING_STEP_LABELS[step.key]}</span>
                  <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Links
        links={[
          { label: "Finish line", href: finishHref(track.id) },
          { label: "Open track", href: `/tracks/${track.id}` },
        ]}
      />
    </>
  );
}
