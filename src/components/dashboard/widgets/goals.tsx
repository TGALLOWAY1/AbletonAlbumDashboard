import { Target } from "lucide-react";
import { GoalsList } from "@/components/dashboard/widgets/goals-list";
import { WidgetBody, WidgetEmpty, WidgetHeader } from "@/components/dashboard/widget-parts";
import { trimSeriesToDays } from "@/lib/analytics";
import { fetchAnalyticsDataCached, fetchOutcomeEventsCached } from "@/lib/data/dashboard";
import { WIDGETS, type WidgetProps } from "@/lib/dashboard/widgets";

/** The longest window a goal can have is a calendar month. */
const LONGEST_PERIOD_DAYS = 31;

/**
 * Weekly Outcomes — targets for the week or the month, counted from what
 * actually happened. The defaults measure outcomes (a session goal reached, a
 * section established, a task finished) rather than attendance; sessions,
 * minutes and days worked are still there to pick.
 *
 * A goal is three settings on this widget and nothing else. There is no goals
 * table and nothing is incremented: progress is measured off the session and
 * task-completion series every time the card is drawn (`src/lib/goals.ts`),
 * so it cannot drift from the log and un-does itself when a session is
 * deleted. Which is also why the widget makes no query of its own — it reads
 * the series the heatmap and the weekly chart already asked for.
 */
export async function GoalsWidget({ config }: WidgetProps<"goals">) {
  const title = WIDGETS["goals"].name;

  if (config.goals.length === 0) {
    return (
      <>
        <WidgetHeader title={title} />
        <WidgetBody>
          <WidgetEmpty
            icon={Target}
            // Two rows tall there is room for the words or the icon, not both.
            className="min-h-0 dash-stack:min-h-24 [&>span]:hidden widget-h3:[&>span]:flex dash-stack:[&>span]:flex"
            title="No targets set"
            hint="Add one in this widget's settings: Customize, then its “…” menu."
          />
        </WidgetBody>
      </>
    );
  }

  // The outcome series is only read when a target asks for it, so a widget of
  // plain activity goals costs what it always did.
  const wantsOutcomes = config.goals.some((g) =>
    ["songs_finished", "goals_reached", "sections", "bounces", "listens"].includes(g.metric),
  );
  const [{ sessions, taskCompletions }, outcomes] = await Promise.all([
    fetchAnalyticsDataCached(),
    wantsOutcomes ? fetchOutcomeEventsCached() : Promise.resolve([]),
  ]);
  const now = new Date();

  return (
    <GoalsList
      title={title}
      goals={config.goals}
      outcomes={outcomes}
      sessions={trimSeriesToDays(sessions, (s) => s.startedAt, LONGEST_PERIOD_DAYS, now)}
      taskCompletions={trimSeriesToDays(
        taskCompletions,
        (t) => t.completedAt,
        LONGEST_PERIOD_DAYS,
        now,
      )}
    />
  );
}
