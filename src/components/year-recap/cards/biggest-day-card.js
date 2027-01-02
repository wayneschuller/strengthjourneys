// Strength Unwrapped card for the single day on which the most weight was
// moved, counted in things anyone can picture.

import { useMemo } from "react";
import { Flame } from "lucide-react";

import {
  BIGGEST_DAY_PHRASES,
  pickRecapPhrase,
} from "@/components/year-recap/phrases";
import { Reveal } from "@/components/year-recap/cards/reveal";
import { useCountUp } from "@/components/year-recap/use-count-up";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { parseYmdUtc } from "@/lib/date-utils";
import { unitTypeFor } from "@/lib/weight-units";
import { compareTotal } from "@/lib/year-recap-comparisons";
import { computeBiggestDayForYear } from "@/lib/year-recap-stats";

const MAX_LIFTS = 3;

/**
 * Recap slide of the year's biggest training day.
 * @param {Object} props
 * @param {number|string} props.year - The recap year.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function BiggestDayCard({ year, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const unit = unitTypeFor(isMetric);
  const day = useMemo(
    () => computeBiggestDayForYear(parsedData, year, unit),
    [parsedData, year, unit],
  );
  const displayTonnage = useCountUp(Math.round(day?.tonnage ?? 0), isActive, {
    delay: 0.3,
  });
  if (!day) return null;

  const comparison = compareTotal(day.tonnage, unit, "biggest-day", year);

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      <Reveal isActive={isActive} pop>
        <Flame className="text-chart-1 mb-3 h-12 w-12" />
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={0.1}
        className="text-chart-1 text-lg font-semibold"
      >
        Biggest gym day of {year}
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={0.15}
        className="text-foreground mt-1 text-2xl leading-tight font-bold tracking-tight"
      >
        {formatLongDate(day.date)}
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={0.25}
        pop
        className="text-foreground mt-6 text-5xl leading-none font-extrabold tracking-tight tabular-nums"
      >
        {displayTonnage.toLocaleString()}
        <span className="ml-1.5 text-2xl font-bold">{unit}</span>
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={0.4}
        className="text-muted-foreground mt-2 text-sm"
      >
        lifted in one day, adding up all {day.reps.toLocaleString()} reps
      </Reveal>
      {comparison && (
        <Reveal
          isActive={isActive}
          delay={0.7}
          className="bg-background/60 mt-6 w-full rounded-lg border px-3 py-3"
        >
          <p className="text-muted-foreground text-xs">
            About the same weight as
          </p>
          <p className="text-foreground text-xl leading-tight font-bold">
            {comparison.count} {comparison.name} {comparison.emoji}
          </p>
        </Reveal>
      )}
      <Reveal
        isActive={isActive}
        delay={0.9}
        className="text-muted-foreground mt-5 text-sm"
      >
        {day.lifts.length > MAX_LIFTS ? "Mostly " : ""}
        {new Intl.ListFormat("en-US").format(
          day.lifts.slice(0, MAX_LIFTS).map(({ liftType }) => liftType),
        )}
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={1}
        className="text-muted-foreground mt-3 text-sm italic"
      >
        {pickRecapPhrase(
          BIGGEST_DAY_PHRASES,
          "biggest-day",
          year,
          parsedData?.length ?? 0,
        )}
      </Reveal>
    </div>
  );
}

// "Saturday, July 4". The heading carries the year.
function formatLongDate(ymd) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(parseYmdUtc(ymd));
}
