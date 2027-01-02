import { useMemo, useState, useEffect } from "react";
import { motion, animate } from "motion/react";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import {
  computeSessionStatsForYear,
  getPrevYearComparisonLabel,
  STREAK_SESSIONS_PER_WEEK,
} from "@/lib/year-recap-stats";
import { CircularProgressWithLetter } from "@/components/year-recap/cards/circular-progress-with-letter";
import {
  pickRecapPhrase,
  SESSIONS_PHRASES,
} from "@/components/year-recap/phrases";
import { useCountUp } from "@/components/year-recap/use-count-up";
import { Calendar } from "lucide-react";

/**
 * Recap slide showing total training sessions, consistency grade, average sessions per week, best weekly streak, and a year-over-year comparison.
 * Animates a circular progress indicator when the slide becomes active.
 * @param {Object} props
 * @param {number|string} props.year - The recap year to compute session stats for.
 * @param {boolean} props.isDemo - Whether the card is being shown in demo mode.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function SessionsCard({ year, isDemo, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const phrase = pickRecapPhrase(
    SESSIONS_PHRASES,
    "sessions",
    year,
    parsedData?.length ?? 0,
  );
  const stats = useMemo(
    () => computeSessionStatsForYear(parsedData, year),
    [parsedData, year],
  );

  const {
    count,
    prevYearCountToDate,
    bestStreak,
    consistencyGrade,
    consistencyPercentage,
    sessionsPerWeek,
    firstYearSpan,
    isPartialYear,
  } = stats;
  const displayCount = useCountUp(count, isActive);

  const [animatedProgress, setAnimatedProgress] = useState(0);
  useEffect(() => {
    if (!isActive || !consistencyGrade) {
      setAnimatedProgress(0);
      return;
    }
    const controls = animate(0, consistencyPercentage, {
      duration: 0.8,
      ease: "easeOut",
      onUpdate: (v) => setAnimatedProgress(v),
    });
    return () => controls.stop();
  }, [isActive, consistencyPercentage, consistencyGrade]);

  // Like for like with last year, and only when it is good news: the recap
  // celebrates, the same rule the strength gains card follows.
  const comparisonLabel = getPrevYearComparisonLabel(year);
  const sessionsUp = count - (prevYearCountToDate ?? count);
  const comparisonText =
    comparisonLabel && sessionsUp > 0
      ? `Up ${sessionsUp} day${sessionsUp === 1 ? "" : "s"} on ${comparisonLabel}`
      : null;

  const grade = consistencyGrade?.grade ?? null;
  const showGrade = grade && grade !== ".";
  // The count is always calendar-year (Jan 1 to Dec 31), so the label has to say
  // "so far" rather than the old "in the last year", which read as a rolling
  // twelve months and did not match the maths.
  const periodLabel = isPartialYear ? `so far in ${year}` : `in ${year}`;
  const consistencyLabel = isPartialYear
    ? `Consistency grade for ${year} so far`
    : `Consistency grade for ${year}`;

  return (
    <div className="flex flex-col items-center justify-center gap-0 text-center">
      {/* Top: Calendar + sessions */}
      <div className="flex flex-col items-center">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: -20 }}
          transition={{ type: "spring", stiffness: 240, damping: 20 }}
        >
          <Calendar className="text-chart-1 mb-4 h-12 w-12" />
        </motion.div>
        <motion.p
          className="text-foreground text-5xl font-bold tabular-nums md:text-6xl"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={
            isActive ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.9 }
          }
          transition={{
            type: "spring",
            stiffness: 220,
            damping: 22,
            delay: isActive ? 0.05 : 0,
          }}
        >
          {displayCount}
        </motion.p>
        <motion.p
          className="text-chart-2 mt-2 text-xl font-semibold"
          initial={{ opacity: 0, x: -16 }}
          animate={isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: -16 }}
          transition={{
            type: "spring",
            stiffness: 180,
            damping: 18,
            delay: isActive ? 0.12 : 0,
          }}
        >
          {count === 1 ? "day" : "days"} in the gym
        </motion.p>
        <motion.p
          className="text-muted-foreground mt-0.5 text-base"
          initial={{ opacity: 0 }}
          animate={isActive ? { opacity: 1 } : { opacity: 0 }}
          transition={{ delay: isActive ? 0.15 : 0 }}
        >
          {periodLabel}
        </motion.p>
        {showGrade && (
          <motion.div
            className="mt-2"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={
              isActive ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.8 }
            }
            transition={{
              type: "spring",
              stiffness: 200,
              damping: 20,
              delay: isActive ? 0.18 : 0,
            }}
          >
            <CircularProgressWithLetter
              progress={Math.round(animatedProgress)}
              size="lg"
              gradeOverride={isActive ? consistencyPercentage : undefined}
            />
          </motion.div>
        )}
        {showGrade && (
          <motion.p
            className="text-muted-foreground mt-1 text-sm"
            initial={{ opacity: 0 }}
            animate={isActive ? { opacity: 1 } : { opacity: 0 }}
            transition={{ delay: isActive ? 0.3 : 0 }}
          >
            {consistencyLabel}
          </motion.p>
        )}
        {/* Goes with the grade: both average the same days. The labels above
            already say "so far", so this line does not repeat it. */}
        {showGrade && sessionsPerWeek && (
          <motion.p
            className="text-foreground mt-1 text-base font-semibold"
            initial={{ opacity: 0, y: 8 }}
            animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
            transition={{ delay: isActive ? 0.31 : 0 }}
          >
            Trained {describeWeeklyRate(sessionsPerWeek)}{" "}
            {firstYearSpan ? `over ${firstYearSpan}` : `in ${year}`}
          </motion.p>
        )}
        {comparisonText && (
          <motion.p
            className="text-muted-foreground mt-1 text-sm"
            initial={{ opacity: 0, y: 8 }}
            animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
            transition={{ delay: isActive ? 0.32 : 0 }}
          >
            {comparisonText}
          </motion.p>
        )}
      </div>

      {/* Bottom: Streak */}
      {bestStreak > 0 && (
        <motion.div
          className="mt-6 flex flex-col items-center"
          initial={{ opacity: 0 }}
          animate={isActive ? { opacity: 1 } : { opacity: 0 }}
          transition={{ delay: isActive ? 0.3 : 0 }}
        >
          <p className="text-muted-foreground text-base">Longest streak</p>
          <p className="text-foreground text-2xl font-bold tabular-nums md:text-3xl">
            {bestStreak} {bestStreak === 1 ? "week" : "weeks in a row"}
          </p>
          <p className="text-muted-foreground text-xs">
            training {STREAK_SESSIONS_PER_WEEK} or more times a week
          </p>
        </motion.div>
      )}

      <motion.p
        className="text-muted-foreground mt-3 text-sm italic"
        initial={{ opacity: 0, y: 12 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
        transition={{ delay: isActive ? 0.38 : 0 }}
      >
        {phrase}
      </motion.p>
    </div>
  );
}

// --- Supporting functions ---

function describeWeeklyRate(sessionsPerWeek) {
  return sessionsPerWeek === 1
    ? "once a week"
    : `${sessionsPerWeek} times a week`;
}
