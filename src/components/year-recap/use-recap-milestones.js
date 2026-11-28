// The milestones for one recap year, rated with this athlete's own settings.
//
// The deck and the milestones card both need them: the deck to decide whether
// the card has anything to show, the card to show it. Sharing this hook means
// the two can never disagree.

import { useMemo } from "react";
import { useLocalStorage } from "usehooks-ts";

import { useUserLiftingData } from "@/hooks/use-userlift-data";
import {
  getStandardForLiftDate,
  getStrengthRatingForE1RM,
  useAthleteBio,
} from "@/hooks/use-athlete-biodata";
import { computeMilestonesForYear } from "@/lib/year-recap-milestones";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

/**
 * @param {number|string} year - The recap year.
 * @returns {Array} See computeMilestonesForYear.
 */
export function useRecapMilestones(year) {
  const { parsedData } = useUserLiftingData();
  const { age, sex, bodyWeight, bodyweightSeries, bioDataIsDefault, isMetric } =
    useAthleteBio();
  const [e1rmFormula] = useLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, "Brzycki", {
    initializeWithValue: false,
  });

  return useMemo(() => {
    // A strength level worked out from placeholder settings would be made up.
    // Otherwise each lift is rated at the age and bodyweight of its own day.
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
    return computeMilestonesForYear(parsedData, year, {
      isMetric,
      e1rmFormula,
      rateLift,
    });
  }, [
    parsedData,
    year,
    isMetric,
    e1rmFormula,
    age,
    sex,
    bodyWeight,
    bodyweightSeries,
    bioDataIsDefault,
  ]);
}
