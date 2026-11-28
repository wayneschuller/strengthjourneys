// The last Strength Unwrapped card. For the year being lived, or the one just
// finished, it looks forward: the next round number on each big lift. An older
// year has no "next" worth setting a target for, so it closes with a line.
//
// Every card before this one is a result, so a lifter arrives expecting
// another. The targets have to read as suggestions at a glance, saved images
// included: the card says the results are over, calls them suggested, words
// each as "Aim for", and draws them with dashed outlines instead of the solid
// rows and gain badges that results use.

import { useMemo } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { useLocalStorage } from "usehooks-ts";
import { ChevronRight, Target } from "lucide-react";

import {
  pickRecapPhrase,
  CLOSING_PHRASES,
} from "@/components/year-recap/phrases";
import { getRecapSeasonYear } from "@/components/year-recap/strength-unwrapped-banner";
import { LiftArtwork } from "@/components/lift-artwork";
import { Button } from "@/components/ui/button";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { computeNextTargets } from "@/lib/year-recap-milestones";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

/**
 * Final recap slide: suggested next targets and a way into the log, or a
 * closing line for an older year.
 * @param {Object} props
 * @param {number|string} props.year - The recap year.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function ClosingCard({ year, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const [e1rmFormula] = useLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, "Brzycki", {
    initializeWithValue: false,
  });

  const yearNum = Number(year);
  const isInSeason = yearNum === getRecapSeasonYear();
  const looksForward = isInSeason || yearNum === new Date().getFullYear();
  const targets = useMemo(
    () =>
      looksForward
        ? computeNextTargets(parsedData, year, { isMetric, e1rmFormula })
        : [],
    [looksForward, parsedData, year, isMetric, e1rmFormula],
  );
  const hasTargets = targets.length > 0;

  const phrase = pickRecapPhrase(
    CLOSING_PHRASES,
    "closing",
    year,
    parsedData?.length ?? 0,
  );

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      {hasTargets && (
        <motion.div
          className="mb-5 flex flex-col items-center"
          initial={{ opacity: 0, y: -10 }}
          animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: -10 }}
          transition={{ type: "spring", stiffness: 220, damping: 22 }}
        >
          <p className="text-muted-foreground text-sm">
            {isInSeason
              ? `That was your ${year}. What's next?`
              : `That's your ${year} so far. What's next?`}
          </p>
          <Target className="text-chart-2 mt-4 h-10 w-10" />
        </motion.div>
      )}
      <motion.p
        className="text-foreground text-3xl leading-tight font-bold tracking-tight"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={
          isActive ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.95 }
        }
        transition={{ type: "spring", stiffness: 200, damping: 22 }}
      >
        {!hasTargets
          ? phrase
          : isInSeason
            ? `Suggested targets for ${yearNum + 1}`
            : "Suggested next targets"}
      </motion.p>
      <motion.p
        className={
          hasTargets
            ? "text-muted-foreground mt-2 text-sm"
            : "text-chart-2 mt-2"
        }
        initial={{ opacity: 0, y: 12 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
        transition={{
          type: "spring",
          stiffness: 180,
          damping: 20,
          delay: isActive ? 0.15 : 0,
        }}
      >
        {hasTargets
          ? `The next round number above your ${year} estimated max`
          : "Keep training. The next year awaits."}
      </motion.p>

      {hasTargets && (
        <ul className="mt-5 w-full space-y-2.5">
          {targets.map((target, i) => (
            <TargetRow
              key={target.liftType}
              target={target}
              index={i}
              isActive={isActive}
            />
          ))}
        </ul>
      )}

      <motion.p
        className="text-chart-4 mt-5 text-sm"
        initial={{ opacity: 0, y: 8 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
        transition={{ delay: isActive ? 0.3 : 0 }}
      >
        Created with Strength Journeys
      </motion.p>
      {/* Left out of saved images: a button means nothing in a story. */}
      <motion.div
        data-html2canvas-ignore
        initial={{ opacity: 0, y: 20 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
        transition={{
          type: "spring",
          stiffness: 180,
          damping: 20,
          delay: isActive ? 0.4 : 0,
        }}
      >
        <Button asChild variant="outline" className="mt-5">
          <Link href={hasTargets ? "/log" : "/"}>
            {hasTargets ? "Open your log" : "Back to dashboard"}
            <ChevronRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </motion.div>
    </div>
  );
}

function TargetRow({ target, index, isActive }) {
  const { liftType, target: weight, best, unit } = target;
  return (
    <motion.li
      className="border-muted-foreground/50 flex items-center gap-3 rounded-lg border border-dashed px-2 py-1.5 text-left"
      initial={{ opacity: 0, x: -16 }}
      animate={isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: -16 }}
      transition={{
        type: "spring",
        stiffness: 220,
        damping: 22,
        delay: isActive ? 0.2 + index * 0.1 : 0,
      }}
    >
      <LiftArtwork liftType={liftType} size="sm" animate={false} />
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground truncate text-xs">{liftType}</p>
        <p className="text-foreground text-base leading-tight font-semibold tabular-nums">
          Aim for {weight} {unit}
        </p>
      </div>
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
        from {best} {unit}
      </span>
    </motion.li>
  );
}
