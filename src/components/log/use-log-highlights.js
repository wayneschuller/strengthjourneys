// Resolve the log's headline and badges once per lift for its rows, coach and shares.
import { useMemo } from "react";
import { useReadLocalStorage } from "usehooks-ts";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { getSessionStrengthBadge } from "@/components/log/strength-bar";
import { findSessionBestSince, getStandoutBadgeText } from "@/lib/best-since";
import { getDisplayWeight } from "@/lib/processing-utils";

export function useLogHighlights(lifts, sessionDate, isMetric) {
  const context = useLogHighlightContext();
  return useMemo(
    () => computeLogHighlights(lifts, sessionDate, isMetric, context),
    [context, sessionDate, isMetric, lifts],
  );
}

/** The athlete facts the highlights read, for surfaces that span many days. */
export function useLogHighlightContext() {
  const { age, sex, bodyWeight, bodyweightSeries, standards } = useAthleteBio();
  const { parsedData, dataSource } = useUserLiftingData();
  const formula = useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
    initializeWithValue: false,
  });
  return useMemo(
    () => ({
      age,
      sex,
      bodyWeight,
      bodyweightSeries,
      standards,
      parsedData,
      dataSource,
      formula,
    }),
    [
      age,
      sex,
      bodyWeight,
      bodyweightSeries,
      standards,
      parsedData,
      dataSource,
      formula,
    ],
  );
}

/** One session's headline and badges per lift, as the log shows them. */
export function computeLogHighlights(
  lifts,
  sessionDate,
  isMetric,
  {
    age,
    sex,
    bodyWeight,
    bodyweightSeries,
    standards,
    parsedData,
    dataSource,
    formula,
  },
) {
  const showLevel =
    (isOwnData(dataSource) || dataSource === "demo") &&
    age &&
    bodyWeight &&
    Object.keys(standards ?? {}).length;
  return new Map(
    Object.entries(lifts).map(([liftType, sets]) => {
      const standouts = findSessionBestSince(
        parsedData,
        sets,
        liftType,
        sessionDate,
      ).map(
        (mark) =>
          mark && {
            ...mark,
            message: getStandoutBadgeText(mark, sessionDate),
          },
      );
      const level = showLevel
        ? getSessionStrengthBadge({
            age,
            sex,
            bodyWeight,
            bodyweightSeries,
            standards,
            liftType,
            workouts: sets.filter((set) => !set._pending),
            sessionDate,
            isMetric,
            formula,
          })
        : null;
      let top = null;
      let topValue = 0;
      for (const s of sets) {
        if (!(s.reps > 0) || !(s.weight > 0)) continue;
        const { value } = getDisplayWeight(s, isMetric);
        if (
          value > topValue ||
          (value === topValue && s.reps > (top?.reps ?? 0))
        ) {
          top = s;
          topValue = value;
        }
      }

      const topSetLabel = top
        ? `${top.reps}@${topValue}${getDisplayWeight(top, isMetric).unit}`
        : null;
      return [
        liftType,
        { standouts, level, top, topSetLabel, sessionTopWeight: topValue },
      ];
    }),
  );
}
