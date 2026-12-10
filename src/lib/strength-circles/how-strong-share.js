/**
 * A How Strong Am I result as a shared link sees it. The share page
 * (/share/how-strong) and its preview image (/api/og/how-strong) both read the
 * same query the page itself writes, and work the percentile out from the
 * lifts here, so a preview can only ever show what the page would show for
 * that link. Nobody can type their own percentage into a preview.
 *
 * Defaults match the page's own (use-athlete-biodata): a 30 year old man at
 * 200 in the displayed unit, lb unless the link says metric.
 */

import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { getFirstQueryValue, parseQueryNumber } from "@/lib/share-url";
import {
  computeStrengthResults,
  UNIVERSES,
} from "@/lib/strength-circles/universe-percentiles";
import { toKg, unitTypeFor } from "@/lib/weight-units";

const LIFT_KEYS = ["squat", "bench", "deadlift"];
const DEFAULT_UNIVERSE = "General Population";

// Same words as the rings on the page (strength-circles-chart.js).
const UNIVERSE_OF_LABELS = {
  "General Population": "of the General Population",
  "Gym-Goers": "of Gym-Goers",
  "Barbell Lifters": "of Barbell Lifters",
  "Powerlifting Culture": "of Powerlifting Culture",
};

/** Reads a How Strong share query into numbers, with the page's defaults. */
export function parseHowStrongShare(query) {
  const isMetric =
    getFirstQueryValue(query[LOCAL_STORAGE_KEYS.CALC_IS_METRIC]) === "true";
  const lifts = {};
  for (const key of LIFT_KEYS) {
    lifts[key] = parseQueryNumber(query[key], { min: 1, max: 2000 });
  }
  const requestedUniverse = getFirstQueryValue(query.universe);
  const sexValue = getFirstQueryValue(query[LOCAL_STORAGE_KEYS.ATHLETE_SEX]);
  return {
    isMetric,
    lifts,
    universe: UNIVERSES.includes(requestedUniverse)
      ? requestedUniverse
      : DEFAULT_UNIVERSE,
    age:
      parseQueryNumber(query[LOCAL_STORAGE_KEYS.ATHLETE_AGE], {
        min: 10,
        max: 100,
      }) ?? 30,
    sex: sexValue === "female" ? "female" : "male",
    bodyWeight:
      parseQueryNumber(query[LOCAL_STORAGE_KEYS.ATHLETE_BODY_WEIGHT], {
        min: 30,
        max: 700,
      }) ?? 200,
  };
}

/**
 * The headline result for a parsed share: the percentile the page shows for
 * the chosen group (the average across the lifts entered), or null when the
 * link carries no lifts.
 */
export function getHowStrongShareResult(share) {
  const unit = unitTypeFor(share.isMetric);
  const liftKgs = {};
  for (const key of LIFT_KEYS) {
    liftKgs[key] =
      share.lifts[key] != null ? toKg(share.lifts[key], unit) : null;
  }
  const results = computeStrengthResults(
    {
      age: share.age,
      sex: share.sex,
      bodyWeightKg: toKg(share.bodyWeight, unit),
    },
    liftKgs,
  );
  const values = LIFT_KEYS.map(
    (key) => results.lifts[key]?.percentiles?.[share.universe],
  ).filter((value) => value != null);
  if (!values.length) return null;

  const liftLine = LIFT_KEYS.filter((key) => share.lifts[key] != null)
    .map(
      (key) =>
        `${key === "bench" ? "Bench" : key === "squat" ? "Squat" : "Deadlift"} ${share.lifts[key]}`,
    )
    .join(" · ");

  return {
    percentile: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    ofLabel: UNIVERSE_OF_LABELS[share.universe] ?? `of ${share.universe}`,
    liftLine: `${liftLine} ${unit}`,
  };
}
