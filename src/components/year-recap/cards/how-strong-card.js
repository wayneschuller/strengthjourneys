// Strength Unwrapped card for people who do not lift: the year's heaviest bar,
// what was done with it, and something everyday that weighs the same. It uses
// the weight really on the bar. Only the percentile rests on an estimate, and
// it says so.

import { useMemo } from "react";
import { useSession } from "next-auth/react";
import { useLocalStorage } from "usehooks-ts";

import { LiftArtwork } from "@/components/lift-artwork";
import { Reveal } from "@/components/year-recap/cards/reveal";
import { getRecapFirstName } from "@/components/year-recap/cards/title-card";
import { useCountUp } from "@/components/year-recap/use-count-up";
import { useRecapRatings } from "@/components/year-recap/use-recap-ratings";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { estimateE1RM } from "@/lib/estimate-e1rm";
import { getCuratedLift } from "@/lib/lifts/lift-registry";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { convertWeight, unitTypeFor } from "@/lib/weight-units";
import { compareOneLift } from "@/lib/year-recap-comparisons";
import { findHeaviestLiftForYear, getBarWeight } from "@/lib/year-recap-stats";

// Estimates drift upwards on longer sets; past this the bar speaks for itself.
const MAX_REPS_FOR_ESTIMATE = 10;

/**
 * Recap slide of the year's heaviest lift, explained for a non-lifter.
 * @param {Object} props
 * @param {number|string} props.year - The recap year.
 * @param {boolean} props.isDemo - Whether the card is being shown in demo mode.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function HowStrongCard({ year, isDemo, isActive = true }) {
  const { data: session } = useSession();
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const { measureLift } = useRecapRatings();
  const [e1rmFormula] = useLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, "Brzycki", {
    initializeWithValue: false,
  });
  const entry = useMemo(
    () => findHeaviestLiftForYear(parsedData, year),
    [parsedData, year],
  );
  const { value, unit } = entry
    ? getBarWeight(entry, isMetric)
    : { value: 0, unit: "lb" };
  const displayWeight = useCountUp(Math.round(value), isActive, { delay: 0.3 });
  if (!entry) return null;

  const { liftType, reps, weight, unitType } = entry;
  const strength =
    reps > MAX_REPS_FOR_ESTIMATE
      ? weight
      : estimateE1RM(reps, weight, e1rmFormula);
  const { percentile, bodyweightMultiple } = measureLift(
    entry,
    convertWeight(strength, unitType, unitTypeFor(isMetric)),
  );
  const comparison = compareOneLift(weight, unitType);
  const firstName = isDemo ? null : getRecapFirstName(session);
  const plainAction = getCuratedLift(liftType)?.plainAction;

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      <Reveal
        isActive={isActive}
        className="text-chart-1 text-lg font-semibold"
      >
        {firstName ? `${firstName}'s heaviest lift` : "Heaviest lift"} of {year}
      </Reveal>
      <Reveal isActive={isActive} delay={0.1} className="mt-3">
        <LiftArtwork liftType={liftType} size="md" animate={false} />
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={0.2}
        pop
        className="text-foreground mt-3 text-7xl leading-none font-extrabold tracking-tight tabular-nums"
      >
        {/* The roll counts in whole numbers, then lands on the real weight. */}
        {(displayWeight === Math.round(value)
          ? value
          : displayWeight
        ).toLocaleString()}
        <span className="ml-1.5 text-3xl font-bold">{unit}</span>
      </Reveal>
      <Reveal isActive={isActive} delay={0.5} className="mt-3">
        <p className="text-foreground text-lg leading-tight font-semibold">
          {liftType}
        </p>
        {plainAction && (
          <p className="text-muted-foreground mt-0.5 text-sm">
            {plainAction[0].toUpperCase() + plainAction.slice(1)}
            {reps > 1 ? `, ${reps} times in a row` : ""}
          </p>
        )}
      </Reveal>
      {comparison && (
        <Reveal
          isActive={isActive}
          delay={0.8}
          className="bg-background/60 mt-6 w-full rounded-lg border px-3 py-3"
        >
          <p className="text-muted-foreground text-xs">About as heavy as</p>
          <p className="text-foreground text-xl leading-tight font-bold">
            {comparison.name} {comparison.emoji}
          </p>
        </Reveal>
      )}
      {percentile && (
        <Reveal isActive={isActive} delay={1} className="mt-5">
          <p className="text-chart-2 text-lg leading-tight font-bold">
            Stronger than about {percentile}% of people
          </p>
          <p className="text-muted-foreground mt-0.5 text-xs">
            Estimate, against the same age, sex and size
          </p>
        </Reveal>
      )}
      {!percentile && bodyweightMultiple >= 1 && (
        <Reveal
          isActive={isActive}
          delay={1}
          className="text-chart-2 mt-5 text-lg font-bold"
        >
          {/* Rounded down, so it never claims more than was on the bar. */}
          {(Math.floor(bodyweightMultiple * 10) / 10).toFixed(1)} times
          bodyweight
        </Reveal>
      )}
    </div>
  );
}
