// Chat, plans and live coaching share one selection. Older chat settings
// predate automatic requests and never authorize them on their own.
import { useMemo } from "react";
import { useLocalStorage, useReadLocalStorage } from "usehooks-ts";

import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { coachSharing } from "@/lib/ai/coach-sharing";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

/**
 * @param {Object} args
 * @param {string} args.today The lifter's local date, YYYY-MM-DD.
 * @returns {Object} Inputs for buildCoachLiftingSummary.
 */
export function useCoachLiftingSummaryInputs({ today }) {
  const {
    dataSource,
    sheetInfo,
    parsedData,
    liftTypes,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    sessionTonnageLookup,
    meetDays,
  } = useUserLiftingData();
  const { isMetric, sex, bodyweightSeries, age, bodyWeight, standards } =
    useAthleteBio();
  const legacyBio = useReadLocalStorage(
    LOCAL_STORAGE_KEYS.SHARE_BIO_DETAILS_AI,
    { initializeWithValue: false },
  );
  // Save the switches together so automatic requests never see half a change.
  const [saved, saveSharing] = useLocalStorage(
    LOCAL_STORAGE_KEYS.USER_LIFTING_METADATA,
    null,
    { initializeWithValue: false },
  );
  const sheetId = dataSource === "sheet" ? sheetInfo?.ssid : null;
  const sharing = useMemo(
    () => coachSharing(saved, legacyBio, sheetId),
    [saved, legacyBio, sheetId],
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
      sharing,
      saveSharing,
      sheetId,
      hasSavedSharing: saved != null || legacyBio != null,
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
      sharing,
      saveSharing,
      sheetId,
      saved,
      legacyBio,
      athleteHeightCm,
      e1rmFormula,
      today,
    ],
  );
}
