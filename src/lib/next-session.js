/**
 * When an athlete's next session usually falls, from their own rhythm: the
 * typical gap between their recent training days. Used once they have
 * trained today, so the dashboard can point at a good day to lift again
 * instead of offering more lifts, and handed to the AI coach as a plain fact.
 */

import { getDaysBetweenYmd, shiftYmd } from "@/lib/date-utils";

const LOOKBACK_DAYS = 56;
const DEFAULT_REST_DAYS = 2;
const MAX_REST_DAYS = 4;

/**
 * The median number of days between training days in the last eight weeks,
 * up to today. Two by default, when there are too few sessions to tell.
 *
 * @param {string[]} sessionDates YYYY-MM-DD, any order, repeats allowed.
 * @param {string} today YYYY-MM-DD.
 * @returns {number} Between 1 and 4.
 */
export function getTypicalRestDays(sessionDates, today) {
  const cutoff = shiftYmd(today, -LOOKBACK_DAYS);
  const dates = [...new Set(sessionDates ?? [])]
    .filter((date) => date >= cutoff && date <= today)
    .sort();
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

/**
 * The day after today's session that fits the athlete's rhythm.
 *
 * @param {string[]} sessionDates
 * @param {string} today YYYY-MM-DD, a day they trained.
 * @returns {{ date: string, days: number, label: string }} label is
 *   "tomorrow" or a weekday such as "Wednesday".
 */
export function getSuggestedNextSession(sessionDates, today) {
  const days = getTypicalRestDays(sessionDates, today);
  const date = shiftYmd(today, days);
  const label =
    days === 1
      ? "tomorrow"
      : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
          weekday: "long",
          timeZone: "UTC",
        });
  return { date, days, label };
}
