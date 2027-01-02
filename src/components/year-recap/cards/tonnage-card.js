import { useMemo } from "react";
import { motion } from "motion/react";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { Dumbbell } from "lucide-react";
import {
  computeTonnageForYear,
  getPrevYearComparisonLabel,
} from "@/lib/year-recap-stats";
import { getLiftArtwork, LiftArtworkImage } from "@/components/lift-artwork";
import { compareTotal } from "@/lib/year-recap-comparisons";
import { useCountUp } from "@/components/year-recap/use-count-up";

/**
 * Recap slide displaying total weight moved (tonnage) for the year, a fun real-world equivalent comparison, and per-lift bar chart for the Big Four lifts.
 * Respects the user's preferred unit system (kg/lb) from athlete bio context.
 * @param {Object} props
 * @param {number|string} props.year - The recap year to compute tonnage for.
 * @param {boolean} props.isDemo - Whether the card is being shown in demo mode.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function TonnageCard({ year, isDemo, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();

  const { tonnage, primaryUnit, prevYearTonnageToDate, tonnageByLift } =
    useMemo(
      () => computeTonnageForYear(parsedData, year, isMetric ? "kg" : "lb"),
      [parsedData, year, isMetric],
    );

  const equiv = compareTotal(tonnage, primaryUnit, "tonnage", year);
  const displayTonnage = useCountUp(Math.round(tonnage), isActive, {
    duration: 1.4,
  });

  // Like for like with last year, and only when it is good news: the recap
  // celebrates, the same rule the strength gains card follows.
  const comparisonLabel = getPrevYearComparisonLabel(year);
  const percentUp = prevYearTonnageToDate
    ? Math.round(
        ((tonnage - prevYearTonnageToDate) / prevYearTonnageToDate) * 100,
      )
    : 0;
  const comparisonText =
    comparisonLabel && percentUp > 0
      ? `Up ${percentUp}% on ${comparisonLabel}`
      : null;

  const isCurrentYear = Number(year) === new Date().getFullYear();
  const yearPhrase = isCurrentYear ? "this year" : `in ${year}`;

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      <motion.div
        initial={{ opacity: 0, rotate: -12 }}
        animate={
          isActive ? { opacity: 1, rotate: 0 } : { opacity: 0, rotate: -12 }
        }
        transition={{ type: "spring", stiffness: 200, damping: 18 }}
      >
        <Dumbbell className="text-chart-3 mb-4 h-12 w-12" />
      </motion.div>
      <motion.p
        className="text-foreground text-4xl font-bold tabular-nums md:text-5xl"
        initial={{ opacity: 0, scale: 0.8 }}
        animate={
          isActive ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.8 }
        }
        transition={{
          type: "spring",
          stiffness: 260,
          damping: 22,
          delay: isActive ? 0.08 : 0,
        }}
      >
        {formatYearTonnageTitle(displayTonnage)} {primaryUnit}
      </motion.p>
      <motion.p
        className="text-chart-2 mt-2 text-xl font-semibold"
        initial={{ opacity: 0, y: 12 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
        transition={{
          type: "spring",
          stiffness: 180,
          damping: 20,
          delay: isActive ? 0.18 : 0,
        }}
      >
        lifted in the gym {yearPhrase}
      </motion.p>
      {comparisonText && (
        <motion.p
          className="text-muted-foreground mt-2 text-sm"
          initial={{ opacity: 0, y: 8 }}
          animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          transition={{ delay: isActive ? 0.25 : 0 }}
        >
          {comparisonText}
        </motion.p>
      )}
      {equiv && (
        <motion.p
          className="text-foreground mt-3 text-base leading-tight font-semibold"
          initial={{ opacity: 0, x: -20 }}
          animate={isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: -20 }}
          transition={{ delay: isActive ? 0.35 : 0 }}
        >
          About {equiv.count} {equiv.name} {equiv.emoji}
        </motion.p>
      )}
      {tonnageByLift.length > 0 && (
        <div className="mt-5 w-full max-w-xs space-y-1">
          {tonnageByLift.map(({ liftType, tonnage: liftTonnage }, i) => {
            const maxTonnage = Math.max(
              ...tonnageByLift.map((r) => r.tonnage),
              1,
            );
            const pct = (liftTonnage / maxTonnage) * 100;
            const svgPath = getLiftArtwork(liftType);
            return (
              <motion.div
                key={liftType}
                className="flex items-center gap-2"
                initial={{ opacity: 0, x: -12 }}
                animate={
                  isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: -12 }
                }
                transition={{
                  type: "spring",
                  stiffness: 200,
                  damping: 20,
                  delay: isActive ? 0.25 + i * 0.06 : 0,
                }}
              >
                <div className="flex h-16 w-20 shrink-0 items-center justify-center">
                  {svgPath ? (
                    <LiftArtworkImage
                      src={svgPath}
                      alt={liftType}
                      className="h-16 w-20 object-contain"
                    />
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      {liftType.slice(0, 2)}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="mb-1 flex justify-between gap-2 text-xs">
                    <span className="text-foreground font-medium">
                      {liftType}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {Math.round(liftTonnage).toLocaleString()} {primaryUnit}
                    </span>
                  </p>
                  <div className="bg-muted/50 flex h-4 overflow-hidden rounded-md">
                    <motion.div
                      className="h-full rounded-md"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: `var(--chart-${(i % 5) + 1})`,
                      }}
                      initial={{ width: 0 }}
                      animate={isActive ? { width: `${pct}%` } : { width: 0 }}
                      transition={{
                        type: "spring",
                        stiffness: 180,
                        damping: 22,
                        delay: isActive ? 0.35 + i * 0.06 : 0,
                      }}
                    />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// --- Supporting functions ---

function formatYearTonnageTitle(value) {
  if (!value || value <= 0) return "0";
  return Math.round(value).toLocaleString();
}
