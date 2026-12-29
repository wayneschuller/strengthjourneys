/**
 * The home dashboard's part of the guided start (see lib/guided-start.js):
 * the first session on its own, what was logged today with the next one under it, and
 * how the weight goes up.
 */
import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { AiIntroNotice } from "@/components/ai-assistant/coach-sharing-button";
import { LiftArtworkImage, getLiftArtwork } from "@/components/lift-artwork";
import {
  getNoviceContextLine,
  getNoviceTarget,
  isFindingWeight,
  useRulesLiftPlan,
} from "@/components/log/big-four-next-up";
import { describeWorkSets } from "@/components/log/big-four-next-up-utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useLiftColors } from "@/hooks/use-lift-colors";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { shiftYmd } from "@/lib/date-utils";
import { describeGuidedPlan, liftInSentence } from "@/lib/guided-start";
import { BIG_FOUR_LIFT_TYPES, getCuratedLift } from "@/lib/lifts/lift-registry";
import { getSuggestedNextSession } from "@/lib/next-session";
import { getDisplayWeight } from "@/lib/processing-utils";
import { cn } from "@/lib/utils";
import { isRememberedBest } from "@/lib/remembered-bests";

/**
 * After a lift is logged today: what was done, then whatever is left of the
 * session, or the next one when nothing is. That one is for reading, not tapping, so it is set as
 * plain text with nothing around it that looks like a button.
 */
export function GuidedSessionDone({
  today,
  dashboardStage,
  stillToDo,
  getHref,
}) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const unit = isMetric ? "kg" : "lb";
  const [upNext] = stillToDo;
  const logged = useMemo(
    () => getTopWork(parsedData, today, isMetric),
    [parsedData, today, isMetric],
  );
  const rhythm = useMemo(
    () =>
      getSuggestedNextSession(
        [...new Set((parsedData ?? []).map(({ date }) => date))],
        today,
      ),
    [parsedData, today],
  );
  // Planned from the day it is for, so today's sets count as last time's. At
  // least a day ahead: a new athlete's lifts want the rest.
  const next = useRulesLiftPlan({
    referenceDate: shiftYmd(today, Math.max(2, rhythm.days)),
    dashboardStage,
  });
  const nextDay =
    rhythm.days > 1 ? `Maybe ${rhythm.label}` : "After a Rest Day";

  return (
    <div className="w-full space-y-8" data-copy-exclude>
      <div className="space-y-4">
        <ul className="flex flex-wrap gap-x-8 gap-y-4">
          {logged.map(({ liftType, work }) => (
            <li key={liftType} className="flex items-center gap-3">
              <LiftArtworkImage
                src={getLiftArtwork(liftType)}
                className="h-14 w-auto shrink-0"
              />
              <div>
                <p className="font-semibold">{liftType}</p>
                <p className="text-muted-foreground text-sm tabular-nums">
                  {describeWorkSets(work, unit)}
                </p>
              </div>
            </li>
          ))}
        </ul>
        {upNext && (
          <div className="flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-center">
            <LiftArtworkImage
              src={getLiftArtwork(upNext.liftType)}
              className="h-24 w-auto shrink-0 self-start"
            />
            <div className="space-y-3">
              <div>
                <h3 className="text-lg font-semibold">
                  {upNext.lastDate ? "Feel like" : "Want to try"} the{" "}
                  {liftInSentence(upNext.liftType)} today as well?
                </h3>
                <p className="text-muted-foreground text-sm tabular-nums">
                  {getNoviceTarget(upNext)}
                </p>
              </div>
              <Button asChild className="rounded-xl">
                <Link href={getHref(upNext.liftType)}>
                  Log {upNext.liftType}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        )}
      </div>
      {!upNext && next?.mode === "novice" && (
        <section className="space-y-4 border-t pt-6">
          <div>
            <h3 className="text-lg font-semibold">
              Your Next Session: {nextDay}
            </h3>
            {next.newLift && (
              <p className="text-muted-foreground text-sm">
                The {liftInSentence(next.newLift)} could join in.
              </p>
            )}
          </div>
          <dl className="space-y-3 text-sm">
            {next.lifts.map((lift) => (
              <div
                key={lift.liftType}
                className="grid gap-x-4 sm:grid-cols-[8rem_minmax(0,1fr)]"
              >
                <dt className="font-medium">{lift.liftType}</dt>
                <dd className="tabular-nums">
                  {getNoviceTarget(lift)}
                  <span className="text-muted-foreground block">
                    {getNoviceContextLine(lift)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}

// The day's heaviest work on each of the big four: "3 sets of 5 at 35kg".
function getTopWork(parsedData, date, isMetric) {
  const byLift = new Map();
  for (const entry of parsedData ?? []) {
    if (entry.date !== date || !(entry.reps > 0) || isRememberedBest(entry))
      continue;
    if (!BIG_FOUR_LIFT_TYPES.includes(entry.liftType)) continue;
    const { value: weight } = getDisplayWeight(entry, isMetric);
    const top = byLift.get(entry.liftType);
    if (!top || weight > top.weight) {
      byLift.set(entry.liftType, { sets: 1, reps: entry.reps, weight });
    } else if (weight === top.weight) {
      if (entry.reps === top.reps) top.sets += 1;
      else if (entry.reps > top.reps)
        Object.assign(top, { sets: 1, reps: entry.reps });
    }
  }
  return [...byLift].map(([liftType, work]) => ({ liftType, work }));
}

/** The program in three lines, for someone who has never followed one. */
export function GuidedStartBasics({ className = "border-t pt-6" }) {
  const { isMetric } = useAthleteBio();
  const [step, deadliftStep] = isMetric ? ["2.5kg", "5kg"] : ["5lb", "10lb"];
  const rules = [
    [
      "Squatting every session works well.",
      "The weights are light enough to recover from in a day or two, and the practice helps them climb.",
    ],
    [
      "A press each time fits too.",
      "Maybe bench press one day and strict press the next, once you have tried both.",
    ],
    [
      "Small steps add up.",
      `If every rep was there, you could try ${step} more next time (${deadliftStep} on the deadlift). If not, the same weight is worth another go.`,
    ],
  ];

  return (
    <section
      className={cn("w-full space-y-3 text-sm leading-relaxed", className)}
      data-copy-exclude
    >
      <h3 className="text-lg font-semibold">How It Works</h3>
      <ul className="space-y-2">
        {rules.map(([rule, why]) => (
          <li key={rule}>
            <span className="font-medium">{rule}</span>{" "}
            <span className="text-muted-foreground">{why}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The whole dashboard until something is logged: the session's lifts, big, with
 * one button that stands out, then how to find a weight. Nothing else competes.
 */
export function FirstSessionCard({ plan, getHref, importNudge }) {
  const { getColor } = useLiftColors();
  const { isMetric } = useAthleteBio();
  const { title, note, footer } = describeGuidedPlan(plan);
  const steps = [
    [
      "The Empty Bar First",
      "Five easy reps are a good way to get used to the movement.",
    ],
    [
      "A Little More Each Set",
      "While the bar still moves fast, you could add some for the next 5.",
    ],
    [
      "Settle Where It Slows Down",
      `That\u2019s a good starting weight. Maybe 3 sets of 5 there, then ${isMetric ? "2.5kg" : "5lb"} more next time.`,
    ],
  ];

  return (
    <Card className="overflow-hidden rounded-2xl" data-copy-exclude>
      <CardHeader className="from-chart-2/10 bg-linear-to-b to-transparent px-4 py-6 md:px-8 md:pt-8">
        <CardTitle className="text-2xl leading-tight md:text-4xl">
          {title}
        </CardTitle>
        <CardDescription className="max-w-4xl text-base text-pretty md:text-lg">
          {plan.words?.note ?? note}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-8 px-4 pb-6 md:px-8 md:pb-8">
        <ol className="grid gap-4 md:grid-cols-2 md:gap-6">
          {plan.lifts.map((lift, index) => (
            <li
              key={lift.liftType}
              className="flex min-w-0 flex-col gap-4 rounded-xl border border-t-4 p-4 md:p-6 xl:flex-row xl:items-center xl:gap-6"
              style={{ borderTopColor: getColor(lift.liftType) }}
            >
              <LiftArtworkImage
                src={getLiftArtwork(lift.liftType)}
                className="mx-auto h-32 w-auto shrink-0 md:h-44 xl:h-36 2xl:h-44"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                <div className="space-y-1">
                  <h3 className="text-xl font-semibold md:text-2xl">
                    {lift.liftType}
                  </h3>
                  <p className="text-base font-medium tabular-nums md:text-lg">
                    {getNoviceTarget(lift)}
                  </p>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {plan.words?.lines[lift.liftType] ??
                      (isFindingWeight(lift)
                        ? getCuratedLift(lift.liftType)?.homepageDescription
                        : getNoviceContextLine(lift))}
                  </p>
                </div>
                <Button
                  asChild
                  size="lg"
                  variant={index === 0 ? "default" : "outline"}
                  className="h-auto min-h-11 w-full rounded-xl px-4 text-base whitespace-normal"
                >
                  <Link href={getHref(lift.liftType)}>
                    {index === 0 ? "Start with" : "Log"} {lift.liftType}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ol>
        {plan.lifts.some(isFindingWeight) ? (
          <section className="space-y-4">
            <h3 className="text-lg font-semibold">Finding Your Weight</h3>
            <ol className="grid gap-4 md:grid-cols-3 md:gap-6">
              {steps.map(([heading, body], index) => (
                <li key={heading} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 space-y-0.5 pt-1">
                    <h4 className="font-medium">{heading}</h4>
                    <p className="text-muted-foreground text-sm leading-relaxed">
                      {body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <GuidedStartBasics />
        )}
        <div className="flex flex-col gap-4 border-t pt-5 md:flex-row md:items-center md:justify-between">
          <p className="text-muted-foreground text-sm">{footer}</p>
          <div className="md:max-w-sm">{importNudge}</div>
        </div>
        <AiIntroNotice />
      </CardContent>
    </Card>
  );
}
