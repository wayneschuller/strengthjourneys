/** @format */
// Strength-level bar: shows where a lifter's E1RM sits on the
// physically-active → elite spectrum for a given lift, with tier dividers,
// a tooltip showing the next tier, and a link to the per-lift strength page.
//
// Reusable wherever a lift's current E1RM is visible (log page, analyzer,
// progress-guide, future AI coaching). StrengthLevelTooltipBody is the same
// tooltip on its own, for the log's strength level badge.

import Link from "next/link";
import {
  useAthleteBio,
  getStrengthRatingForE1RM,
  STRENGTH_LEVEL_EMOJI,
  getStandardForLiftDate,
  getStrengthLevelForWorkouts,
} from "@/hooks/use-athlete-biodata";
import { NEXT_TIER } from "@/lib/celebration";
import { estimateE1RM, estimateWeightForReps } from "@/lib/estimate-e1rm";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "@/components/ui/tooltip";

const LIFT_STRENGTH_SLUGS = {
  "Back Squat": "squat",
  "Bench Press": "bench-press",
  Deadlift: "deadlift",
  "Strict Press": "strict-press",
};

// The standard as of the session date when the bio allows it, so an old
// session is rated against the age the lifter was then.
export function getStrengthStandard({
  liftType,
  standards,
  age,
  sessionDate,
  bodyWeight,
  sex,
  isMetric,
  bodyweightSeries = null,
}) {
  return sessionDate && age && bodyWeight != null && sex != null
    ? getStandardForLiftDate(
        age,
        sessionDate,
        bodyWeight,
        sex,
        liftType,
        isMetric ?? false,
        bodyweightSeries,
      )
    : standards?.[liftType];
}

// Log rows and shared cards must use the same historical standard and label.
export function getSessionStrengthBadge({ workouts, formula, ...options }) {
  const standard = getStrengthStandard(options);
  if (!standard) return null;
  const { liftType, isMetric } = options;
  const result = getStrengthLevelForWorkouts(
    workouts,
    liftType,
    { [liftType]: standard },
    formula || "Brzycki",
    isMetric ?? false,
  );
  if (!result) return null;
  const { rating, bestE1RM } = result;
  return {
    ...result,
    standard,
    ratingEmoji: STRENGTH_LEVEL_EMOJI[rating] ?? "",
    ratingLabel:
      rating === "Elite" && bestE1RM > standard.elite ? "Beyond Elite" : rating,
  };
}

// The lightest weight on the plate grid whose e1RM at `reps` reaches the
// target. Starts from the formula's inverse and steps up past its rounding.
function getWeightToReach(targetE1rm, reps, formula, isMetric) {
  const step = isMetric ? 2.5 : 5;
  let weight =
    Math.floor(estimateWeightForReps(targetE1rm, reps, formula) / step) * step;
  for (let i = 0; i < 20; i += 1) {
    if (estimateE1RM(reps, weight, formula) >= targetE1rm) return weight;
    weight += step;
  }
  return null;
}

/**
 * Where an e1RM sits and what the next level asks for. With `reps` it also
 * names the set at that rep count that would get there.
 */
export function StrengthLevelTooltipBody({
  liftType,
  e1rmValue,
  standard,
  isMetric,
  reps = null,
  e1rmFormula = "Brzycki",
}) {
  if (!standard?.elite || !e1rmValue) return null;
  const rating = getStrengthRatingForE1RM(e1rmValue, standard);
  if (!rating) return null;

  const unit = isMetric ? "kg" : "lb";
  const emoji = STRENGTH_LEVEL_EMOJI[rating] ?? "";
  const nextTierInfo = NEXT_TIER[rating];
  const nextTierValue = nextTierInfo ? standard[nextTierInfo.key] : null;
  const diff = nextTierValue ? Math.ceil(nextTierValue - e1rmValue) : null;
  const nextEmoji = nextTierInfo
    ? (STRENGTH_LEVEL_EMOJI[nextTierInfo.name] ?? "")
    : "";
  const setToReach =
    nextTierValue && diff > 0 && reps >= 1 && reps <= 10
      ? getWeightToReach(nextTierValue, reps, e1rmFormula, isMetric)
      : null;

  return (
    <>
      <p className="font-semibold">{liftType}</p>
      <p>
        {emoji} {rating} · E1RM {Math.round(e1rmValue)}
        {unit}
      </p>
      {nextTierInfo && diff > 0 ? (
        <>
          <p className="text-muted-foreground">
            {nextEmoji} {nextTierInfo.name} at {Math.round(nextTierValue)}
            {unit}, {diff}
            {unit} to go
          </p>
          {setToReach && (
            <p className="text-muted-foreground">
              {reps === 1 ? "A single at " : `A set of ${reps}@`}
              {setToReach}
              {unit} would get you there
            </p>
          )}
        </>
      ) : nextTierInfo ? (
        <p className="text-muted-foreground">
          {nextEmoji} {nextTierInfo.name}, you&apos;re there!
        </p>
      ) : (
        <p className="text-muted-foreground">Top of the chart!</p>
      )}
    </>
  );
}

export function StrengthBar({
  liftType,
  e1rmValue,
  standards,
  age,
  sessionDate,
  bodyWeight,
  sex,
  isMetric,
}) {
  const { bodyweightSeries } = useAthleteBio();
  const standard = getStrengthStandard({
    liftType,
    standards,
    age,
    sessionDate,
    bodyWeight,
    sex,
    isMetric,
    bodyweightSeries,
  });

  if (!standard?.elite || !e1rmValue) return null;

  const rating = getStrengthRatingForE1RM(e1rmValue, standard);
  if (!rating) return null;

  const emoji = STRENGTH_LEVEL_EMOJI[rating] ?? "";
  const { physicallyActive, elite } = standard;
  const range = elite - physicallyActive;
  const pct =
    range > 0
      ? Math.min(
          98,
          Math.max(2, ((e1rmValue - physicallyActive) / range) * 100),
        )
      : 50;

  // Tier divider positions
  const tiers = [standard.beginner, standard.intermediate, standard.advanced]
    .map((val) => ((val - physicallyActive) / range) * 100)
    .filter((p) => p > 0 && p < 100);

  const strengthHref = LIFT_STRENGTH_SLUGS[liftType]
    ? `/strength-levels/${LIFT_STRENGTH_SLUGS[liftType]}`
    : "/strength-levels";

  return (
    <TooltipProvider>
      <div className="flex items-center gap-2">
        <Link
          href={strengthHref}
          className="text-muted-foreground hover:text-foreground shrink-0 text-[10px] font-medium transition-colors"
        >
          {emoji} {rating}
        </Link>
        <div className="relative flex-1">
          <div
            className="h-2 w-full rounded-full"
            style={{
              background:
                "linear-gradient(to right, #EAB308, #86EFAC, #166534)",
            }}
          />
          {tiers.map((p, i) => (
            <div
              key={i}
              className="absolute top-0 h-2 w-px"
              style={{
                left: `${p}%`,
                backgroundColor: "var(--background)",
                opacity: 0.7,
              }}
            />
          ))}
          <Tooltip>
            <TooltipTrigger asChild>
              <div
                className="bg-foreground ring-background absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm ring-1 transition-[left] duration-300"
                style={{ left: `${pct}%` }}
              />
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">
              <StrengthLevelTooltipBody
                liftType={liftType}
                e1rmValue={e1rmValue}
                standard={standard}
                isMetric={isMetric}
              />
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </TooltipProvider>
  );
}
