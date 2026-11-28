// Strength Unwrapped card for the long view: how many years this lifter has
// trained, every session so far, and how this year sits among the others. The
// deck only includes it from the third year of training (see recap-cards.js).

import { useMemo } from "react";
import { motion } from "motion/react";

import {
  pickRecapPhrase,
  TRAINING_YEARS_PHRASES,
} from "@/components/year-recap/phrases";
import { useCountUp } from "@/components/year-recap/use-count-up";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { computeTrainingYears } from "@/lib/year-recap-stats";
import { cn } from "@/lib/utils";

// More bars than this are too thin to read on a phone.
const MAX_BARS = 15;

/**
 * Recap slide counting the lifter's years of training up to the recap year,
 * with a bar of sessions for each one.
 * @param {Object} props
 * @param {number|string} props.year - The recap year.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function TrainingYearsCard({ year, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const { yearCount, firstYear, totalSessions, years } = useMemo(
    () => computeTrainingYears(parsedData, year),
    [parsedData, year],
  );
  const displaySessions = useCountUp(totalSessions, isActive, { delay: 0.4 });

  const bars = years.slice(-MAX_BARS);
  const maxSessions = Math.max(1, ...bars.map((bar) => bar.sessions));
  const phrase = pickRecapPhrase(
    TRAINING_YEARS_PHRASES,
    "training-years",
    year,
    parsedData?.length ?? 0,
  );

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      <motion.p
        className="text-foreground text-8xl leading-none font-extrabold tracking-tight tabular-nums"
        initial={{ opacity: 0, scale: 0.6 }}
        animate={
          isActive ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }
        }
        transition={{ type: "spring", stiffness: 180, damping: 14 }}
      >
        {yearCount}
      </motion.p>
      <motion.p
        className="text-chart-5 mt-2 text-2xl font-semibold"
        initial={{ opacity: 0, y: 12 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
        transition={{
          type: "spring",
          stiffness: 200,
          damping: 20,
          delay: isActive ? 0.15 : 0,
        }}
      >
        years with the bar
      </motion.p>
      <motion.p
        className="text-muted-foreground mt-2 text-sm tabular-nums"
        initial={{ opacity: 0 }}
        animate={isActive ? { opacity: 1 } : { opacity: 0 }}
        transition={{ delay: isActive ? 0.3 : 0 }}
      >
        {displaySessions.toLocaleString()} sessions, {firstYear} to {year}
      </motion.p>

      <div className="mt-8 flex h-36 w-full items-end justify-center gap-1">
        {bars.map((bar, i) => {
          const isRecapYear = bar.year === Number(year);
          return (
            <div
              key={bar.year}
              className="flex h-full max-w-10 min-w-0 flex-1 flex-col items-center justify-end gap-1"
            >
              {isRecapYear && (
                <span className="text-foreground text-xs font-semibold tabular-nums">
                  {bar.sessions}
                </span>
              )}
              <motion.div
                className={cn(
                  "w-full rounded-t-sm",
                  isRecapYear ? "bg-chart-5" : "bg-muted-foreground/30",
                )}
                style={{
                  // Leaves room above the tallest bar for its number.
                  height: `${Math.max(3, (bar.sessions / maxSessions) * 80)}%`,
                  transformOrigin: "bottom",
                }}
                initial={{ scaleY: 0 }}
                animate={isActive ? { scaleY: 1 } : { scaleY: 0 }}
                transition={{
                  type: "spring",
                  stiffness: 220,
                  damping: 22,
                  delay: isActive ? 0.35 + i * 0.05 : 0,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex w-full justify-center gap-1">
        {bars.map((bar) => (
          <span
            key={bar.year}
            className={cn(
              "max-w-10 min-w-0 flex-1 text-[10px] tabular-nums",
              bar.year === Number(year)
                ? "text-foreground font-semibold"
                : "text-muted-foreground",
            )}
          >
            {String(bar.year).slice(-2)}
          </span>
        ))}
      </div>

      <motion.p
        className="text-muted-foreground mt-6 text-sm italic"
        initial={{ opacity: 0, y: 8 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
        transition={{ delay: isActive ? 1 : 0 }}
      >
        {phrase}
      </motion.p>
    </div>
  );
}
