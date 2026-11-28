// The milestones for one recap year, rated with this athlete's own settings.
//
// The deck and the milestones card both need them: the deck to decide whether
// the card has anything to show, the card to show it. Sharing this hook means
// the two can never disagree.

import { useMemo } from "react";
import { useLocalStorage } from "usehooks-ts";

import { useRecapRatings } from "@/components/year-recap/use-recap-ratings";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { computeMilestonesForYear } from "@/lib/year-recap-milestones";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

/**
 * @param {number|string} year - The recap year.
 * @returns {Array} See computeMilestonesForYear.
 */
export function useRecapMilestones(year) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const { rateLift } = useRecapRatings();
  const [e1rmFormula] = useLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, "Brzycki", {
    initializeWithValue: false,
  });

  return useMemo(
    () =>
      computeMilestonesForYear(parsedData, year, {
        isMetric,
        e1rmFormula,
        rateLift,
      }),
    [parsedData, year, isMetric, e1rmFormula, rateLift],
  );
}
