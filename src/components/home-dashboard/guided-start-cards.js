/**
 * The home dashboard's part of the guided start (see lib/guided-start.js):
 * the first session on its own, what was logged today with the next one under it, and
 * how the weight goes up.
 */
import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { AiIntroNotice } from "@/components/ai-assistant/coach-sharing-button";
import {
  LiftArtwork,
  LiftArtworkImage,
  getLiftArtwork,
} from "@/components/lift-artwork";
import {
  NoviceLifts,
  getNoviceContextLine,
  getNoviceTarget,
  isFindingWeight,
  useRulesLiftPlan,
} from "@/components/log/big-four-next-up";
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
import {
  describeGuidedPlan,
  getBigFourRanks,
  liftInSentence,
} from "@/lib/guided-start";
import { getCuratedLift } from "@/lib/lifts/lift-registry";
import { getSuggestedNextSession } from "@/lib/next-session";

/** After today's session: what was logged, then the next one. */
export function GuidedSessionDone({ today, dashboardStage }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const unit = isMetric ? "kg" : "lb";
  const logged = useMemo(
    () =>
      getBigFourRanks({
        parsedData: (parsedData ?? []).filter(({ date }) => date === today),
        isMetric,
      }).filter(({ best }) => best),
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
  const nextDay = rhythm.days > 1 ? rhythm.label : "After a Rest Day";

  return (
    <div className="w-full space-y-6" data-copy-exclude>
      {logged.length > 0 && (
        <ul className="flex flex-wrap gap-x-6 gap-y-3">
          {logged.map(({ liftType, best }) => (
            <li key={liftType} className="flex items-center gap-2">
              <LiftArtwork
                liftType={liftType}
                size="sm"
                animate={false}
                className="shrink-0"
              />
              <span className="text-sm">
                <span className="block font-medium">{liftType}</span>
                <span className="text-muted-foreground block text-xs tabular-nums">
                  {best.weight}
                  {unit} for {best.reps} {best.reps === 1 ? "rep" : "reps"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {next?.mode === "novice" && (
        <div className="space-y-3">
          <div>
            <h3 className="text-lg font-semibold">
              Your Next Session: {nextDay}
            </h3>
            {next.newLift && (
              <p className="text-muted-foreground text-sm">
                The {liftInSentence(next.newLift)} joins in.
              </p>
            )}
          </div>
          <NoviceLifts plan={next} isPreview />
        </div>
      )}
    </div>
  );
}

/** The one rule a new athlete needs. */
export function GuidedStartBasics() {
  const { isMetric } = useAthleteBio();
  const [step, deadliftStep] = isMetric ? ["2.5kg", "5kg"] : ["5lb", "10lb"];

  return (
    <div
      className="bg-muted/40 w-full space-y-1 rounded-xl p-4 text-sm leading-relaxed"
      data-copy-exclude
    >
      <h3 className="font-semibold">How the Weight Goes Up</h3>
      <p className="text-muted-foreground">
        Warm up from the empty bar, then do your sets of 5. Get every rep and
        you add {step} next time ({deadliftStep} on the deadlift). Miss a few
        and you try the same weight again.
      </p>
    </div>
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
    ["Start With the Empty Bar", "Do 5 reps and get used to the movement."],
    [
      "Add a Little Each Set",
      "Another 5 reps each time, while the bar still moves fast.",
    ],
    [
      "Stop When It Slows Down",
      `That\u2019s your weight. Do 3 sets of 5 there, and next time add ${isMetric ? "2.5kg" : "5lb"}.`,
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
                    {index === 0 ? "Start with" : "Then"} {lift.liftType}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ol>
        {plan.lifts.some(isFindingWeight) ? (
          <section className="space-y-4">
            <h3 className="text-lg font-semibold">How to Find Your Weight</h3>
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
