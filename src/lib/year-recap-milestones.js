// Milestones and next targets for the Strength Unwrapped cards.
//
// A milestone is a line the lifter crossed for the first time in the recap
// year. "First" has to be true, and a log rarely starts on someone's first day
// in the gym: a lifter who begins logging with a two plate bench did not earn
// it that week. So a crossing only counts once the lift has been logged, below
// that line, for BASELINE_DAYS.
//
// Weights may be logged in kg or lb. Bests are ranked in kg, while plates and
// targets use the lifter's display unit, because two plates is 225 lb to one
// lifter and 100 kg to another.

import { BIG_FOUR_LIFT_TYPES } from "@/lib/processing-utils";
import { getDaysBetweenYmd } from "@/lib/date-utils";
import { estimateE1RM } from "@/lib/estimate-e1rm";
import { convertWeight, toKg, toLb, unitTypeFor } from "@/lib/weight-units";

const BASELINE_DAYS = 28;

// Estimates drift upwards on long sets, so only these reps count, the same
// range the PR cards use.
const MAX_REPS_FOR_ESTIMATE = 10;

// Each one explains itself in two lines, so a fifth runs under the watermark.
const MAX_MILESTONES = 4;

const CLUB_LIFTS = ["Back Squat", "Bench Press", "Deadlift"];
const CLUBS_LB = [1000, 1200, 1500];

// Reaching the lowest two levels is not news worth a card.
export const MILESTONE_LEVELS = ["Intermediate", "Advanced", "Elite"];

const BARBELL = {
  lb: { bar: 45, pair: 90 },
  kg: { bar: 20, pair: 40 },
};
// Forgives a weight that was converted between units before it was logged.
const PLATE_TOLERANCE = 0.5;

const TARGET_STEPS = {
  lb: { default: 25, "Strict Press": 10 },
  kg: { default: 10, "Strict Press": 5 },
};

/**
 * Lines the lifter crossed for the first time in a year, best first: the
 * 1000 lb club, plate counts, then strength levels. Each lift keeps only its
 * highest plate count and level.
 *
 * @param {Array} parsedData - Parsed lift entries, oldest first.
 * @param {number|string} year - Calendar year.
 * @param {Object} options
 * @param {boolean} options.isMetric - Display preference from useAthleteBio().
 * @param {string} [options.e1rmFormula] - e.g. "Brzycki".
 * @param {Function|null} [options.rateLift] - (entry, e1rm in the display unit)
 *   => strength level name. Leave out when the lifter's bio is not known.
 * @returns {Array<{type: "club"|"plates"|"level", rank: number,
 *   liftType: string|null, entry: Object, estimate: {weight: number,
 *   unitType: string}|null}>} rank is the club's pounds, the plates a side, or
 *   the level's position; levelName is set on levels.
 */
export function computeMilestonesForYear(
  parsedData,
  year,
  { isMetric, e1rmFormula, rateLift = null },
) {
  if (!parsedData || !year) return [];
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const unit = unitTypeFor(isMetric);

  const lifts = {}; // liftType -> what has been reached so far
  const found = new Map();
  let clubReached = 0;

  const isEarned = (date, liftTypes) =>
    date >= yearStart &&
    liftTypes.every(
      (lt) => getDaysBetweenYmd(lifts[lt].firstDate, date) >= BASELINE_DAYS,
    );

  for (const entry of parsedData) {
    const { date, liftType, reps, weight, unitType } = entry;
    if (!date || date > yearEnd || !isBigFourSet(entry)) continue;

    const lift = (lifts[liftType] ??= {
      firstDate: date,
      plates: 0,
      level: -1,
      bestKg: 0,
    });

    const plates = countPlates(convertWeight(weight, unitType, unit), unit);
    if (plates > lift.plates) {
      lift.plates = plates;
      if (isEarned(date, [liftType])) {
        found.set(`plates|${liftType}`, {
          type: "plates",
          rank: plates,
          liftType,
          entry,
          estimate: null,
        });
      }
    }

    if (reps > MAX_REPS_FOR_ESTIMATE) continue;
    const e1rm = estimateE1RM(reps, weight, e1rmFormula);
    const e1rmKg = toKg(e1rm, unitType);
    if (e1rmKg <= lift.bestKg) continue;
    lift.bestKg = e1rmKg;

    const levelName = rateLift?.(entry, convertWeight(e1rm, unitType, unit));
    const level = MILESTONE_LEVELS.indexOf(levelName);
    if (level > lift.level) {
      lift.level = level;
      if (isEarned(date, [liftType])) {
        found.set(`level|${liftType}`, {
          type: "level",
          rank: level,
          levelName,
          liftType,
          entry,
          estimate: { weight: e1rm, unitType: unitType || "lb" },
        });
      }
    }

    if (!CLUB_LIFTS.every((lt) => lifts[lt]?.bestKg > 0)) continue;
    const totalKg = CLUB_LIFTS.reduce((sum, lt) => sum + lifts[lt].bestKg, 0);
    const club = CLUBS_LB.findLast((lb) => toLb(totalKg, "kg") >= lb) ?? 0;
    if (club > clubReached) {
      clubReached = club;
      if (isEarned(date, CLUB_LIFTS)) {
        found.set("club", {
          type: "club",
          rank: club,
          liftType: null,
          entry,
          estimate: { weight: totalKg, unitType: "kg" },
        });
      }
    }
  }

  const typeOrder = ["club", "plates", "level"];
  return Array.from(found.values())
    .sort(
      (a, b) =>
        typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type) ||
        b.rank - a.rank,
    )
    .slice(0, MAX_MILESTONES);
}

/**
 * The next round number for each Big Four lift trained in a year, above both
 * the heaviest set and the best estimated max of that year. Built on this
 * year's strength and not the all-time best, so a lifter on the way back gets
 * a target within reach.
 *
 * @param {Array} parsedData - Parsed lift entries.
 * @param {number|string} year - Calendar year.
 * @param {Object} options
 * @param {boolean} options.isMetric - Display preference from useAthleteBio().
 * @param {string} [options.e1rmFormula] - e.g. "Brzycki".
 * @returns {Array<{liftType: string, target: number, best: number, unit: string}>}
 *   best is what the target was measured from, rounded down so the two never
 *   read as the same number.
 */
export function computeNextTargets(
  parsedData,
  year,
  { isMetric, e1rmFormula },
) {
  if (!parsedData || !year) return [];
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const unit = unitTypeFor(isMetric);

  const bests = {};
  for (const entry of parsedData) {
    const { date, liftType, reps, weight, unitType } = entry;
    if (!date || date < yearStart || date > yearEnd) continue;
    if (!isBigFourSet(entry)) continue;
    const strength =
      reps > MAX_REPS_FOR_ESTIMATE
        ? weight
        : Math.max(weight, estimateE1RM(reps, weight, e1rmFormula));
    bests[liftType] = Math.max(
      bests[liftType] ?? 0,
      convertWeight(strength, unitType, unit),
    );
  }

  return BIG_FOUR_LIFT_TYPES.filter((liftType) => bests[liftType]).map(
    (liftType) => {
      const step = TARGET_STEPS[unit][liftType] ?? TARGET_STEPS[unit].default;
      // Rounded first, so 159.99 kg from a converted set counts as 160.
      const best = Math.round(bests[liftType] * 10) / 10;
      const target = (Math.floor(best / step) + 1) * step;
      return { liftType, target, best: Math.floor(best), unit };
    },
  );
}

// --- Supporting functions ---

function isBigFourSet({ liftType, reps, weight }) {
  return reps >= 1 && weight > 0 && BIG_FOUR_LIFT_TYPES.includes(liftType);
}

/** Full-size plates a side: 225 lb and 100 kg are both two. */
export function countPlates(weight, unit) {
  const { bar, pair } = BARBELL[unit];
  return Math.max(0, Math.floor((weight + PLATE_TOLERANCE - bar) / pair));
}
