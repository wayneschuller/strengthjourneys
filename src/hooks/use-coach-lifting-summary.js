// Chat, plans and live coaching share one selection. Older chat settings
// predate automatic requests and never authorize them on their own.
// A coach account that has never chosen starts with coaching on, except on a
// sheet it has just set up: there onboarding asks, and it stays off until a yes.
import { useMemo } from "react";
import { useReadLocalStorage } from "usehooks-ts";

import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useSavedCoachSharing } from "@/hooks/use-saved-coach-sharing";
import { useLogCoachAccess } from "@/hooks/use-log-coach-access";
import { coachSharing, defaultCoachChoices } from "@/lib/ai/coach-sharing";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

/**
 * The sharing choices in force for the sheet on screen, without the lifting
 * data, for places that only need to know whether coaching is on.
 */
export function useCoachSharing() {
  const { dataSource, sheetInfo } = useUserLiftingData();
  const hasCoach = useLogCoachAccess();
  const legacyBio = useReadLocalStorage(
    LOCAL_STORAGE_KEYS.SHARE_BIO_DETAILS_AI,
    { initializeWithValue: false },
  );
  // Save the switches together so automatic requests never see half a change.
  const [saved, saveSharing, hasNeverChosen] = useSavedCoachSharing();
  const sheetId = dataSource === "sheet" ? sheetInfo?.ssid : null;
  const questionSheet = useReadLocalStorage(
    LOCAL_STORAGE_KEYS.COACH_QUESTION_SHEET,
    { initializeWithValue: false },
  );
  const isUndecided = Boolean(hasCoach && hasNeverChosen && sheetId);
  const isCoachQuestionOpen = isUndecided && questionSheet === sheetId;
  const isDefaultOn = isUndecided && !isCoachQuestionOpen;
  const sharing = useMemo(
    () =>
      coachSharing(
        isDefaultOn ? defaultCoachChoices(sheetId, legacyBio) : saved,
        legacyBio,
        sheetId,
      ),
    [isDefaultOn, saved, legacyBio, sheetId],
  );
  return {
    sharing,
    saveSharing,
    sheetId,
    hasCoach,
    isCoachQuestionOpen,
  };
}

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
  const { sharing, saveSharing, sheetId } = useCoachSharing();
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
      athleteHeightCm,
      e1rmFormula,
      today,
    ],
  );
}
