// Strength Unwrapped card showing how far one lift has come: the heaviest set
// of its first year beside the heaviest of the recap year, or for a lifter in
// their first year, the first month beside everything since. Real weights with
// their reps, no estimates, so anyone can follow it. The deck leaves it out
// when nothing has climbed enough (see computeThenAndNow).

import { useMemo } from "react";
import { motion } from "motion/react";

import { LiftArtwork } from "@/components/lift-artwork";
import {
  pickRecapPhrase,
  THEN_AND_NOW_PHRASES,
} from "@/components/year-recap/phrases";
import { Reveal } from "@/components/year-recap/cards/reveal";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { computeThenAndNow, getBarWeight } from "@/lib/year-recap-stats";
import { cn } from "@/lib/utils";

/**
 * Recap slide comparing where a lift started with where it got to.
 * @param {Object} props
 * @param {number|string} props.year - The recap year.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function ThenAndNowCard({ year, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const climb = useMemo(
    () => computeThenAndNow(parsedData, year),
    [parsedData, year],
  );
  if (!climb) return null;

  const { liftType, then, now, isFirstYear } = climb;
  const before = getBarWeight(then, isMetric);
  const after = getBarWeight(now, isMetric);
  const gain = Math.round((after.value - before.value) * 10) / 10;

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      <Reveal
        isActive={isActive}
        className="text-foreground text-3xl font-bold tracking-tight"
      >
        Then and now
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={0.1}
        className="text-muted-foreground mt-1 text-sm text-balance"
      >
        {/* "Logged", because a log can start years after the lifter did. */}
        {isFirstYear
          ? `Heaviest ${liftType.toLowerCase()} in the first month logged and since`
          : `Heaviest ${liftType.toLowerCase()} of each year`}
      </Reveal>
      <Reveal isActive={isActive} delay={0.15} className="mt-4">
        <LiftArtwork liftType={liftType} size="md" animate={false} />
      </Reveal>

      <div className="mt-5 flex h-56 w-full items-end justify-center gap-6">
        <WeightBar
          label={isFirstYear ? "First month" : then.date.slice(0, 4)}
          weight={before}
          reps={then.reps}
          share={before.value / after.value}
          isActive={isActive}
          delay={0.3}
        />
        <WeightBar
          label={isFirstYear ? `Best of ${year}` : String(year)}
          weight={after}
          reps={now.reps}
          share={1}
          isActive={isActive}
          delay={0.6}
          highlight
        />
      </div>

      <Reveal
        isActive={isActive}
        delay={0.95}
        pop
        className="bg-chart-2/15 text-chart-2 ring-chart-2/40 mt-5 rounded-full px-4 py-1 text-lg font-bold tabular-nums ring-1"
      >
        +{gain.toLocaleString()} {after.unit}
      </Reveal>
      <Reveal
        isActive={isActive}
        delay={1.05}
        className="text-muted-foreground mt-3 text-sm italic"
      >
        {pickRecapPhrase(
          THEN_AND_NOW_PHRASES,
          "then-and-now",
          year,
          parsedData?.length ?? 0,
        )}
      </Reveal>
    </div>
  );
}

function WeightBar({
  label,
  weight,
  reps,
  share,
  isActive,
  delay,
  highlight = false,
}) {
  return (
    <div className="flex h-full w-28 flex-col items-center justify-end">
      <p
        className={cn(
          "leading-tight font-bold tabular-nums",
          highlight
            ? "text-foreground text-2xl"
            : "text-muted-foreground text-xl",
        )}
      >
        {weight.value.toLocaleString()} {weight.unit}
      </p>
      <p className="text-muted-foreground mb-1 text-xs">
        {reps === 1 ? "1 rep" : `${reps} reps`}
      </p>
      <motion.div
        className={cn(
          "w-full shrink-0 rounded-t-md",
          highlight ? "bg-chart-2" : "bg-muted-foreground/30",
        )}
        // Pixels, leaving room above the taller bar for its two lines.
        style={{ height: Math.round(150 * share), transformOrigin: "bottom" }}
        initial={{ scaleY: 0 }}
        animate={isActive ? { scaleY: 1 } : { scaleY: 0 }}
        transition={{
          type: "spring",
          stiffness: 160,
          damping: 20,
          delay: isActive ? delay : 0,
        }}
      />
      <p
        className={cn(
          "mt-1 text-sm",
          highlight ? "text-foreground font-semibold" : "text-muted-foreground",
        )}
      >
        {label}
      </p>
    </div>
  );
}
