/**
 * Stands in for the E1RM and tonnage charts while a lift has only one or two
 * sessions. A chart over time has nothing to say yet, but a session has a shape
 * of its own: one bar per set, climbing to the day's work.
 */
import { useMemo } from "react";
import { format } from "date-fns";

import { useUpcomingLiftPlan } from "@/components/log/big-four-next-up";
import { describeWorkSets } from "@/components/log/big-four-next-up-utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useLiftColors } from "@/hooks/use-lift-colors";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import {
  SESSIONS_FOR_CHART,
  getLiftSessions,
} from "@/components/visualizer/lift-sessions";
import { formatDateToYmdLocal, parseYmdLocal } from "@/lib/date-utils";
import { getDashboardStage } from "@/lib/home-dashboard/dashboard-stage";

export function FirstSessionsCard({ liftType }) {
  const { parsedData, rawRows, sheetInfo } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const { getColor } = useLiftColors();
  const unit = isMetric ? "kg" : "lb";

  const sessions = useMemo(
    () => getLiftSessions(parsedData, liftType, isMetric),
    [parsedData, liftType, isMetric],
  );
  const { dashboardStage } = useMemo(
    () => getDashboardStage({ parsedData, rawRows, sheetInfo }),
    [parsedData, rawRows, sheetInfo],
  );
  // The dashboard's own next session, so the two never disagree. Only a new
  // athlete's plan sets a weight; anyone else sees their sets alone.
  const { plan, dayLabel } = useUpcomingLiftPlan({
    today: formatDateToYmdLocal(new Date()),
    dashboardStage,
  });
  const next =
    plan?.mode === "novice"
      ? plan.lifts.find((lift) => lift.liftType === liftType)?.nextTopSet
      : null;

  if (!sessions.length) return null;

  // Bodyweight lifts are logged without a load, so their bars count reps.
  const isLoaded = sessions.some(({ sets }) => sets.some((s) => s.weight > 0));
  const sizeOf = (set) => (isLoaded ? set.weight : set.reps);
  const tallest = Math.max(
    ...sessions.flatMap(({ sets }) => sets.map(sizeOf)),
    isLoaded ? (next?.weight ?? 0) : 0,
  );
  const [first, second] = sessions.map(({ sets }) => getBestSet(sets));
  const best = second ? getBestSet([first, second]) : first;
  const gain = second
    ? Math.round((second.weight - first.weight) * 10) / 10
    : 0;
  const remaining = SESSIONS_FOR_CHART - sessions.length;

  return (
    <Card>
      <CardHeader>
        <h2 className="text-2xl leading-none font-semibold tracking-tight">
          {second
            ? `Your First Two ${liftType} Sessions`
            : `Your First ${liftType} Session`}
        </h2>
        <CardDescription>Each bar is one set.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-col gap-8 sm:flex-row sm:gap-10">
          {sessions.map(({ date, sets }) => (
            <SessionBars
              key={date}
              label={format(parseYmdLocal(date), "MMMM d")}
            >
              {sets.map((set, index) => (
                <Bar
                  key={index}
                  share={sizeOf(set) / tallest}
                  color={getColor(liftType)}
                  top={isLoaded ? `${set.weight}${unit}` : set.reps}
                  bottom={`${set.reps} ${set.reps === 1 ? "rep" : "reps"}`}
                />
              ))}
            </SessionBars>
          ))}
          {next && isLoaded && (
            <SessionBars label={dayLabel} isSingle>
              <Bar
                share={next.weight / tallest}
                color={getColor(liftType)}
                isIdea
                top={`${next.weight}${unit}`}
                bottom={describeWorkSets(next, unit).replace(/ at .*/, "")}
              />
            </SessionBars>
          )}
        </div>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {gain > 0 && `Up ${gain}${unit} from the first session. `}
          Your best set so far is {best.reps} {best.reps === 1 ? "rep" : "reps"}
          {isLoaded && ` at ${best.weight}${unit}`}.{" "}
          {remaining === 1 ? "One more session" : "Two more sessions"} and
          there&rsquo;s enough here for a progress chart.
        </p>
      </CardContent>
    </Card>
  );
}

function SessionBars({ label, isSingle = false, children }) {
  return (
    <section className={isSingle ? "sm:w-28 sm:shrink-0" : "min-w-0"}>
      <ol className="flex h-44 items-end gap-1.5 border-b sm:gap-2">
        {children}
      </ol>
      <h3 className="mt-2 text-sm font-medium">{label}</h3>
    </section>
  );
}

function Bar({ share, color, top, bottom, isIdea = false }) {
  return (
    <li className="flex h-full max-w-24 min-w-0 flex-1 flex-col justify-end text-center sm:w-24 sm:flex-initial">
      <span className="text-xs font-semibold tabular-nums sm:text-sm">
        {top}
      </span>
      <span className="text-muted-foreground mb-1 text-[11px] leading-tight sm:text-xs">
        {bottom}
      </span>
      <span
        aria-hidden="true"
        className={`rounded-t-md ${isIdea ? "border-2 border-b-0 border-dashed" : ""}`}
        style={{
          // Leaves room above the tallest bar for its label.
          height: `${Math.max(share, 0.03) * 72}%`,
          ...(isIdea ? { borderColor: color } : { backgroundColor: color }),
        }}
      />
    </li>
  );
}

function getBestSet(sets) {
  return sets.reduce((best, set) =>
    set.weight > best.weight ||
    (set.weight === best.weight && set.reps > best.reps)
      ? set
      : best,
  );
}
