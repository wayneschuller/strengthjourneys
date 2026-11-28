// The notable lifts card of Strength Unwrapped: a few sets from the year, each
// with the strongest true thing to say about it.
//
// A set is chosen for its story, not only its weight. For each Big Four lift,
// every set close to the year's best is a candidate, and the one with the best
// claim wins: a plate count not seen in years beats a slightly heavier set with
// nothing to say. Sets the lifetime PRs card already shows are left out.
//
// Rankings are judged on the log up to the end of the recap year, so an old
// recap still celebrates what was true then, and a best that was beaten a few
// months later is not called one. `stillTrue` says whether the ranking has
// stood since, and decides between "ever" and "at the time". Comebacks look
// back from the day of the set.
//
// Results only. How far away the next level is belongs on the closing card,
// because a target beside real results reads as one of them.

import {
  BIG_FOUR_LIFT_TYPES,
  getDisplayWeight,
  getLifetimePRsAchievedInYear,
} from "@/lib/processing-utils";
import { getDaysBetweenYmd } from "@/lib/date-utils";
import { estimateE1RM } from "@/lib/estimate-e1rm";
import { getRepStanding } from "@/lib/lift-highlights";
import { convertWeight, toKg, unitTypeFor } from "@/lib/weight-units";
import { countPlates, MILESTONE_LEVELS } from "@/lib/year-recap-milestones";

// Each lift carries several lines, so three fill the card.
const MAX_LIFTS = 3;

// Same range the PR cards use; estimates drift upwards on longer sets.
const MAX_REPS = 10;

// How close to the year's best a set must be to count as notable.
const NEAR_BEST = 0.95;

const COMEBACK_DAYS = 365;

// Past fifth best, a ranking is a statistic and not news.
const RANK_DEPTH = 5;

/**
 * @param {Array} parsedData - Parsed lift entries, oldest first.
 * @param {number|string} year - Calendar year.
 * @param {Object} options
 * @param {boolean} options.isMetric - Display preference from useAthleteBio().
 * @param {string} [options.e1rmFormula] - e.g. "Brzycki".
 * @param {Function|null} [options.rateLift] - See useRecapRatings.
 * @param {Function|null} [options.measureLift] - See useRecapRatings.
 * @returns {Array<{entry: Object, headline: {type: string, rank?: number,
 *   stillTrue?: boolean, plates?: number, sinceYear?: string}, level: string|null,
 *   percentile: {percentile: number, label: string}|null,
 *   bodyweightMultiple: number|null, plates: number,
 *   estimate: {weight: number, unitType: string}}>} Best story first.
 */
export function computeNotableLiftsForYear(
  parsedData,
  year,
  { isMetric, e1rmFormula, rateLift = null, measureLift = null },
) {
  if (!parsedData || !year) return [];
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const unit = unitTypeFor(isMetric);

  // Matched without the date, so repeating a PR does not show it twice.
  const setKey = (entry) => `${entry.liftType}|${entry.reps}|${entry.weight}`;
  const shownAsPRs = new Set(
    getLifetimePRsAchievedInYear(parsedData, year).map(setKey),
  );

  // Every set of each lift in one unit, for comparing across the whole log.
  const historyByLift = {};
  for (const entry of parsedData) {
    const { date, liftType, reps } = entry;
    if (!date || !(reps >= 1) || !(entry.weight > 0)) continue;
    if (!BIG_FOUR_LIFT_TYPES.includes(liftType)) continue;
    const e1rm = estimateE1RM(reps, entry.weight, e1rmFormula);
    (historyByLift[liftType] ??= []).push({
      entry,
      date,
      reps,
      weight: getDisplayWeight(entry, isMetric).value,
      plates: countPlates(
        convertWeight(entry.weight, entry.unitType, unit),
        unit,
      ),
      e1rm,
      e1rmKg: toKg(e1rm, entry.unitType),
    });
  }

  const stories = BIG_FOUR_LIFT_TYPES.flatMap((liftType) => {
    const history = historyByLift[liftType] ?? [];
    const inYear = history.filter(
      (set) =>
        set.date >= yearStart && set.date <= yearEnd && set.reps <= MAX_REPS,
    );
    const bestKg = Math.max(0, ...inYear.map((set) => set.e1rmKg));

    // The first time each weight and rep count was done is when it was earned.
    const candidates = new Map();
    inYear.forEach((set) => {
      const key = setKey(set.entry);
      if (set.e1rmKg < bestKg * NEAR_BEST) return;
      if (shownAsPRs.has(key) || candidates.has(key)) return;
      candidates.set(key, set);
    });

    const [best] = Array.from(candidates.values(), (set) => ({
      set,
      ...findHeadline(set, history, yearEnd, set.e1rmKg === bestKg),
    })).sort((a, b) => a.priority - b.priority || b.set.e1rmKg - a.set.e1rmKg);
    return best ? [best] : [];
  });

  return stories
    .sort((a, b) => a.priority - b.priority)
    .slice(0, MAX_LIFTS)
    .map(({ set, headline }) => {
      const { entry, e1rm, plates } = set;
      const displayE1rm = convertWeight(e1rm, entry.unitType, unit);
      const level = rateLift?.(entry, displayE1rm);
      const measured = measureLift?.(entry, displayE1rm);
      return {
        entry,
        headline,
        level: MILESTONE_LEVELS.includes(level) ? level : null,
        percentile: measured?.percentile ?? null,
        bodyweightMultiple: measured?.bodyweightMultiple ?? null,
        plates,
        estimate: { weight: e1rm, unitType: entry.unitType || "lb" },
      };
    });
}

// --- Supporting functions ---

// The strongest claim a set can make. Lower priority wins.
function findHeadline(set, history, yearEnd, isYearBest) {
  const upToThen = history.filter((other) => other.date <= set.date);
  const { rank, isFirstTime, daysSinceEqualled } = getRepStanding(
    set,
    history.filter((other) => other.date <= yearEnd),
  );
  const ranking = () => ({
    type: "rank",
    rank,
    stillTrue: getRepStanding(set, history).rank === rank,
  });

  if (rank === 0 && isFirstTime) return { priority: 0, headline: ranking() };

  const plateYear = set.plates > 0 ? findPlateComeback(set, upToThen) : null;
  if (plateYear) {
    return {
      priority: 1,
      headline: { type: "plates", plates: set.plates, sinceYear: plateYear },
    };
  }

  if (rank === 1 || rank === 2) return { priority: 2, headline: ranking() };
  if (rank === 0) return { priority: 3, headline: { type: "matched" } };

  if (daysSinceEqualled >= COMEBACK_DAYS) {
    return {
      priority: 4,
      headline: {
        type: "heaviest",
        sinceYear: findLastEqualledYear(set, upToThen),
      },
    };
  }

  if (rank > 0 && rank < RANK_DEPTH)
    return { priority: 5, headline: ranking() };
  return isYearBest
    ? { priority: 6, headline: { type: "year-best" } }
    : { priority: 7, headline: { type: "near-best" } };
}

// The year this many plates was last lifted, when that was long enough ago to
// be a comeback. Null when it never was: a first belongs to the milestones.
function findPlateComeback(set, upToThen) {
  const last = upToThen.findLast(
    (other) => other.date < set.date && other.plates >= set.plates,
  );
  return last && getDaysBetweenYmd(last.date, set.date) >= COMEBACK_DAYS
    ? last.date.slice(0, 4)
    : null;
}

function findLastEqualledYear(set, upToThen) {
  return upToThen
    .findLast(
      (other) =>
        other.date < set.date &&
        other.reps === set.reps &&
        other.weight >= set.weight,
    )
    ?.date.slice(0, 4);
}
