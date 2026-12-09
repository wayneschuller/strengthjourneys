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
 * @param {Object} [options]
 * @param {boolean} [options.beforeToday] Leave out everything logged today,
 *   so the summary stays word for word the same while today's session grows.
 *   The live line uses it: it gets today's sets in its own facts, and an
 *   unchanged summary is read from the model's prompt cache.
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
  { beforeToday = false } = {},
) {
  // Which days count: up to asOf, before today, or everything.
  const keep = asOf
    ? (date) => date <= asOf
    : beforeToday
      ? (date) => date < today
      : null;
  const refDay = asOf ?? today;
  const data = keep
    ? (parsedData ?? []).filter((entry) => keep(entry.date))
    : parsedData;
  const types = keep ? calculateLiftTypes(data) : liftTypes;
  const tops = keep
    ? processTopLiftsByTypeAndReps(data, types, `${refDay}T12:00:00`)
    : { topLiftsByTypeAndReps, topLiftsByTypeAndRepsLast12Months };
  return buildLiftingContext({
    parsedData: data,
    liftTypes: types,
    topLiftsByTypeAndReps: tops.topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months: tops.topLiftsByTypeAndRepsLast12Months,
    sessionTonnageLookup: keep
      ? processSessionTonnageLookup(data)
      : sessionTonnageLookup,
    meetDays: keep
      ? new Map([...(meetDays ?? new Map())].filter(([date]) => keep(date)))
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
          bodyweightSeries: keep
            ? bodyweightSeries?.filter((weighIn) => keep(weighIn.date))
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
