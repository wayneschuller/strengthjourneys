/**
 * When an athlete's next session usually falls, from their own rhythm. Used
 * once they have trained today, so the dashboard can point at a good day to
 * lift again instead of offering more lifts, and handed to the AI coach as a
 * plain fact.
 *
 * Weekdays first: most athletes train on set days (Monday, Wednesday,
 * Friday), and a gap count alone misreads that. Mon to Wed is two days, Fri
 * to Mon three, so the typical gap says "three" just as often and lands on
 * Thursday. Their usual days over the last eight weeks decide, with the
 * typical gap as the fallback for an athlete without set days.
 */

import { getDaysBetweenYmd, shiftYmd } from "@/lib/date-utils";

const LOOKBACK_DAYS = 56;
const DEFAULT_REST_DAYS = 2;
const MAX_REST_DAYS = 4;
const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function recentDates(sessionDates, today) {
  const cutoff = shiftYmd(today, -LOOKBACK_DAYS);
  return [...new Set(sessionDates ?? [])]
    .filter((date) => date >= cutoff && date <= today)
    .sort();
}

function weekdayOf(ymd) {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay();
}

/**
 * The weekdays they usually train on in the last eight weeks: each one used
 * at least twice and at least half as often as their most used day. Empty
 * when there are too few sessions to tell.
 *
 * @param {string[]} sessionDates YYYY-MM-DD, any order, repeats allowed.
 * @param {string} today YYYY-MM-DD.
 * @returns {number[]} Weekday numbers, Sunday 0, in week order.
 */
export function getUsualTrainingWeekdays(sessionDates, today) {
  const dates = recentDates(sessionDates, today);
  if (dates.length < 4) return [];
  const counts = new Array(7).fill(0);
  for (const date of dates) counts[weekdayOf(date)]++;
  const most = Math.max(...counts);
  return counts
    .map((count, weekday) => ({ count, weekday }))
    .filter(({ count }) => count >= 2 && count >= most / 2)
    .map(({ weekday }) => weekday);
}

/**
 * The median number of days between training days in the last eight weeks,
 * up to today. Two by default, when there are too few sessions to tell.
 *
 * @param {string[]} sessionDates
 * @param {string} today YYYY-MM-DD.
 * @returns {number} Between 1 and 4.
 */
export function getTypicalRestDays(sessionDates, today) {
  const dates = recentDates(sessionDates, today);
  const gaps = [];
  for (let i = 1; i < dates.length; i++) {
    gaps.push(getDaysBetweenYmd(dates[i - 1], dates[i]));
  }
  if (gaps.length < 3) return DEFAULT_REST_DAYS;
  gaps.sort((a, b) => a - b);
  const middle = Math.floor(gaps.length / 2);
  const median =
    gaps.length % 2 ? gaps[middle] : (gaps[middle - 1] + gaps[middle]) / 2;
  return Math.min(MAX_REST_DAYS, Math.max(1, Math.round(median)));
}

// At least a quarter of their recent gaps are a single day.
function trainsBackToBack(sessionDates, today) {
  const dates = recentDates(sessionDates, today);
  let single = 0;
  for (let i = 1; i < dates.length; i++) {
    if (getDaysBetweenYmd(dates[i - 1], dates[i]) === 1) single++;
  }
  return dates.length > 1 && single >= (dates.length - 1) / 4;
}

/**
 * The day after today's session that fits the athlete's rhythm: their next
 * usual training weekday after a rest day (unless they often train on
 * consecutive days), or else today plus their typical gap.
 *
 * @param {string[]} sessionDates
 * @param {string} today YYYY-MM-DD, a day they trained.
 * @returns {{ date: string, days: number, label: string, usualWeekdays: string[] }}
 *   label is "tomorrow" or a weekday such as "Wednesday"; usualWeekdays
 *   names their set days ("Monday", ...), empty when they have none.
 */
export function getSuggestedNextSession(sessionDates, today) {
  const usual = getUsualTrainingWeekdays(sessionDates, today);
  let days = null;
  if (usual.length) {
    // A rest day first, unless back-to-back days are common for them.
    const first = trainsBackToBack(sessionDates, today) ? 1 : 2;
    for (let ahead = first; ahead <= 7; ahead++) {
      if (usual.includes(weekdayOf(shiftYmd(today, ahead)))) {
        days = ahead;
        break;
      }
    }
  }
  days ??= getTypicalRestDays(sessionDates, today);
  const date = shiftYmd(today, days);
  return {
    date,
    days,
    label: days === 1 ? "tomorrow" : WEEKDAYS[weekdayOf(date)],
    usualWeekdays: usual.map((weekday) => WEEKDAYS[weekday]),
  };
}

/**
 * How today sits in the athlete's week, for planning a day they have not
 * trained yet: their usual training days, whether today is one, and the
 * next one from today on. Null when they have no set days.
 *
 * @param {string[]} sessionDates Training days before today.
 * @param {string} today YYYY-MM-DD.
 * @returns {{ usualWeekdays: string[], isUsualDay: boolean, nextUsualDate: string } | null}
 */
export function getTrainingDayFit(sessionDates, today) {
  const usual = getUsualTrainingWeekdays(sessionDates, today);
  if (!usual.length) return null;
  let nextUsualDate = today;
  for (let ahead = 0; ahead <= 7; ahead++) {
    const date = shiftYmd(today, ahead);
    if (usual.includes(weekdayOf(date))) {
      nextUsualDate = date;
      break;
    }
  }
  return {
    usualWeekdays: usual.map((weekday) => WEEKDAYS[weekday]),
    isUsualDay: nextUsualDate === today,
    nextUsualDate,
  };
}
