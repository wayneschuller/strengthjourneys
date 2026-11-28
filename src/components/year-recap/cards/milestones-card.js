// Strength Unwrapped card for the lines a lifter crossed for the first time:
// the 1000 lb club, plate counts and strength levels. The deck leaves this card
// out of a year with no milestones (see recap-cards.js), so it has no empty
// state.

import { motion } from "motion/react";

import {
  pickRecapPhrase,
  MILESTONE_PHRASES,
} from "@/components/year-recap/phrases";
import { useRecapMilestones } from "@/components/year-recap/use-recap-milestones";
import {
  getLiftArtwork,
  LiftArtwork,
  LiftArtworkImage,
} from "@/components/lift-artwork";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { getDisplayWeight } from "@/lib/processing-utils";
import { getReadableDateString } from "@/lib/date-utils";

const CLUB_LIFTS = ["Back Squat", "Bench Press", "Deadlift"];

/**
 * Recap slide celebrating the year's milestones, with the biggest one large
 * and the rest listed below it.
 * @param {Object} props
 * @param {number|string} props.year - The recap year.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function MilestonesCard({ year, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const [top, ...rest] = useRecapMilestones(year);
  if (!top) return null;

  const phrase = pickRecapPhrase(
    MILESTONE_PHRASES,
    "milestones",
    year,
    parsedData?.length ?? 0,
  );

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      <motion.p
        className="text-chart-4 text-lg font-semibold"
        initial={{ opacity: 0, y: -10 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: -10 }}
        transition={{ type: "spring", stiffness: 220, damping: 22 }}
      >
        New ground in {year}
      </motion.p>

      <motion.div
        className="mt-3 flex items-center justify-center gap-2"
        initial={{ opacity: 0, scale: 0.6 }}
        animate={
          isActive ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }
        }
        transition={{
          type: "spring",
          stiffness: 200,
          damping: 14,
          delay: isActive ? 0.15 : 0,
        }}
      >
        {top.type === "club" ? (
          CLUB_LIFTS.map((liftType) => (
            <LiftArtworkImage
              key={liftType}
              src={getLiftArtwork(liftType)}
              alt={liftType}
              className="h-14 w-auto object-contain"
            />
          ))
        ) : (
          <LiftArtwork liftType={top.liftType} size="md" animate={false} />
        )}
      </motion.div>

      <motion.p
        className="text-foreground mt-3 text-4xl leading-tight font-extrabold tracking-tight"
        initial={{ opacity: 0, y: 16 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
        transition={{
          type: "spring",
          stiffness: 200,
          damping: 16,
          delay: isActive ? 0.35 : 0,
        }}
      >
        {getMilestoneTitle(top)}
      </motion.p>
      <motion.p
        className="text-muted-foreground mt-1 text-sm"
        initial={{ opacity: 0 }}
        animate={isActive ? { opacity: 1 } : { opacity: 0 }}
        transition={{ delay: isActive ? 0.5 : 0 }}
      >
        {getMilestoneDetail(top, isMetric)}
      </motion.p>

      {rest.length > 0 && (
        <ul className="mt-5 w-full space-y-2">
          {rest.map((milestone, i) => (
            <motion.li
              key={`${milestone.type}-${milestone.liftType}`}
              className="bg-background/60 flex items-center gap-3 rounded-lg border px-2 py-1.5 text-left"
              initial={{ opacity: 0, x: -16 }}
              animate={isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: -16 }}
              transition={{
                type: "spring",
                stiffness: 220,
                damping: 22,
                delay: isActive ? 0.6 + i * 0.1 : 0,
              }}
            >
              <LiftArtwork
                liftType={milestone.liftType}
                size="sm"
                animate={false}
              />
              <div className="min-w-0 flex-1">
                <p className="text-foreground text-sm leading-tight font-semibold">
                  {getMilestoneTitle(milestone)}
                </p>
                <p className="text-muted-foreground text-xs">
                  {getMilestoneDetail(milestone, isMetric)}
                </p>
              </div>
            </motion.li>
          ))}
        </ul>
      )}

      <motion.p
        className="text-muted-foreground mt-4 text-sm italic"
        initial={{ opacity: 0, y: 8 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
        transition={{ delay: isActive ? 1 : 0 }}
      >
        {phrase}
      </motion.p>
    </div>
  );
}

// --- Supporting functions ---

function getMilestoneTitle({ type, rank, levelName, liftType }) {
  if (type === "club") return `${rank} lb club`;
  const lift = liftType.toLowerCase();
  return type === "plates"
    ? `First ${rank} plate ${lift}`
    : `${levelName} ${lift}`;
}

// Plates were really lifted, so they quote the set. Clubs and levels rest on
// estimated maxes, and say so.
function getMilestoneDetail({ type, entry, estimate }, isMetric) {
  const date = getReadableDateString(entry.date);
  if (type === "plates") {
    const { value, unit } = getDisplayWeight(entry, isMetric);
    return `${entry.reps}@${value}${unit} · ${date}`;
  }
  const { value, unit } = getDisplayWeight(estimate, isMetric);
  const label = type === "club" ? "Estimated total" : "Estimated max";
  return `${label} ${Math.round(value).toLocaleString()} ${unit} · ${date}`;
}
