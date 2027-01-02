// How strong a set was for this athlete, for the recap cards.
//
// Each set is judged at the age and bodyweight of its own day. Anything that
// would rest on placeholder settings is left out: a level or percentile needs a
// profile, and a figure quoting bodyweight needs to know it for that date,
// from weigh-ins or, for a recent set, from the profile.

import { useMemo } from "react";

import {
  getStandardForLiftDate,
  getStrengthRatingForE1RM,
  useAthleteBio,
} from "@/hooks/use-athlete-biodata";
import { bodyweightAt } from "@/lib/bodyweight";
import { formatDateToYmdLocal, getDaysBetweenYmd } from "@/lib/date-utils";
import { LIFT_TYPE_TO_PERCENTILE_KEY } from "@/lib/strength-circles/strength-score";
import { getLiftPercentiles } from "@/lib/strength-circles/universe-percentiles";
import { toKg, unitTypeFor } from "@/lib/weight-units";

// Only worth quoting when it flatters.
const MIN_PERCENTILE = 60;

// How long the bodyweight in someone's profile speaks for their past sets.
const PROFILE_BODYWEIGHT_DAYS = 365;

/**
 * @returns {{rateLift: Function|null, measureLift: Function}} Both take a set
 *   and its estimated max in the display unit. rateLift gives a strength level
 *   name, and is null without a profile. measureLift gives
 *   `{ percentile: number|null, bodyweightMultiple: number|null }`.
 *   The percentile is against the general population, of the same age, sex and
 *   size: the friends who see a shared card are not powerlifters.
 */
export function useRecapRatings() {
  const {
    age,
    sex,
    bodyWeight,
    bodyWeightIsDefault,
    bodyweightSeries,
    bioDataIsDefault,
    isMetric,
  } = useAthleteBio();

  return useMemo(() => {
    const unit = unitTypeFor(isMetric);
    const today = formatDateToYmdLocal(new Date());

    const rateLift = bioDataIsDefault
      ? null
      : (entry, e1rm) =>
          getStrengthRatingForE1RM(
            e1rm,
            getStandardForLiftDate(
              age,
              entry.date,
              bodyWeight,
              sex,
              entry.liftType,
              isMetric,
              bodyweightSeries,
            ),
          );

    const getBodyweightKg = (date) => {
      const recorded = bodyweightAt(bodyweightSeries, date, "kg");
      if (recorded) return recorded;
      const isRecent = getDaysBetweenYmd(date, today) < PROFILE_BODYWEIGHT_DAYS;
      return isRecent && !bodyWeightIsDefault ? toKg(bodyWeight, unit) : null;
    };

    const measureLift = (entry, e1rm) => {
      const bodyweightKg = getBodyweightKg(entry.date);
      if (!bodyweightKg) return { percentile: null, bodyweightMultiple: null };

      const yearsAgo =
        Number(today.slice(0, 4)) - Number(entry.date.slice(0, 4));
      const percentileKey = LIFT_TYPE_TO_PERCENTILE_KEY[entry.liftType];
      const percentiles =
        bioDataIsDefault || !percentileKey
          ? null
          : getLiftPercentiles(
              Math.max(0, age - yearsAgo),
              bodyweightKg,
              sex === "female" ? "female" : "male",
              percentileKey,
              toKg(e1rm, unit),
            );
      const percentile = percentiles?.["General Population"];
      return {
        percentile: percentile >= MIN_PERCENTILE ? percentile : null,
        // The weight on the bar, not the estimate: this one was really lifted.
        bodyweightMultiple: toKg(entry.weight, entry.unitType) / bodyweightKg,
      };
    };

    return { rateLift, measureLift };
  }, [
    age,
    sex,
    bodyWeight,
    bodyWeightIsDefault,
    bodyweightSeries,
    bioDataIsDefault,
    isMetric,
  ]);
}
