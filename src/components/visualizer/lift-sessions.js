/**
 * One lift's sessions, set by set, and how many it takes before a progress
 * guide leads with them. Kept apart from FirstSessionsCard so a page can count
 * sessions without loading the card.
 */
import { isMissedSet } from "@/lib/missed-sets";
import { getDisplayWeight } from "@/lib/processing-utils";
import { isRememberedBest } from "@/lib/remembered-bests";

/** Two points only join up. Three begin to show where a lift is going. */
export const SESSIONS_FOR_CHART = 3;

/** Until then, how to do the lift is worth more than their numbers on it. */
export const SESSIONS_TO_LEAD_WITH_DATA = 6;

/**
 * @returns {Array<{ date: string, sets: Array<{ reps: number, weight: number }> }>}
 *   Oldest first, sets in the order they were done. A best typed in from memory
 *   is not a session, and a missed attempt is not a set to draw.
 */
export function getLiftSessions(parsedData, liftType, isMetric) {
  const byDate = new Map();
  for (const entry of parsedData ?? []) {
    if (entry.liftType !== liftType || !(entry.reps > 0)) continue;
    if (isMissedSet(entry) || isRememberedBest(entry)) continue;
    if (!byDate.has(entry.date)) byDate.set(entry.date, []);
    byDate.get(entry.date).push(entry);
  }
  return [...byDate]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, entries]) => ({
      date,
      sets: entries
        .sort((a, b) => (a.rowIndex ?? 0) - (b.rowIndex ?? 0))
        .map((entry) => ({
          reps: entry.reps,
          weight: getDisplayWeight(entry, isMetric).value || 0,
        })),
    }));
}
