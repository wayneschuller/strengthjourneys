/**
 * How long a set had stood out on the day it was lifted: when the athlete had
 * last matched or beaten it. The data provider runs this once per data load.
 *
 * The lifetime and 12-month tables rank sets inside windows that end today, so
 * an old session loses its 12-month badge as it ages. This answer belongs to
 * the day of the lift and never expires, which is what lets a meet card say
 * "Best in three years".
 *
 * A set is matched by equal or more weight for at least as many reps, so
 * 170kg for a triple beats 170kg for a single. Kept in a Map beside the
 * entries, not on them, because imported entries are saved to sessionStorage.
 */
import { getDaysBetweenYmd } from "@/lib/date-utils";
import { getMeetTotalKg } from "@/lib/meet-detection";
import { recordTiming } from "@/lib/processing-utils";
import { toKg } from "@/lib/weight-units";

// Anything more recent than this is ordinary training, not news.
const MIN_STANDOUT_DAYS = 180;
const HALF_YEAR_DAYS = 365.25 / 2;
// 2 years and 363 days is "three years" to everyone but a computer.
const ROUND_TOLERANCE_DAYS = 7;
// From two thirds of the way to the next half year, "nearly" beats "over".
const NEARLY_FROM = 2 / 3;
const NUMBER_WORDS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
// Unit conversion must not stop a lb set matching the same load in kg.
const KG_EPSILON = 1e-6;

/**
 * @typedef {Object} BestSince
 * @property {string|null} since - The last earlier day this was matched or
 *   beaten (YYYY-MM-DD), or null if it never had been.
 * @property {boolean} hasHistory - Whether there was anything earlier to
 *   compare with. A first ever set is not a record worth announcing.
 * @property {boolean} stands - Whether it is still unbeaten today.
 */

/**
 * @param {Array} entries - Parsed lift entries, oldest first.
 * @returns {Map<Object, BestSince>} Keyed by the entry itself.
 */
export function processBestSince(entries) {
  const startTime = performance.now();
  const records = new Map();
  const lifts = new Map();

  for (const entry of entries) {
    if (!(entry.reps > 0) || !(entry.weight > 0)) continue;
    let lift = lifts.get(entry.liftType);
    if (!lift) {
      lift = { frontier: [], day: [], date: entry.date };
      lifts.set(entry.liftType, lift);
    }
    // Sets only compete with earlier days, never with their own session.
    if (lift.date !== entry.date) {
      closeDay(lift);
      lift.date = entry.date;
    }
    const set = {
      kg: toKg(entry.weight, entry.unitType),
      reps: entry.reps,
      date: entry.date,
    };
    const last = lift.frontier.findLast((earlier) => matches(earlier, set));
    records.set(entry, {
      since: last?.date ?? null,
      hasHistory: lift.frontier.length > 0,
      stands: false,
    });
    lift.day.push(set);
  }

  for (const lift of lifts.values()) closeDay(lift);
  for (const [entry, record] of records) {
    if (record.since) continue;
    const kg = toKg(entry.weight, entry.unitType);
    record.stands = !lifts
      .get(entry.liftType)
      .frontier.some(
        (set) => set.kg > kg + KG_EPSILON && set.reps >= entry.reps,
      );
  }

  recordTiming("Best Since", performance.now() - startTime);
  return records;
}

/**
 * The same answer for a meet total, against the athlete's other meets.
 *
 * @param {Map} meetDays - From processMeetDays.
 * @param {string} date - The meet's day, YYYY-MM-DD.
 * @returns {BestSince|null} Null when the day has no full total.
 */
export function getMeetTotalBestSince(meetDays, date) {
  const total = getMeetTotalKg(meetDays?.get(date)?.topSets);
  if (total == null) return null;

  const record = { since: null, hasHistory: false, stands: true };
  for (const [otherDate, { topSets }] of meetDays) {
    const other = getMeetTotalKg(topSets);
    if (other == null || otherDate === date) continue;
    if (otherDate < date) {
      record.hasHistory = true;
      if (
        other >= total - KG_EPSILON &&
        (!record.since || otherDate > record.since)
      )
        record.since = otherDate;
    }
    if (other > total + KG_EPSILON) record.stands = false;
  }
  return record;
}

/**
 * How long the mark had gone unmatched, in days, for picking the biggest
 * story of a day. Zero when there is nothing to say.
 *
 * @param {BestSince|null|undefined} record
 * @param {string} date - The day it was lifted, YYYY-MM-DD.
 * @returns {number}
 */
export function getStandoutDays(record, date) {
  if (!record?.hasHistory) return 0;
  if (!record.since) return Infinity;
  const days = getDaysBetweenYmd(record.since, date);
  return days >= MIN_STANDOUT_DAYS ? days : 0;
}

/**
 * The record in words, or null when it is not worth a line.
 *
 * @param {BestSince|null|undefined} record
 * @param {string} date - The day it was lifted, YYYY-MM-DD.
 * @param {string} [noun] - What it is the best of, e.g. "total".
 * @returns {string|null} e.g. "Best in nearly two and a half years".
 */
export function describeBestSince(record, date, noun) {
  const days = getStandoutDays(record, date);
  if (!days) return null;
  const of = noun ? ` ${noun}` : "";
  if (!record.since) {
    return record.stands
      ? `Lifetime best${of}`
      : `Lifetime best${of} at the time`;
  }

  return `Best${of} in ${describeSpan(days)}`;
}

// A stretch of days the way a lifter would say it, to the nearest half year,
// so nobody has to work it out from a date. Under a year it counts months.
function describeSpan(days) {
  const halves = Math.floor(days / HALF_YEAR_DAYS);
  const past = days - halves * HALF_YEAR_DAYS;
  const toGo = HALF_YEAR_DAYS - past;

  if (toGo <= ROUND_TOLERANCE_DAYS) return nameHalfYears(halves + 1);
  if (past >= HALF_YEAR_DAYS * NEARLY_FROM)
    return `nearly ${nameHalfYears(halves + 1)}`;
  if (halves < 2)
    return `${NUMBER_WORDS[Math.floor(days / (365.25 / 12))]} months`;
  if (past <= ROUND_TOLERANCE_DAYS) return nameHalfYears(halves);
  return `over ${nameHalfYears(halves)}`;
}

function nameHalfYears(halves) {
  if (halves === 1) return "six months";
  const years = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  if (years === 1) return half ? "a year and a half" : "a year";
  return `${NUMBER_WORDS[years] ?? years}${half ? " and a half" : ""} years`;
}

function matches(earlier, set) {
  return earlier.kg >= set.kg - KG_EPSILON && earlier.reps >= set.reps;
}

// Fold a finished day into the frontier. An older set that the new one
// matches can never again be the most recent to beat anything, so dropping it
// keeps each lift down to a handful of sets, oldest first.
function closeDay(lift) {
  for (const set of lift.day) {
    lift.frontier = lift.frontier.filter((earlier) => !matches(set, earlier));
    lift.frontier.push(set);
  }
  lift.day = [];
}
