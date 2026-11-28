/** @format */
// Percentile line: "Stronger than 72% of gym-goers" for a given E1RM.
// Picks the most elite universe where the percentile crosses 60, and links
// out to the per-lift calculator.

import { useMemo } from "react";
import Link from "next/link";
import {
  getLiftPercentiles,
  pickBestUniverse,
} from "@/lib/strength-circles/universe-percentiles";
import {
  LIFT_TYPE_TO_PERCENTILE_KEY,
  LIFT_TYPE_TO_CALCULATOR_URL,
} from "@/lib/strength-circles/strength-score";
import { toKg, unitTypeFor } from "@/lib/weight-units";

export function LiftPercentileLine({
  liftType,
  e1rmValue,
  age,
  bodyWeight,
  sex,
  isMetric,
}) {
  const percentileKey = LIFT_TYPE_TO_PERCENTILE_KEY[liftType];
  const calculatorUrl = LIFT_TYPE_TO_CALCULATOR_URL[liftType] ?? "/calculator";

  const bestUniverse = useMemo(() => {
    if (!percentileKey || !e1rmValue || !age || bodyWeight == null || !sex) {
      return null;
    }

    const bodyWeightKg = toKg(bodyWeight, unitTypeFor(isMetric));
    const e1rmKg = toKg(e1rmValue, unitTypeFor(isMetric));
    return pickBestUniverse(
      getLiftPercentiles(
        age,
        bodyWeightKg,
        sex === "female" ? "female" : "male",
        percentileKey,
        e1rmKg,
      ),
    );
  }, [age, bodyWeight, e1rmValue, isMetric, percentileKey, sex]);

  if (!bestUniverse) return null;

  return (
    <div className="text-muted-foreground text-xs">
      <Link
        href={calculatorUrl}
        className="hover:text-foreground transition-colors"
      >
        Stronger than {bestUniverse.percentile}% of {bestUniverse.label}
      </Link>
    </div>
  );
}
