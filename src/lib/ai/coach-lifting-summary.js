/**
 * The whole training summary the SJ AI Coach reads, as the AI chat builds it:
 * records, training load, frequency, consistency, session data, meets and
 * session notes, plus the bio only if the lifter shares it with the AI chat.
 *
 * Inputs come from useCoachLiftingSummaryInputs. Given an old session's date,
 * the summary is built as it stood that day: nothing after it, records and
 * the 12-month window to that date. A surface that only sometimes asks the
 * coach (the home dashboard) imports this module on demand.
 */

import { buildLiftingContext } from "@/lib/ai/lifting-context";
import { getSheetSessionNotes } from "@/lib/import/parsers/strength-journeys-parser";
import {
  calculateLiftTypes,
  processSessionTonnageLookup,
  processTopLiftsByTypeAndReps,
} from "@/lib/processing-utils";
import { groupSessionNotesByDate } from "@/lib/session-notes";

/**
 * @param {Object} inputs From useCoachLiftingSummaryInputs.
 * @param {string|null} [asOf] YYYY-MM-DD to build the summary as of that day.
 * @returns {string}
 */
export function buildCoachLiftingSummary(
  {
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
  },
  asOf = null,
) {
  const data = asOf
    ? (parsedData ?? []).filter((entry) => entry.date <= asOf)
    : parsedData;
  const types = asOf ? calculateLiftTypes(data) : liftTypes;
  const tops = asOf
    ? processTopLiftsByTypeAndReps(data, types, `${asOf}T12:00:00`)
    : { topLiftsByTypeAndReps, topLiftsByTypeAndRepsLast12Months };
  return buildLiftingContext({
    parsedData: data,
    liftTypes: types,
    topLiftsByTypeAndReps: tops.topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months: tops.topLiftsByTypeAndRepsLast12Months,
    sessionTonnageLookup: asOf
      ? processSessionTonnageLookup(data)
      : sessionTonnageLookup,
    meetDays: asOf
      ? new Map([...(meetDays ?? new Map())].filter(([date]) => date <= asOf))
      : meetDays,
    options: {
      all: true,
      records: true,
      trainingLoad: true,
      frequency: true,
      consistency: true,
      sessionData: true,
    },
    bio: shareBioWithAi
      ? {
          age,
          sex,
          bodyWeight,
          heightCm: athleteHeightCm ?? 170,
          bodyweightSeries: asOf
            ? bodyweightSeries?.filter((weighIn) => weighIn.date <= asOf)
            : bodyweightSeries,
        }
      : null,
    isMetric,
    standards,
    e1rmFormula,
    sessionNotesByDate: groupSessionNotesByDate(getSheetSessionNotes(data)),
    today: asOf ?? today,
  });
}
