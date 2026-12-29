/**
 * Provides athlete bio settings and strength-standard helpers across the app.
 * Bodyweight defaults must stay distinguishable from user-entered values
 * because several calculations should not infer intent from fallback bio data.
 */
import {
  useEffect,
  useState,
  useRef,
  useCallback,
  useContext,
  createContext,
} from "react";
import { useRouter } from "next/router";
import { differenceInCalendarYears } from "date-fns";
import {
  getStrengthRatingForE1RM,
  interpolateStandardKG,
  LiftingStandardsKG,
} from "@/lib/lifting-standards-kg";
import { estimateE1RM, estimateEntryE1RM } from "@/lib/estimate-e1rm";

import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import {
  convertWeight,
  LB_PER_KG,
  toKg,
  unitTypeFor,
} from "@/lib/weight-units";
import { bodyweightAt, getLatestWeighIn } from "@/lib/bodyweight";
import { useStateFromQueryOrLocalStorage } from "@/hooks/use-state-from-query-or-localStorage";
import { isOwnData, useUserLiftingData } from "@/hooks/use-userlift-data";

/** Emoji for each strength level, shared across UI */
export const STRENGTH_LEVEL_EMOJI = {
  "Physically Active": "🏃",
  Beginner: "🌱",
  Intermediate: "💪",
  Advanced: "🔥",
  Elite: "👑",
};

// Lives in lib so non-React code (the AI coach summary) can use it too;
// re-exported here for the existing imports.
export { getStrengthRatingForE1RM };

/**
 * Returns standards interpolated for the athlete's age at the time of a lift.
 * Use this when rating historical PRs: user's current age minus years since the
 * lift date gives the correct age for age-adjusted strength standards.
 *
 * @param {number} currentAge - Athlete's age as of today
 * @param {string} liftDate - Date of the lift (ISO string or parseable)
 * @param {number} bodyWeight - Body weight (kg or lb based on isMetric)
 * @param {string} sex - "male" or "female"
 * @param {string} liftType - e.g. "Back Squat"
 * @param {boolean} isMetric - Whether bodyWeight is in kg
 * @param {Array} [bodyweightSeries] - The lifter's weigh-ins (bodyweightSeries from
 *   useAthleteBio). When there are any, the lift is rated at what they weighed that day,
 *   interpolated between weigh-ins, and `bodyWeight` is only the fallback.
 * @returns {Object|null} Standard { beginner, intermediate, advanced, elite } or null
 */
export function getStandardForLiftDate(
  currentAge,
  liftDate,
  bodyWeight,
  sex,
  liftType,
  isMetric,
  bodyweightSeries = null,
) {
  if (!currentAge || !liftDate || !bodyWeight || !sex || !liftType) return null;
  const today = new Date();
  const date = new Date(liftDate);
  if (isNaN(date.getTime())) return null;
  const yearsAgo = differenceInCalendarYears(today, date);
  const ageAtLift = Math.max(0, currentAge - yearsAgo);
  const recordedKG = bodyweightSeries?.length
    ? bodyweightAt(bodyweightSeries, String(liftDate).slice(0, 10), "kg")
    : null;
  const bodyWeightKG =
    recordedKG ?? (isMetric ? bodyWeight : Math.round(bodyWeight / LB_PER_KG));
  const gender = sex === "female" ? "female" : "male";
  const standard = interpolateStandardKG(
    ageAtLift,
    bodyWeightKG,
    gender,
    liftType,
    LiftingStandardsKG,
  );
  if (!standard) return null;
  if (isMetric) return standard;
  return {
    physicallyActive: Math.round(standard.physicallyActive * LB_PER_KG),
    beginner: Math.round(standard.beginner * LB_PER_KG),
    intermediate: Math.round(standard.intermediate * LB_PER_KG),
    advanced: Math.round(standard.advanced * LB_PER_KG),
    elite: Math.round(standard.elite * LB_PER_KG),
  };
}

/**
 * From topLiftsByTypeAndReps format (array of rep-range arrays, best lift at [0]),
 * returns best e1RM, best raw weight, and strength rating. Used by StandardsSlider
 * and big-four-strength-standards-calculator.
 * When bioForDateRating is provided, uses age at the best lift's date for accurate rating.
 */
export function getTopLiftStats(
  topLifts,
  liftType,
  standards,
  e1rmFormula = "Brzycki",
  bioForDateRating = null,
) {
  let bestE1RM = 0;
  let bestWeight = 0;
  // Rep buckets can hold different units, so rank in kg and report the
  // winner's own number
  let bestE1RMKg = 0;
  let bestWeightKg = 0;
  let bestLiftDate = null;
  let bestWeightTuple = null;
  let bestE1RMTuple = null;
  if (Array.isArray(topLifts)) {
    for (let repsIdx = 0; repsIdx < topLifts.length; repsIdx++) {
      const topSet = topLifts[repsIdx]?.[0];
      if (!topSet) continue;
      const reps = repsIdx + 1;
      const weight = topSet.weight || 0;
      const e1rm = estimateE1RM(reps, weight, e1rmFormula);
      const weightKg = toKg(weight, topSet.unitType);
      const e1rmKg = toKg(e1rm, topSet.unitType);
      if (weightKg > bestWeightKg) {
        bestWeightKg = weightKg;
        bestWeight = weight;
        bestWeightTuple = {
          weight,
          reps,
          date: topSet.date || null,
        };
      }
      if (e1rmKg > bestE1RMKg) {
        bestE1RMKg = e1rmKg;
        bestE1RM = e1rm;
        bestLiftDate = topSet.date || null;
        bestE1RMTuple = { weight, reps, date: topSet.date || null, e1rm };
      }
    }
  }
  let standard = standards?.[liftType];
  if (
    bioForDateRating &&
    bestLiftDate &&
    bioForDateRating.age &&
    bioForDateRating.bodyWeight != null &&
    bioForDateRating.sex != null
  ) {
    standard = getStandardForLiftDate(
      bioForDateRating.age,
      bestLiftDate,
      bioForDateRating.bodyWeight,
      bioForDateRating.sex,
      liftType,
      bioForDateRating.isMetric ?? false,
      bioForDateRating.bodyweightSeries,
    );
  }
  const strengthRating =
    standard && bestE1RM > 0
      ? getStrengthRatingForE1RM(bestE1RM, standard)
      : null;
  return {
    bestE1RM,
    bestWeight,
    strengthRating,
    bestWeightTuple,
    bestE1RMTuple,
  };
}

/**
 * Finds the highest e1RM across workout sets and returns the corresponding
 * strength rating and best e1RM. Handles drop sets where an earlier set may beat the last.
 * `standards` and the returned bestE1RM are in the display unit `isMetric` names;
 * the sets may be logged in either unit.
 * Returns { rating, bestE1RM } or null.
 */
export function getStrengthLevelForWorkouts(
  workouts,
  liftType,
  standards,
  e1rmFormula = "Brzycki",
  isMetric = false,
) {
  const standard = standards?.[liftType];
  if (!standard || !workouts?.length) return null;

  // The standards are in the lifter's display unit, so each set is estimated
  // in that unit too, whatever unit it was logged in.
  const displayUnit = unitTypeFor(isMetric);
  let bestE1RM = 0;
  for (const lift of workouts) {
    if ((lift.reps ?? 0) === 0) continue;
    const e1rm = estimateEntryE1RM(lift, e1rmFormula, displayUnit);
    if (e1rm > bestE1RM) bestE1RM = e1rm;
  }
  if (bestE1RM === 0) return null;

  const rating = getStrengthRatingForE1RM(bestE1RM, standard);
  return { rating, bestE1RM };
}

// -----------------------------------------------------------------------------
// Shared context so athlete biodata can be edited in one place (e.g. nav)
// and used across the app (calculators, analyzers, etc.).
// -----------------------------------------------------------------------------

const AthleteBioContext = createContext(null);

export const AthleteBioProvider = ({ children }) => {
  // Global shared state for age/sex/bodyWeight/isMetric/liftType.
  // We seed from query/localStorage once, then keep everything in sync via context.
  // URL syncing for specific pages (like calculators) can be handled separately.
  // Import parsedData here so we can auto-initialize isMetric from the user's data.
  // AthleteBioProvider is nested inside UserLiftingDataProvider so this hook call is valid.
  const { parsedData, dataSource, bodyweightSeries } = useUserLiftingData();
  const value = useAthleteBioData(false, {
    parsedData,
    dataSource,
    bodyweightSeries,
  });
  return (
    <AthleteBioContext.Provider value={value}>
      {children}
    </AthleteBioContext.Provider>
  );
};

export const useAthleteBio = (options = {}) => {
  const { modifyURLQuery = false, isAdvancedAnalysis = true } = options;
  const ctx = useContext(AthleteBioContext);
  const router = useRouter();
  const syncAdvancedParams = modifyURLQuery && isAdvancedAnalysis;
  const hasAdvancedInteractedRef = useRef(false);

  if (!ctx) {
    throw new Error(
      "useAthleteBio must be used within an AthleteBioProvider (see _app.js).",
    );
  }

  const setAge = useCallback(
    (value) => {
      hasAdvancedInteractedRef.current = true;
      ctx.setAge(value);
    },
    [ctx],
  );
  const setSex = useCallback(
    (value) => {
      hasAdvancedInteractedRef.current = true;
      ctx.setSex(value);
    },
    [ctx],
  );
  const setBodyWeight = useCallback(
    (value) => {
      hasAdvancedInteractedRef.current = true;
      ctx.setBodyWeight(value);
    },
    [ctx],
  );
  const setLiftType = useCallback(
    (value) => {
      hasAdvancedInteractedRef.current = true;
      ctx.setLiftType(value);
    },
    [ctx],
  );
  const setIsMetric = useCallback(
    (value) => {
      hasAdvancedInteractedRef.current = true;
      // Mark explicit user preference so auto-init from data doesn't override it later
      if (typeof window !== "undefined") {
        localStorage.setItem(LOCAL_STORAGE_KEYS.UNIT_PREFERENCE_SET, "1");
      }
      ctx.setIsMetric(value);
    },
    [ctx],
  );
  const toggleIsMetric = useCallback(
    (value) => {
      hasAdvancedInteractedRef.current = true;
      ctx.toggleIsMetric(value);
    },
    [ctx],
  );

  useEffect(() => {
    if (
      !syncAdvancedParams ||
      !hasAdvancedInteractedRef.current ||
      !router.isReady
    )
      return;

    router.replace(
      {
        pathname: router.pathname,
        query: {
          ...router.query,
          // Only write bio params when personalised — don't pollute URLs with defaults.
          // Existing shared links that already carry bio params are honoured on read.
          ...(ctx.bioDataIsDefault
            ? {}
            : {
                [LOCAL_STORAGE_KEYS.ATHLETE_AGE]: JSON.stringify(ctx.age),
                [LOCAL_STORAGE_KEYS.ATHLETE_SEX]: JSON.stringify(ctx.sex),
                [LOCAL_STORAGE_KEYS.ATHLETE_BODY_WEIGHT]: JSON.stringify(
                  ctx.bodyWeight,
                ),
              }),
          [LOCAL_STORAGE_KEYS.ATHLETE_LIFT_TYPE]: JSON.stringify(ctx.liftType),
          [LOCAL_STORAGE_KEYS.CALC_IS_METRIC]: JSON.stringify(ctx.isMetric),
        },
      },
      undefined,
      { shallow: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- router excluded to prevent infinite loop
  }, [
    ctx.age,
    ctx.sex,
    ctx.bodyWeight,
    ctx.liftType,
    ctx.isMetric,
    ctx.bioDataIsDefault,
    syncAdvancedParams,
    router.isReady,
  ]);

  return {
    ...ctx,
    setAge,
    setSex,
    setBodyWeight,
    setLiftType,
    setIsMetric,
    toggleIsMetric,
  };
};

// A custom hook to get and store the athlete provided bio data in localStorage
// Also provide some custom strength levels for the main lifts based on this bio data.
// modifyURLQuery controls whether query parameters are updated (defaults to false)
// options.isAdvancedAnalysis: when false (e.g. calculator with advanced off), age/sex/bodyWeight/liftType
// are not synced to URL. When true or undefined, they sync together so shared URLs are complete.
// options.parsedData + options.dataSource: when the data is the lifter's own (their sheet or an
//   imported file, never the demo), isMetric follows the majority unit in it until the lifter
//   chooses a unit themselves.
export const useAthleteBioData = (modifyURLQuery = false, options = {}) => {
  const router = useRouter();
  const {
    isAdvancedAnalysis = true,
    parsedData = null,
    dataSource = null,
    bodyweightSeries = null,
  } = options;
  const syncAdvancedParams = modifyURLQuery && isAdvancedAnalysis;
  // Gate URL sync: only after user changes a value, never on initial load (avoids polluting shared links)
  const hasAdvancedInteractedRef = useRef(false);

  // Advanced params: syncQuery=false here; we sync all four together in the effect below
  const [age, setAgeBase, ageIsDefault, , ageIsInitialized] =
    useStateFromQueryOrLocalStorage(LOCAL_STORAGE_KEYS.ATHLETE_AGE, 30, false);
  const [isMetric, setIsMetric, , , isMetricIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.CALC_IS_METRIC,
      false,
      modifyURLQuery,
    );
  const [sex, setSexBase, sexIsDefault, setSexSilent, sexIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.ATHLETE_SEX,
      "male",
      false,
    );
  const [
    bodyWeight,
    setBodyWeightBase,
    bodyWeightIsDefault,
    setBodyWeightSilent,
    bodyWeightIsInitialized,
  ] = useStateFromQueryOrLocalStorage(
    LOCAL_STORAGE_KEYS.ATHLETE_BODY_WEIGHT,
    200,
    false,
  );

  // True when all bio fields are still at their defaults — user has never personalised.
  // Used to prompt the user for bio data in the navbar, calculator strength levels, and hero card.
  const bioDataIsDefault = ageIsDefault && sexIsDefault && bodyWeightIsDefault;
  // True once localStorage has been read for all three bio fields (avoids hydration races).
  const bioDataIsInitialized =
    ageIsInitialized && sexIsInitialized && bodyWeightIsInitialized;
  const [liftType, setLiftTypeBase] = useStateFromQueryOrLocalStorage(
    LOCAL_STORAGE_KEYS.ATHLETE_LIFT_TYPE,
    "Back Squat",
    false,
  );

  // Wrappers mark "user interacted" so the sync effect knows it's safe to write to URL
  const setAge = useCallback(
    (v) => {
      hasAdvancedInteractedRef.current = true;
      setAgeBase(v);
    },
    [setAgeBase],
  );
  const setSex = useCallback(
    (v) => {
      hasAdvancedInteractedRef.current = true;
      setSexBase(v);
    },
    [setSexBase],
  );
  const setBodyWeight = useCallback(
    (v) => {
      hasAdvancedInteractedRef.current = true;
      setBodyWeightBase(v);
    },
    [setBodyWeightBase],
  );
  const setLiftType = useCallback(
    (v) => {
      hasAdvancedInteractedRef.current = true;
      setLiftTypeBase(v);
    },
    [setLiftTypeBase],
  );

  // Sync all advanced params together when any change. Keeps shared URLs complete (age without
  // bodyweight etc. would be meaningless). Include unit type so bodyWeight is interpretable (kg vs lb).
  // Only runs after user interaction, never on load.
  // Bio params (age/sex/bodyWeight) are omitted when still at defaults so we don't pollute shared
  // URLs. Existing shared links with bio params in them are still honoured on read (handled by
  // useStateFromQueryOrLocalStorage, which sets isDefault=false when a URL param is present).
  useEffect(() => {
    if (
      !syncAdvancedParams ||
      !hasAdvancedInteractedRef.current ||
      !router.isReady
    )
      return;

    router.replace(
      {
        pathname: router.pathname,
        query: {
          ...router.query,
          ...(bioDataIsDefault
            ? {}
            : {
                [LOCAL_STORAGE_KEYS.ATHLETE_AGE]: JSON.stringify(age),
                [LOCAL_STORAGE_KEYS.ATHLETE_SEX]: JSON.stringify(sex),
                [LOCAL_STORAGE_KEYS.ATHLETE_BODY_WEIGHT]:
                  JSON.stringify(bodyWeight),
              }),
          [LOCAL_STORAGE_KEYS.ATHLETE_LIFT_TYPE]: JSON.stringify(liftType),
          [LOCAL_STORAGE_KEYS.CALC_IS_METRIC]: JSON.stringify(isMetric),
        },
      },
      undefined,
      { shallow: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- router excluded to prevent infinite loop
  }, [
    age,
    sex,
    bodyWeight,
    liftType,
    isMetric,
    syncAdvancedParams,
    router.isReady,
    bioDataIsDefault,
  ]);

  const [standards, setStandards] = useState({});

  // FIXME: It may be better to convert the standards to lb in the component rather than in the state

  useEffect(() => {
    const bodyWeightKG = isMetric
      ? bodyWeight
      : Math.round(bodyWeight / LB_PER_KG);

    const uniqueLiftNames = Array.from(
      new Set(LiftingStandardsKG.map((item) => item.liftType)),
    );
    const newStandards = {};

    uniqueLiftNames.forEach((liftType) => {
      const standard = interpolateStandardKG(
        age,
        bodyWeightKG,
        sex,
        liftType,
        LiftingStandardsKG,
      );

      if (isMetric) {
        newStandards[liftType] = standard || {};
      } else {
        newStandards[liftType] = {
          physicallyActive: Math.round(standard?.physicallyActive * LB_PER_KG),
          beginner: Math.round(standard?.beginner * LB_PER_KG),
          intermediate: Math.round(standard?.intermediate * LB_PER_KG),
          advanced: Math.round(standard?.advanced * LB_PER_KG),
          elite: Math.round(standard?.elite * LB_PER_KG),
        };
      }
    });

    setStandards(newStandards);
  }, [age, sex, bodyWeight, isMetric]);

  // Follow the majority unit in the lifter's own data until they choose one.
  //
  // WHY: new users land with isMetric=false (lb) by default because most of
  // our audience is American. A kg lifter should not have to find a toggle
  // before their numbers make sense, least of all on the import preview, the
  // first screen that shows them their own history. If their data is mostly
  // kg, every chart, PR and total reads in kg from the start.
  //
  // Priority chain (highest wins):
  //   1. URL query param (calcIsMetric=true/false) always wins. Shared links from
  //      calculator pages bring their own unit; the recipient should see what was shared.
  //      useStateFromQueryOrLocalStorage already applied it to isMetric before this
  //      effect runs, so here we only record it as a choice.
  //   2. SJ_unitPreferenceSet === "1": the lifter chose a unit (a toggle,
  //      setIsMetric(), or a URL param visit). Never overridden.
  //   3. Majority unit of their own data: a linked sheet, read once per visit,
  //      or an imported file, read afresh for every file. Recorded as "data"
  //      so a later file in another unit can still be followed.
  //   4. false (lb): no data, or the demo. The demo is our data, not theirs,
  //      and must not settle the question before they import anything.
  //
  // The chosen unit is written to localStorage either way, so it holds on
  // every page and on the next visit.
  const lastUnitDetectionRef = useRef(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!router.isReady) return;

    // 1. URL query param always wins (highest priority).
    if (router.query[LOCAL_STORAGE_KEYS.CALC_IS_METRIC] !== undefined) {
      localStorage.setItem(LOCAL_STORAGE_KEYS.UNIT_PREFERENCE_SET, "1");
      return;
    }

    // 2. The lifter has made an explicit choice. Respect it, nothing to do.
    if (localStorage.getItem(LOCAL_STORAGE_KEYS.UNIT_PREFERENCE_SET) === "1") {
      return;
    }

    // 3. Their own data decides. Wait for the stored unit and bodyweight to
    //    load first, or a kg lifter's saved bodyweight would be converted
    //    from the lb default a second time.
    if (!isMetricIsInitialized || !bodyWeightIsInitialized) return;
    if (!isOwnData(dataSource) || !parsedData?.length) return;
    const detectionKey = dataSource === "import" ? parsedData : "sheet";
    if (lastUnitDetectionRef.current === detectionKey) return;
    lastUnitDetectionRef.current = detectionKey;

    let kgCount = 0;
    let lbCount = 0;
    parsedData.forEach((lift) => {
      if (lift.unitType === "kg") kgCount++;
      else lbCount++;
    });

    // A tie tells us nothing, so the unit stays as it is.
    const dataIsMetric = kgCount === lbCount ? isMetric : kgCount > lbCount;
    if (dataIsMetric !== isMetric) {
      // Carry the bodyweight across as the unit toggle does, so the 200lb
      // default does not become a 200kg athlete with a crushed ranking.
      setBodyWeightSilent(
        dataIsMetric
          ? Math.round(bodyWeight / LB_PER_KG)
          : Math.round(bodyWeight * LB_PER_KG),
      );
    }
    setIsMetric(dataIsMetric);
    localStorage.setItem(LOCAL_STORAGE_KEYS.UNIT_PREFERENCE_SET, "data");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- router object excluded to prevent infinite loop; isMetric and bodyWeight are read once per detection, not tracked
  }, [
    parsedData,
    dataSource,
    router.isReady,
    router.query,
    isMetricIsInitialized,
    bodyWeightIsInitialized,
  ]);

  // The newest weigh-in in the lifter's sheet, in the unit the app shows.
  //
  // Bodyweight follows it: each time a new weigh-in appears, bodyWeight is
  // set from it once, so every calculator, current rating and the AI coach
  // start from what they last weighed. Between weigh-ins the lifter can drag
  // a slider to try a what-if weight, and nothing here snaps it back; the
  // bodyweight controls offer a way back to the recorded weight instead (see
  // RecordedBodyweightButton). Past ratings never use bodyWeight at all when
  // there are weigh-ins: they read the series for the lift's own date.
  const latestWeighIn = getLatestWeighIn(bodyweightSeries);
  const recordedBodyWeight = latestWeighIn
    ? Math.round(
        convertWeight(latestWeighIn.kg, "kg", unitTypeFor(isMetric)) * 10,
      ) / 10
    : null;
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!latestWeighIn || dataSource !== "sheet") return;
    if (!isMetricIsInitialized || !bodyWeightIsInitialized) return;
    const marker = `${latestWeighIn.date}|${latestWeighIn.kg.toFixed(2)}`;
    let synced = null;
    try {
      synced = localStorage.getItem(
        LOCAL_STORAGE_KEYS.ATHLETE_BODY_WEIGHT_SYNCED_WEIGH_IN,
      );
    } catch {
      return;
    }
    if (synced === marker) return;
    setBodyWeightBase(
      Math.round(convertWeight(latestWeighIn.kg, "kg", unitTypeFor(isMetric))),
    );
    try {
      localStorage.setItem(
        LOCAL_STORAGE_KEYS.ATHLETE_BODY_WEIGHT_SYNCED_WEIGH_IN,
        marker,
      );
    } catch {
      // Without storage it is set again on the next load, which is harmless.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isMetric is read when a new weigh-in lands, not tracked
  }, [
    latestWeighIn,
    dataSource,
    isMetricIsInitialized,
    bodyWeightIsInitialized,
    setBodyWeightBase,
  ]);

  // Helper function - if user toggles unit type, update isMetric and bodyweight state
  const toggleIsMetric = (isMetric) => {
    // Mark that the user has consciously chosen their unit preference
    if (typeof window !== "undefined") {
      localStorage.setItem(LOCAL_STORAGE_KEYS.UNIT_PREFERENCE_SET, "1");
    }

    let newBodyWeight;

    if (!isMetric) {
      // Going from kg to lb
      newBodyWeight = Math.round(bodyWeight * LB_PER_KG);
      setIsMetric(false);
    } else {
      // Going from lb to kg
      newBodyWeight = Math.round(bodyWeight / LB_PER_KG);
      setIsMetric(true);
    }

    // Delay setting bodyWeight state by 100ms
    // This hack allows the query params to update the above isMetric value before we update other values
    // We have race conditions with router updates and useEffects - please don't judge me, this works
    // Use the silent setter: unit conversion must not flip bodyWeightIsDefault — only the user
    // explicitly entering their weight should do that. If the weight was already user-set
    // (bodyWeightIsDefault = false), the persistence effect still writes the converted value.
    setTimeout(() => {
      setBodyWeightSilent(newBodyWeight);
    }, 100); // Adjust delay as needed
  };

  // Show a guess at the athlete's sex and bodyweight (see
  // lib/import/guess-athlete-bio.js) without recording it as theirs. The
  // silent setters leave bioDataIsDefault true and write nothing to
  // localStorage, so the rest of the app still knows they have never said,
  // until they edit or confirm it through the ordinary setters.
  const applyBioGuess = useCallback(
    ({ sex: guessedSex, bodyWeight: guessedBodyWeight }) => {
      if (guessedSex) setSexSilent(guessedSex);
      if (guessedBodyWeight) setBodyWeightSilent(guessedBodyWeight);
    },
    [setSexSilent, setBodyWeightSilent],
  );

  return {
    age,
    setAge,
    ageIsDefault,
    applyBioGuess,
    isMetric,
    setIsMetric,
    sex,
    sexIsDefault,
    setSex,
    bodyWeight,
    bodyWeightIsDefault,
    setBodyWeight,
    bodyweightSeries,
    recordedBodyWeight,
    latestWeighIn,
    bioDataIsDefault,
    bioDataIsInitialized,
    standards,
    toggleIsMetric,
    liftType,
    setLiftType,
  };
};
