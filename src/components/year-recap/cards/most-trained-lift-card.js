import { useMemo } from "react";
import { motion } from "motion/react";
import {
  pickRecapPhrase,
  MOST_TRAINED_LIFT_PHRASES,
  MOST_TRAINED_LIFT_LABELS,
} from "@/components/year-recap/phrases";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { computeMostTrainedLiftForYear } from "@/lib/year-recap-stats";
import { Trophy } from "lucide-react";
import { LiftArtwork } from "@/components/lift-artwork";
import { getCuratedLift } from "@/lib/lifts/lift-registry";

/**
 * Recap slide highlighting the lift the user trained most frequently during the given year, with its total reps, the gym days it appeared on and, for a big lift, what it is.
 * Displays the lift's SVG illustration with a spring animation when active.
 * @param {Object} props
 * @param {number|string} props.year - The recap year to compute the most-trained lift for.
 * @param {boolean} props.isDemo - Whether the card is being shown in demo mode.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function MostTrainedLiftCard({ year, isDemo, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const seed = parsedData?.length ?? 0;
  const label = pickRecapPhrase(
    MOST_TRAINED_LIFT_LABELS,
    "most-trained-label",
    year,
    seed,
  );
  const phrase = pickRecapPhrase(
    MOST_TRAINED_LIFT_PHRASES,
    "most-trained",
    year,
    seed,
  );
  const stats = useMemo(
    () => computeMostTrainedLiftForYear(parsedData, year),
    [parsedData, year],
  );

  const {
    mostTrainedLift: lift,
    mostTrainedLiftReps: reps,
    mostTrainedLiftSessions: sessionsWithLift,
    sessionCount,
  } = stats;

  const plainAction = getCuratedLift(lift)?.plainAction;
  // Counted, not rounded: "every gym day" has to mean every one of them.
  const sessionsLine =
    lift && sessionsWithLift > 0
      ? sessionsWithLift === sessionCount
        ? "On every single gym day"
        : `On ${sessionsWithLift.toLocaleString()} of ${sessionCount.toLocaleString()} gym days`
      : null;

  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div className="bg-accent/40 mb-4 rounded-xl p-4">
        {lift ? (
          <LiftArtwork liftType={lift} size="lg" animate isActive={isActive} />
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={
              isActive ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.5 }
            }
            transition={{ type: "spring", stiffness: 220, damping: 18 }}
          >
            <Trophy className="text-chart-5 h-12 w-12" />
          </motion.div>
        )}
      </div>
      <motion.p
        className="text-chart-1 text-2xl font-semibold"
        initial={{ opacity: 0, y: 16 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
        transition={{
          type: "spring",
          stiffness: 200,
          damping: 20,
          delay: isActive ? 0.25 : 0,
        }}
      >
        <span className="block">{label}</span>
        <span className="block">in {year}</span>
      </motion.p>
      <motion.p
        className="text-foreground mt-2 text-4xl font-bold md:text-5xl"
        initial={{ opacity: 0, x: -24 }}
        animate={isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: -24 }}
        transition={{
          type: "spring",
          stiffness: 180,
          damping: 18,
          delay: isActive ? 0.35 : 0,
        }}
      >
        {lift ?? "Still to come"}
      </motion.p>
      {plainAction && (
        <motion.p
          className="text-muted-foreground mt-1 text-sm"
          initial={{ opacity: 0 }}
          animate={isActive ? { opacity: 1 } : { opacity: 0 }}
          transition={{ delay: isActive ? 0.38 : 0 }}
        >
          {plainAction[0].toUpperCase() + plainAction.slice(1)}
        </motion.p>
      )}
      {lift && reps > 0 && (
        <motion.p
          className="text-muted-foreground mt-2 text-sm"
          initial={{ opacity: 0, y: 8 }}
          animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          transition={{ delay: isActive ? 0.4 : 0 }}
        >
          Lifted {reps.toLocaleString()} times
        </motion.p>
      )}
      {sessionsLine && (
        <motion.p
          className="text-muted-foreground mt-2 text-sm"
          initial={{ opacity: 0, y: 8 }}
          animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          transition={{ delay: isActive ? 0.45 : 0 }}
        >
          {sessionsLine}
        </motion.p>
      )}
      <motion.p
        className="text-muted-foreground mt-3 text-sm italic"
        initial={{ opacity: 0, x: 20 }}
        animate={isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: 20 }}
        transition={{ delay: isActive ? 0.5 : 0 }}
      >
        {phrase}
      </motion.p>
    </div>
  );
}
