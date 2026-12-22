/**
 * How long a set had stood out on the day it was lifted: when the athlete had
 * last matched or beaten it. The data provider shares one lazy answer per data
 * load, worked out when a meet card first asks (createLazyBestSince).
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
import { estimateE1RM } from "@/lib/estimate-e1rm";
import { MEET_LIFTS, getMeetTotalKg } from "@/lib/meet-detection";
import { recordTiming } from "@/lib/processing-utils";
import { toKg } from "@/lib/weight-units";

// Anything more recent than this is ordinary training, not news. Three
// months still finds something to say in about two of every five sessions.
const MIN_STANDOUT_DAYS = 90;
const HALF_YEAR_DAYS = 365.25 / 2;
// 2 years and 363 days is "three years" to everyone but a computer.
const ROUND_TOLERANCE_DAYS = 7;
// From two thirds of the way to the next half year, "nearly" beats "over".
const NEARLY_FROM = 2 / 3;
const NUMBER_WORDS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
// Before the session's heaviest set, anything below this share of its effort
// is a warm-up. A ramp of singles (150, 160, 170) sits above it.
const WARM_UP_EFFORT = 0.8;
// A place among the past year's days, as the old 12-month top 20 gave: out of
// at least this many comparable days, and in the top half of them.
const MAX_YEAR_RANK = 20;
const MIN_YEAR_RANK_DAYS = 6;
// Ten reps with the empty bar can easily be the first in a long while, since
// heavier sets are done for fewer reps. Below half of what the lift has been
// worth over the past year, a set is a warm-up whenever it was done.
const MIN_YEAR_EFFORT = 0.5;
// Unit conversion must not stop a lb set matching the same load in kg.
const KG_EPSILON = 1e-6;

/**
 * @typedef {Object} BestSince
 * @property {string|null} since - The last earlier day this was matched or
 *   beaten (YYYY-MM-DD), or null if it never had been.
 * @property {boolean} hasHistory - Whether there is anything to compare with: a
 *   first ever set is not a record, and neither is the first session back after
 *   a layoff, when nothing was lifted in between to be better than.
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
    const isTrained = !last || lift.frontier.at(-1).date > last.date;
    records.set(entry, {
      since: last?.date ?? null,
      hasHistory: lift.frontier.length > 0 && isTrained,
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
 * processBestSince, held back until the first `get`. Only meet days ask, so
 * the pass over the whole log is kept out of every page load.
 *
 * @param {Array} entries - Parsed lift entries, oldest first.
 * @returns {{get: (entry: Object) => BestSince|undefined}}
 */
export function createLazyBestSince(entries) {
  let records = null;
  return {
    get(entry) {
      records ??= processBestSince(entries);
      return records.get(entry);
    },
  };
}

/**
 * The same answer for one lift in a session that may still be under way, so
 * the log can badge a set the moment it is added. Looks back over the year
 * before the session, and further only while a set is still unmatched.
 *
 * A set unmatched for three months or more is "best in" that long. A set
 * matched more recently can still be one of the best of the past year: it
 * ranks by the days that matched or beat it, so "2nd best in a year" means
 * one earlier day did. That needs enough comparable days to rank among, and
 * a place in the top 20 and the top half of them.
 *
 * Every step of a ramp gets its own answer, since an opener that was the
 * 4th best in a year is worth hearing about on the way to the top single.
 * A set an earlier one in the session already matched does not, so five
 * equal sets get one answer between them, on the first. Warm-ups are left
 * out: sets before the session's heaviest that are well below it in effort,
 * and anything under half the lift's best estimated max over the past year.
 * Back-off sets still count.
 *
 * @param {Array} entries - Parsed lift entries, oldest first.
 * @param {Array} sets - One lift's sets from the session, as drawn.
 * @param {string} liftType
 * @param {string} date - The session's day, YYYY-MM-DD.
 * @param {Object} [options]
 * @param {boolean} [options.includeLifetime] Also return lifetime bests.
 * @param {boolean} [options.headlineOnly] Require a substantial set with
 *   enough history to lead the coach's greeting.
 * @returns {Array<{since?: string, previous?: Object, rank?: number,
 *   lifetime?: boolean}|null>} In the order of `sets`. `previous` is the last
 *   earlier entry that matched or beat the set. `rank` is set for a place in
 *   the past year rather than a "best in". Null when there is nothing to say.
 */
export function findSessionBestSince(
  entries,
  sets,
  liftType,
  date,
  { includeLifetime = false, headlineOnly = false } = {},
) {
  const marks = sets.map((set) => {
    if (set._pending || !(set.reps > 0) || !(set.weight > 0)) return null;
    const kg = toKg(set.weight, set.unitType);
    return { kg, reps: set.reps, effort: estimateE1RM(set.reps, kg) };
  });
  const heaviest = marks.reduce(
    (best, mark) => (mark && (!best || mark.kg > best.kg) ? mark : best),
    null,
  );
  const heaviestIndex = marks.indexOf(heaviest);
  const warmUpBelow = (heaviest?.effort ?? 0) * WARM_UP_EFFORT;
  const found = new Map();
  marks.forEach((mark, i) => {
    const isPassedOver =
      !mark ||
      (i < heaviestIndex && mark.effort < warmUpBelow) ||
      marks.some((other, j) => other && j < i && matches(other, mark));
    if (!isPassedOver)
      found.set(i, { previous: null, betterDays: new Set(), days: new Set() });
  });

  const yearStart = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;
  let lastTrained = null;
  let yearEffort = 0;
  let yearKg = 0;
  const history = getLiftHistory(entries, liftType);
  for (let n = history.length - 1; n >= 0 && found.size; n--) {
    const entry = history[n];
    const inYear = entry.date >= yearStart;
    if (!inYear && [...found.values()].every((f) => f.previous)) break;
    if (!(entry.date < date)) continue;
    if (!(entry.reps > 0) || !(entry.weight > 0)) continue;
    lastTrained ??= entry.date;
    const earlier = {
      kg: toKg(entry.weight, entry.unitType),
      reps: entry.reps,
    };
    if (inYear) {
      yearEffort = Math.max(yearEffort, estimateE1RM(earlier.reps, earlier.kg));
      yearKg = Math.max(yearKg, earlier.kg);
    }
    for (const [i, f] of found) {
      const isMatch = matches(earlier, marks[i]);
      if (isMatch && !f.previous) f.previous = entry;
      if (!inYear) continue;
      if (earlier.reps >= marks[i].reps) f.days.add(entry.date);
      if (isMatch) f.betterDays.add(entry.date);
    }
  }

  return sets.map((set, i) => {
    const f = found.get(i);
    if (!f || marks[i].effort < yearEffort * MIN_YEAR_EFFORT) return null;
    // A badge can reward trying a new rep range. To lead the chat, the
    // set also needs to hold up against this lift's stronger work. A load
    // at the year's ceiling speaks for itself even with few comparable days.
    if (headlineOnly) {
      const mark = marks[i];
      if (
        !yearKg ||
        mark.effort < Math.max(warmUpBelow, yearEffort * WARM_UP_EFFORT)
      )
        return null;
      if (f.days.size < MIN_YEAR_RANK_DAYS && mark.kg + KG_EPSILON < yearKg)
        return null;
    }
    if (!f.previous)
      return includeLifetime && lastTrained ? { lifetime: true } : null;
    const since = f.previous.date;
    if (
      lastTrained > since &&
      getDaysBetweenYmd(since, date) >= MIN_STANDOUT_DAYS
    )
      return { since, previous: f.previous };
    const rank = f.betterDays.size + 1;
    return rank <= MAX_YEAR_RANK &&
      f.days.size >= MIN_YEAR_RANK_DAYS &&
      rank <= f.days.size / 2
      ? { since, previous: f.previous, rank }
      : null;
  });
}

/**
 * findSessionBestSince for a whole day at once, lift by lift, for readers
 * that hold a day's sets in one list (session cards, commentary, the chat).
 *
 * @param {Array} entries - Parsed lift entries, oldest first.
 * @param {Array} sets - The day's sets, in the order they were logged.
 * @param {string} date - YYYY-MM-DD.
 * @param {{includeLifetime?: boolean, headlineOnly?: boolean}} [options]
 * @returns {Map<Object, Object>} Each set with an answer, to that answer.
 */
export function findDayStandouts(entries, sets, date, options) {
  const byLift = new Map();
  for (const set of sets ?? []) {
    if (!byLift.has(set.liftType)) byLift.set(set.liftType, []);
    byLift.get(set.liftType).push(set);
  }
  const answers = new Map();
  for (const [liftType, liftSets] of byLift) {
    findSessionBestSince(entries, liftSets, liftType, date, options).forEach(
      (answer, i) => answer && answers.set(liftSets[i], answer),
    );
  }
  return answers;
}

/**
 * How much an answer says, for picking a day's headline: a lifetime best,
 * then the longest "best in", then the highest place in the year.
 *
 * @param {Object} answer - From findSessionBestSince.
 * @param {string} date - YYYY-MM-DD it was lifted.
 * @returns {number}
 */
export function getStandoutWeight(answer, date) {
  if (answer.lifetime) return Infinity;
  if (answer.rank) return -answer.rank;
  return getDaysBetweenYmd(answer.since, date);
}

/**
 * A sentence's words for an answer: "best in nearly two and a half years",
 * "2nd best in a year", or "a lifetime best".
 *
 * @param {Object} answer - From findSessionBestSince.
 * @param {string} date - YYYY-MM-DD it was lifted.
 * @returns {string}
 */
export function describeStandout(answer, date) {
  if (answer.lifetime) return "a lifetime best";
  if (answer.rank) return `${getOrdinal(answer.rank)} best in a year`;
  const text = describeBestSince(
    { since: answer.since, hasHistory: true },
    date,
  );
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * A badge's words for an answer from findSessionBestSince.
 *
 * @param {{since: string, rank?: number}} answer
 * @param {string} date - YYYY-MM-DD it was lifted.
 * @returns {string} "Best in nearly 2½ years" or "2nd best in a year".
 */
export function getStandoutBadgeText(answer, date) {
  return answer.rank
    ? `${getOrdinal(answer.rank)} best in a year`
    : getBestSinceBadgeText(answer.since, date);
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

/**
 * The lines a meet card shows under each lift and the total, shared by the
 * card on the log and the image made from it.
 *
 * @param {Map} meetDays - From processMeetDays.
 * @param {Map|null} bestSince - From processBestSince.
 * @param {string} date - The meet's day, YYYY-MM-DD.
 * @returns {{lifts: Object<string, string|null>, total: string|null}}
 */
export function describeMeetStandouts(meetDays, bestSince, date) {
  const topSets = meetDays.get(date)?.topSets ?? {};
  return {
    lifts: Object.fromEntries(
      MEET_LIFTS.map(({ liftType }) => [
        liftType,
        describeBestSince(bestSince?.get(topSets[liftType]), date),
      ]),
    ),
    total: describeBestSince(
      getMeetTotalBestSince(meetDays, date),
      date,
      "total",
    ),
  };
}

/**
 * The line cut down for a badge: "Best in nearly 2½ years".
 *
 * @param {string} since - YYYY-MM-DD it was last matched or beaten.
 * @param {string} date - YYYY-MM-DD it was lifted.
 * @returns {string}
 */
export function getBestSinceBadgeText(since, date) {
  return `Best in ${describeSpan(getDaysBetweenYmd(since, date), true)}`;
}

// A stretch of days the way a lifter would say it, to the nearest half year,
// so nobody has to work it out from a date. Under a year it counts months.
// Badges are short of room, so `compact` writes numerals.
function describeSpan(days, compact = false) {
  const halves = Math.floor(days / HALF_YEAR_DAYS);
  const past = days - halves * HALF_YEAR_DAYS;
  const toGo = HALF_YEAR_DAYS - past;

  if (toGo <= ROUND_TOLERANCE_DAYS) return nameHalfYears(halves + 1, compact);
  if (past >= HALF_YEAR_DAYS * NEARLY_FROM)
    return `nearly ${nameHalfYears(halves + 1, compact)}`;
  if (halves < 2)
    return `${nameNumber(
      Math.floor((days + ROUND_TOLERANCE_DAYS) / (365.25 / 12)),
      compact,
    )} months`;
  if (past <= ROUND_TOLERANCE_DAYS) return nameHalfYears(halves, compact);
  return `over ${nameHalfYears(halves, compact)}`;
}

function nameHalfYears(halves, compact) {
  if (halves === 1) return `${nameNumber(6, compact)} months`;
  const years = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  if (years === 1 && !half) return "a year";
  if (compact) return `${years}${half ? "½" : ""} years`;
  if (years === 1) return "a year and a half";
  return `${nameNumber(years)}${half ? " and a half" : ""} years`;
}

function nameNumber(number, compact) {
  return compact ? String(number) : (NUMBER_WORDS[number] ?? String(number));
}

function getOrdinal(n) {
  const tens = n % 100;
  const suffix =
    tens >= 11 && tens <= 13
      ? "th"
      : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
  return `${n}${suffix}`;
}

// The log page asks about every suggested set of every lift on screen, each
// time over the whole log. One pass sorts a log's entries by lift, kept for as
// long as that log is, so each question reads only its own lift's sets.
const historiesByLog = new WeakMap();

function getLiftHistory(entries, liftType) {
  if (!entries) return [];
  let histories = historiesByLog.get(entries);
  if (!histories) {
    histories = new Map();
    for (const entry of entries) {
      const history = histories.get(entry.liftType);
      if (history) history.push(entry);
      else histories.set(entry.liftType, [entry]);
    }
    historiesByLog.set(entries, histories);
  }
  return histories.get(liftType) ?? [];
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
