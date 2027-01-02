// Strength Unwrapped card for the lifts that filled the year. It reads at two
// speeds: the top lift large, for anyone scrolling past, then a ranked table of
// the top five for anyone who stops. The top lift is always the table's first
// row. The ranking is by effort, which counts a deadlift set for more, so the
// bars draw that and not a column: a deadlift can rightly outrank a lift with
// more days and reps.

import { useMemo } from "react";
import { motion } from "motion/react";
import { Trophy } from "lucide-react";

import { getLiftArtwork, LiftArtwork } from "@/components/lift-artwork";
import {
  pickRecapPhrase,
  MOST_TRAINED_LIFT_PHRASES,
  MOST_TRAINED_LIFT_LABELS,
} from "@/components/year-recap/phrases";
import { Reveal } from "@/components/year-recap/cards/reveal";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { cn } from "@/lib/utils";
import { unitTypeFor } from "@/lib/weight-units";
import {
  computeSessionStatsForYear,
  computeTopLiftsForYear,
} from "@/lib/year-recap-stats";

const MAX_LIFTS = 5;

// The table's columns: the lift, then days, reps and weight.
const ROW_GRID = "grid grid-cols-[1fr_2.25rem_3rem_3.25rem] gap-x-1";

const compactNumber = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/**
 * Recap slide of the year's most trained lift, with the top five below it.
 * @param {Object} props
 * @param {number|string} props.year - The recap year.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function MostTrainedLiftCard({ year, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const unit = unitTypeFor(isMetric);
  const { lifts, gymDays } = useMemo(
    () => ({
      lifts: computeTopLiftsForYear(parsedData, year, unit).slice(0, MAX_LIFTS),
      gymDays: computeSessionStatsForYear(parsedData, year).count,
    }),
    [parsedData, year, unit],
  );
  const top = lifts[0];
  const seed = parsedData?.length ?? 0;

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      <Reveal
        isActive={isActive}
        className="text-chart-1 text-lg leading-tight font-semibold"
      >
        {pickRecapPhrase(
          MOST_TRAINED_LIFT_LABELS,
          "most-trained-label",
          year,
          seed,
        )}{" "}
        of {year}
      </Reveal>
      <Reveal isActive={isActive} delay={0.1} className="mt-3">
        {getLiftArtwork(top?.liftType) ? (
          <LiftArtwork
            liftType={top.liftType}
            className="md:h-24"
            animate={false}
          />
        ) : (
          <Trophy className="text-chart-1 h-12 w-12" />
        )}
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={0.2}
        pop
        className="text-foreground mt-2 text-4xl leading-tight font-extrabold tracking-tight text-balance"
      >
        {top?.liftType ?? "Still to come"}
      </Reveal>
      {top && (
        <Reveal
          isActive={isActive}
          delay={0.3}
          className="text-muted-foreground mt-1 text-sm"
        >
          {/* Counted, not rounded: "every" has to mean every one of them. */}
          {top.days === gymDays
            ? "On every single gym day"
            : `On ${top.days.toLocaleString()} of ${gymDays.toLocaleString()} gym days`}
        </Reveal>
      )}

      {lifts.length > 1 && (
        <div className="mt-5 w-full text-sm">
          <Reveal
            isActive={isActive}
            delay={0.4}
            className={cn(ROW_GRID, "text-muted-foreground text-xs")}
          >
            <span className="text-left">Top {lifts.length} by effort</span>
            <span className="text-right">Days</span>
            <span className="text-right">Reps</span>
            <span className="text-right whitespace-nowrap">Total {unit}</span>
          </Reveal>
          {lifts.map((lift, i) => (
            <LiftRow
              key={lift.liftType}
              lift={lift}
              share={lift.effort / top.effort}
              isTop={i === 0}
              isActive={isActive}
              delay={0.5 + i * 0.1}
            />
          ))}
        </div>
      )}

      <Reveal
        isActive={isActive}
        delay={1.05}
        className="text-muted-foreground mt-4 text-sm italic"
      >
        {pickRecapPhrase(MOST_TRAINED_LIFT_PHRASES, "most-trained", year, seed)}
      </Reveal>
    </div>
  );
}

function LiftRow({ lift, share, isTop, isActive, delay }) {
  const { liftType, days, reps, tonnage } = lift;
  return (
    <Reveal isActive={isActive} delay={delay} className="mt-2">
      <div className={cn(ROW_GRID, "items-baseline tabular-nums")}>
        <span
          className={cn(
            "text-foreground truncate text-left",
            isTop ? "font-bold" : "font-medium",
          )}
        >
          {liftType}
        </span>
        <span className="text-muted-foreground text-right">{days}</span>
        <span className="text-muted-foreground text-right">
          {reps.toLocaleString()}
        </span>
        <span className="text-muted-foreground text-right">
          {/* Bodyweight work has no weight to add up. */}
          {tonnage > 0 ? compactNumber.format(Math.round(tonnage)) : ""}
        </span>
      </div>
      <div className="bg-muted/50 mt-1 h-1.5 overflow-hidden rounded-full">
        <motion.div
          className={cn(
            "h-full rounded-full",
            isTop ? "bg-chart-1" : "bg-chart-1/45",
          )}
          style={{ width: `${share * 100}%`, transformOrigin: "left" }}
          initial={{ scaleX: 0 }}
          animate={isActive ? { scaleX: 1 } : { scaleX: 0 }}
          transition={{
            type: "spring",
            stiffness: 180,
            damping: 24,
            delay: isActive ? delay + 0.1 : 0,
          }}
        />
      </div>
    </Reveal>
  );
}
