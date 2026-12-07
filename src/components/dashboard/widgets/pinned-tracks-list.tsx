"use client";

import {
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import Link from "next/link";
import { ArrowDownUp, Check, ChevronDown, GripVertical, Pin, PinOff, Play } from "lucide-react";
import { CoverArt } from "@/components/cover-art";
import { SelectTrackLink } from "@/components/dashboard/select-track-link";
import { WidgetBody, WidgetEmpty, WidgetHeader } from "@/components/dashboard/widget-parts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PinTrackDialog } from "@/components/home/pin-track-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/toast";
import { reorderPinnedTracks, setTrackPinned } from "@/app/actions/tracks";
import type { TrackOption } from "@/lib/data/tracks";
import { formatHoursRemaining } from "@/lib/estimates";
import { MILESTONE_LABELS, type MilestoneKey } from "@/lib/milestones";
import {
  PIPELINE_SORTS,
  PIPELINE_SORT_LABELS,
  sortPipeline,
  type PipelineSort,
} from "@/lib/pipeline";
import { applyOrder, moveItemTo } from "@/lib/task-order";
import { MAX_PINNED_TRACKS } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The one track's worth of data a row draws. Deliberately a flat,
 * serializable summary rather than a `TrackWithDetails`, so the client bundle
 * never needs the track's stages, tasks, Suno experiment or album.
 */
export type PinnedTrackSummary = {
  id: string;
  name: string;
  coverImageUrl: string | null;
  /** The kind of work the song has left. */
  milestone: MilestoneKey;
  /** The user's estimate, or null when unestimated — never zero by default. */
  hoursRemaining: number | null;
  /** ISO timestamp, for the "recently worked" order. */
  lastWorkedAt: string | null;
  openTaskCount: number;
  nextTask: string | null;
  /** "Nov 13", or null for a track that has never been worked on. */
  lastWorkedLabel: string | null;
  stale: boolean;
};

/**
 * The Finish Five pipeline: up to five pinned songs and what each has left.
 *
 * Rows are compact list rows with dividers, not a card each — the widget is
 * already a card. Every row says the song's milestone and its hours
 * remaining; from 20rem the next action joins the milestone, and from 28rem
 * an unpin button does too. Nothing here is a percentage.
 *
 * Pressing a song's name or artwork *selects* it: the dashboard's contextual
 * widgets (Current Track, the task list, the stage workspace) turn to that
 * song. Opening the track's own page is in the row's detail.
 *
 * The header's sort menu re-reads the list by remaining effort, recent work
 * or stage. Those are views — only the priority order can be dragged, and
 * only dragging writes `pin_order`.
 *
 * The chevron opens a short inline detail — the next task in full, the open
 * count, when it was last worked, and Open / Unpin — rather than the full
 * `TrackCard` the old home page expanded to. That card picks its layout from
 * the *viewport* (`md:`), so on a desktop it would draw its four-column
 * layout inside a column a quarter that wide; and everything it adds beyond
 * these lines is one tap away on the track itself.
 *
 * The rows carry the same drag handle as a task list (Pointer Events, arrow
 * keys on the focused handle), and moving one writes an explicit `pin_order`
 * (`reorderPinnedTracks`); the order is the priority, so the top row is the
 * song you have decided matters most — and the one the Current Track widget
 * follows.
 *
 * The header renders for an empty shortlist too. That is deliberate: the
 * dialog lives in the header, so it has to stay mounted when the last pin
 * goes or the first one lands, or it would vanish mid-use.
 */
export function PinnedTracksList({
  title,
  items,
  options,
  controls,
  defaultSort = "priority",
  selectedId = null,
}: {
  title: string;
  items: PinnedTrackSummary[];
  /** The order the list opens in — the widget's setting. */
  defaultSort?: PipelineSort;
  /** The pinned track the dashboard is pointed at. */
  selectedId?: string | null;
  /** Every non-archived track — the dialog's candidates. */
  options: TrackOption[];
  /**
   * Per-track controls for a row's opened detail, by track id — the Suno
   * status toggle, the `.als` path copy and the track actions menu, which the
   * old home page offered on its expanded card. Rendered on the server and
   * passed down as nodes, so this list never has to import them (or the
   * `TrackWithDetails` they read). Kept out of `items` so the optimistic
   * reorder state stays plain data.
   */
  controls?: Record<string, ReactNode>;
}) {
  const [optimistic, applyOptimistic] = useOptimistic<
    PinnedTrackSummary[],
    { kind: "reorder"; ids: string[] } | { kind: "unpin"; id: string }
  >(items, (state, action) =>
    action.kind === "reorder"
      ? applyOrder(state, action.ids)
      : state.filter((item) => item.id !== action.id),
  );
  const [, startTransition] = useTransition();
  const { toast } = useToast();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sort, setSort] = useState<PipelineSort>(defaultSort);
  // `optimistic` is always priority order; `rows` is the view of it.
  const rows = sortPipeline(optimistic, sort);
  const draggable = sort === "priority";

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Same drag model as `TrackTodoList`: the list does not reshuffle under the
  // pointer (that makes hit-testing oscillate) — the dragged row dims and the
  // target draws the edge it will land against.
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  const commitOrder = (ordered: PinnedTrackSummary[]) => {
    const ids = ordered.map((item) => item.id);
    startTransition(async () => {
      applyOptimistic({ kind: "reorder", ids });
      const { error } = await reorderPinnedTracks({ orderedIds: ids });
      if (error) toast(error);
    });
  };

  const rowIdAtPoint = (clientY: number): string | null => {
    for (const [id, el] of rowRefs.current) {
      const rect = el.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) return id;
    }
    return null;
  };

  const endDrag = () => {
    if (dragId && overId && dragId !== overId) {
      commitOrder(moveItemTo(optimistic, dragId, overId));
    }
    setDragId(null);
    setOverId(null);
  };

  const nudge = (id: string, delta: -1 | 1) => {
    const from = optimistic.findIndex((item) => item.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= optimistic.length) return;
    commitOrder(moveItemTo(optimistic, id, optimistic[to].id));
  };

  const unpin = (item: PinnedTrackSummary) => {
    startTransition(async () => {
      applyOptimistic({ kind: "unpin", id: item.id });
      const { error } = await setTrackPinned(item.id, false);
      if (error) toast(error);
    });
  };

  const dragIndex = dragId ? optimistic.findIndex((i) => i.id === dragId) : -1;
  const overIndex = overId ? optimistic.findIndex((i) => i.id === overId) : -1;

  return (
    <>
      <WidgetHeader
        title={title}
        meta={`${optimistic.length} of ${MAX_PINNED_TRACKS}`}
        action={
          <>
            {optimistic.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`Sort the pipeline. Sorted by: ${PIPELINE_SORT_LABELS[sort]}`}
                  title={`Sorted by: ${PIPELINE_SORT_LABELS[sort]}`}
                  className="flex h-8 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring dash-stack:h-9"
                >
                  <ArrowDownUp className="h-4 w-4" aria-hidden />
                  <span className="hidden @md/widget:inline">
                    {PIPELINE_SORT_LABELS[sort]}
                  </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {PIPELINE_SORTS.map((value) => (
                    <DropdownMenuItem key={value} onSelect={() => setSort(value)}>
                      <span className="flex-1">{PIPELINE_SORT_LABELS[value]}</span>
                      {value === sort && (
                        <Check className="h-4 w-4 text-primary" aria-hidden />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <PinTrackDialog
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              options={options}
              pinnedIds={optimistic.map((item) => item.id)}
            />
          </>
        }
      />
      {/* A narrower left gutter than other widgets: the grip is the gutter. */}
      <WidgetBody className="pb-2 pl-2 pr-3">
        {optimistic.length === 0 ? (
          <WidgetEmpty
            icon={Pin}
            title="Nothing pinned yet"
            hint={`Pin up to ${MAX_PINNED_TRACKS} tracks you are working on right now, then drag them into priority order.`}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {options.length > 0 && (
                  <Button
                    size="sm"
                    className="dash-stack:h-9"
                    onClick={() => setPickerOpen(true)}
                  >
                    <Pin className="h-3.5 w-3.5" aria-hidden />
                    Pin a track
                  </Button>
                )}
                <Button
                  asChild
                  size="sm"
                  variant={options.length > 0 ? "outline" : "default"}
                  className="dash-stack:h-9"
                >
                  <Link href="/tracks/new">Add a track</Link>
                </Button>
              </div>
            }
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border/60">
            {rows.map((item, index) => (
              <PinnedRow
                key={item.id}
                item={item}
                controls={controls?.[item.id]}
                position={index + 1}
                total={rows.length}
                draggable={draggable}
                selected={item.id === selectedId}
                isFirst={optimistic[0]?.id === item.id}
                expanded={expanded.has(item.id)}
                dragging={dragId === item.id}
                dropEdge={
                  dragId && overId === item.id && dragId !== item.id
                    ? dragIndex < overIndex
                      ? "bottom"
                      : "top"
                    : null
                }
                registerRef={(el) => {
                  if (el) rowRefs.current.set(item.id, el);
                  else rowRefs.current.delete(item.id);
                }}
                onDragStart={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDragId(item.id);
                  setOverId(item.id);
                }}
                onDragMove={(e) => {
                  if (!dragId) return;
                  const id = rowIdAtPoint(e.clientY);
                  if (id) setOverId(id);
                }}
                onDragEnd={endDrag}
                onNudge={(delta) => nudge(item.id, delta)}
                onToggleExpanded={() => toggleExpanded(item.id)}
                onUnpin={() => unpin(item)}
              />
            ))}
          </ul>
        )}
      </WidgetBody>
    </>
  );
}

function PinnedRow({
  item,
  controls,
  position,
  total,
  draggable,
  selected,
  isFirst,
  expanded,
  dragging,
  dropEdge,
  registerRef,
  onDragStart,
  onDragMove,
  onDragEnd,
  onNudge,
  onToggleExpanded,
  onUnpin,
}: {
  item: PinnedTrackSummary;
  controls?: ReactNode;
  position: number;
  total: number;
  /** False while the list is sorted by something other than priority. */
  draggable: boolean;
  /** Whether the dashboard is pointed at this song. */
  selected: boolean;
  /** Top of the priority order — the default selection, which has no param. */
  isFirst: boolean;
  expanded: boolean;
  dragging: boolean;
  dropEdge: "top" | "bottom" | null;
  registerRef: (el: HTMLLIElement | null) => void;
  onDragStart: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onDragMove: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
  onNudge: (delta: -1 | 1) => void;
  onToggleExpanded: () => void;
  onUnpin: () => void;
}) {
  const detailId = useId();
  const milestone = MILESTONE_LABELS[item.milestone];
  const hours = formatHoursRemaining(item.hoursRemaining);
  const openLabel = `${item.openTaskCount} open ${item.openTaskCount === 1 ? "task" : "tasks"}`;

  return (
    <li
      ref={registerRef}
      className={cn(
        "rounded-md",
        selected && "bg-primary/10",
        dragging && "opacity-40",
        dropEdge === "top" && "border-t-2 border-t-primary",
        dropEdge === "bottom" && "border-b-2 border-b-primary",
      )}
    >
      <div className="flex items-center gap-1.5 py-1.5 @md/widget:gap-2.5">
        {draggable ? (
        <button
          type="button"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") {
              e.preventDefault();
              onNudge(-1);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              onNudge(1);
            }
          }}
          aria-label={`Reorder ${item.name}, priority ${position} of ${total}. Use the up and down arrow keys to move it.`}
          title="Drag to set priority"
          // `touch-action: none` is what stops the drag from scrolling the
          // page on a phone — without it the browser claims the gesture.
          className="flex h-9 w-5 shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-muted-foreground/50 outline-none hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing dash-stack:h-10 dash-stack:w-6"
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>
        ) : (
          // Keeps the artwork in the same column when the grip is away.
          <span aria-hidden className="w-5 shrink-0 dash-stack:w-6" />
        )}

        <SelectTrackLink
          trackId={item.id}
          isFirst={isFirst}
          aria-label={`Select ${item.name}`}
          className="relative h-9 w-9 shrink-0 overflow-hidden rounded-md bg-gradient-to-br from-primary/20 via-surface-2 to-accent/15 outline-none focus-visible:ring-2 focus-visible:ring-ring @md/widget:h-10 @md/widget:w-10"
        >
          {item.coverImageUrl ? (
            <CoverArt src={item.coverImageUrl} sizes="40px" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[11px] font-bold text-foreground/30">
              {item.name.slice(0, 2).toUpperCase()}
            </span>
          )}
        </SelectTrackLink>

        <div className="min-w-0 flex-1">
          <SelectTrackLink
            trackId={item.id}
            isFirst={isFirst}
            aria-current={selected ? "true" : undefined}
            // The name truncates in a narrow card; this is the whole of it.
            title={item.name}
            className="block truncate rounded-sm text-sm font-medium leading-snug outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {item.name}
          </SelectTrackLink>
          <p className="truncate text-xs text-muted-foreground">
            <span>{milestone}</span>
            <span className="hidden @xs/widget:inline">
              <span aria-hidden> · </span>
              {item.nextTask ? (
                <>
                  <span className="font-medium text-foreground/80">Next:</span>{" "}
                  {item.nextTask}
                </>
              ) : (
                "No open tasks"
              )}
            </span>
          </p>
        </div>

        <span
          className={cn(
            "shrink-0 text-right text-xs tabular-nums",
            item.hoursRemaining == null
              ? "text-muted-foreground"
              : "font-semibold text-foreground",
          )}
        >
          {hours}
          {item.hoursRemaining != null && (
            <span className="hidden font-normal text-muted-foreground @md/widget:inline">
              {" "}
              left
            </span>
          )}
        </span>

        <Link
          href={`/focus/${item.id}`}
          aria-label={`Start a focus session on ${item.name}`}
          title="Start a focus session"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary text-xs font-medium text-primary-foreground shadow-sm outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 @md/widget:w-auto @md/widget:px-3 dash-stack:h-9 dash-stack:min-w-9"
        >
          <Play className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden @md/widget:inline">Focus</span>
        </Link>

        {/* Only where there is width for it; the detail under the chevron
            carries Unpin at every size, and so does the "+" dialog. */}
        <Button
          variant="ghost"
          size="icon"
          className="hidden h-8 w-8 shrink-0 @md/widget:inline-flex"
          onClick={onUnpin}
          aria-label={`Unpin ${item.name}`}
          title="Unpin — takes it off the shortlist, keeps the track"
        >
          <PinOff className="h-4 w-4" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-7 shrink-0 dash-stack:h-9 dash-stack:w-9"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          aria-controls={expanded ? detailId : undefined}
          aria-label={
            expanded ? `Hide details for ${item.name}` : `Show details for ${item.name}`
          }
        >
          <ChevronDown
            className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")}
          />
        </Button>
      </div>

      {expanded && (
        <div
          id={detailId}
          className="flex flex-col gap-2 pb-3 pl-[26px] pr-1 text-xs dash-stack:pl-[30px]"
        >
          <p className="wrap-anywhere">
            <span className="font-medium text-foreground/80">Next:</span>{" "}
            {item.nextTask ?? (
              <span className="text-muted-foreground">
                No open tasks — add one to give it a next step.
              </span>
            )}
          </p>
          <p className="tabular-nums text-muted-foreground">
            {milestone}
            <span aria-hidden> · </span>
            {item.hoursRemaining == null ? "Unestimated" : `${hours} remaining`}
            <span aria-hidden> · </span>
            {openLabel}
            <span aria-hidden> · </span>
            {item.lastWorkedLabel ? (
              <>
                Last worked {item.lastWorkedLabel}
                {item.stale && (
                  <span className="font-medium text-warning"> · going stale</span>
                )}
              </>
            ) : (
              "Never worked"
            )}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild size="sm" variant="outline" className="dash-stack:h-9">
              <Link href={`/tracks/${item.id}`}>Open track</Link>
            </Button>
            {controls}
            <Button
              size="sm"
              variant="ghost"
              className="dash-stack:h-9"
              onClick={onUnpin}
            >
              <PinOff className="h-3.5 w-3.5" aria-hidden />
              Unpin
              <span className="sr-only"> {item.name}</span>
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
