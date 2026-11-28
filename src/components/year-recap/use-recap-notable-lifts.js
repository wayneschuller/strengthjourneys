// The notable lifts for one recap year. Shared by the deck, which leaves the
// card out when there are none, and the card itself, so the two agree.

import { useMemo } from "react";
import { useLocalStorage } from "usehooks-ts";

import { useRecapRatings } from "@/components/year-recap/use-recap-ratings";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { computeNotableLiftsForYear } from "@/lib/year-recap-notable-lifts";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

/**
 * @param {number|string} year - The recap year.
 * @returns {Array} See computeNotableLiftsForYear.
 */
export function useRecapNotableLifts(year) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const { rateLift, measureLift } = useRecapRatings();
  const [e1rmFormula] = useLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, "Brzycki", {
    initializeWithValue: false,
  });

  return useMemo(
    () =>
      computeNotableLiftsForYear(parsedData, year, {
        isMetric,
        e1rmFormula,
        rateLift,
        measureLift,
      }),
    [parsedData, year, isMetric, e1rmFormula, rateLift, measureLift],
  );
}
