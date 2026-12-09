/**
 * Everything the SJ AI Coach's training summary is built from (see
 * buildCoachLiftingSummary in lib/ai/coach-lifting-summary.js): the lifting
 * data, the bio, and the AI chat's own settings for sharing the bio, height
 * and e1RM formula. Used by /log and the home dashboard's plan, so every
 * coach surface reads the same lifter.
 */

import { useMemo } from "react";
import { useReadLocalStorage } from "usehooks-ts";

import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

/**
 * @param {Object} args
 * @param {string} args.today The lifter's local date, YYYY-MM-DD.
 * @returns {Object} Inputs for buildCoachLiftingSummary.
 */
export function useCoachLiftingSummaryInputs({ today }) {
  const {
    parsedData,
    liftTypes,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    sessionTonnageLookup,
    meetDays,
  } = useUserLiftingData();
  const { isMetric, sex, bodyweightSeries, age, bodyWeight, standards } =
    useAthleteBio();
  const shareBioWithAi = useReadLocalStorage(
    LOCAL_STORAGE_KEYS.SHARE_BIO_DETAILS_AI,
    { initializeWithValue: false },
  );
  const athleteHeightCm = useReadLocalStorage(
    LOCAL_STORAGE_KEYS.ATHLETE_HEIGHT,
    { initializeWithValue: false },
  );
  const e1rmFormula =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
      initializeWithValue: false,
    }) ?? "Brzycki";

  return useMemo(
    () => ({
      parsedData,
      liftTypes,
      topLiftsByTypeAndReps,
      topLiftsByTypeAndRepsLast12Months,
      sessionTonnageLookup,
      meetDays,
      isMetric,
      sex,
      bodyweightSeries,
      age,
      bodyWeight,
      standards,
      shareBioWithAi,
      athleteHeightCm,
      e1rmFormula,
      today,
    }),
    [
      parsedData,
      liftTypes,
      topLiftsByTypeAndReps,
      topLiftsByTypeAndRepsLast12Months,
      sessionTonnageLookup,
      meetDays,
      isMetric,
      sex,
      bodyweightSeries,
      age,
      bodyWeight,
      standards,
      shareBioWithAi,
      athleteHeightCm,
      e1rmFormula,
      today,
    ],
  );
}
