/**
 * Ranks the big four by which one the athlete is due to train next, and
 * proposes a linear-progression top set for each.
 *
 * "Due" reads the athlete's own pattern from the last couple of months, in
 * three layers:
 *  - Weekday. A lift trained on this weekday most weeks is the strongest
 *    signal there is: bench every Wednesday means today is bench day.
 *  - Rhythm. Days since the lift, against its own typical gap, so a squat
 *    trained every 3 days is due sooner than a weekly deadlift.
 *  - Companions. A lift that mostly shares a session with a competition lift
 *    (press after Friday deadlifts) follows that lift instead of leading.
 * The competition lifts also get a mild edge over press, since most
 * barbell programs build around the big three.
 *
 * The proposed top set comes from the lift block's own target logic, so the
 * number on the card is the one the block offers once the lift starts.
 */

import { BIG_FOUR_LIFT_TYPES, getCuratedLift } from "@/lib/lifts/lift-registry";
import { estimateEntryE1RM } from "@/lib/estimate-e1rm";
import { getDisplayWeight } from "@/lib/processing-utils";
import { pickGuidedLifts } from "@/lib/guided-start";
import { isRememberedBest } from "@/lib/remembered-bests";
import {
  getDaysBetweenYmd,
  parseYmdUtc,
  subtractDaysFromStr,
} from "@/lib/date-utils";
import {
  getFirstTimeTargetWeight,
  isEarlyStrengthJourneyStage,
} from "@/components/log/coaching-utils";
import {
  RECENT_TOP_SET_SESSION_LIMIT,
  getRecentTopSetHistory,
  getTargetTopSetSummary,
} from "@/components/log/lift-block-coaching-state";

// The pattern window. Long enough to hold a few sessions of a weekly lift,
// short enough that last season's split doesn't set today's order.
const RHYTHM_WINDOW_DAYS = 60;

// After this long away, one more increment isn't the honest next step. The
// card shows what was lifted last and leaves the jump out.
const STALE_TOP_SET_DAYS = 42;

// A weekday counts as the lift's day once it has held at least this many
// sessions, making up at least this share of the lift's recent sessions.
const WEEKDAY_MIN_SESSIONS = 3;
const WEEKDAY_MIN_SHARE = 0.5;
// Done this recently, the lift already had its day this week, moved earlier.
const WEEKDAY_RECENT_DAYS = 3;
// Weekday beats rhythm: a lift on its day outranks one merely overdue.
const WEEKDAY_BONUS = 1;

// Past this many times its usual gap, a lift is no more due today. Without a
// cap, one neglected lift outranks the athlete's actual schedule.
const MAX_OVERDUE_RATIO = 1.5;

// Press and friends still rank, just a little behind the competition lifts.
const SUPPORTING_LIFT_WEIGHT = 0.8;

// A supporting lift sharing at least this share of its recent sessions with
// one competition lift is that lift's companion.
const COMPANION_MIN_SESSIONS = 3;
const COMPANION_MIN_SHARE = 0.6;

// Starting Strength's two alternating workouts. Squat every session, the
// presses take turns, and deadlift closes both.
const NOVICE_WORKOUTS = {
  A: ["Back Squat", "Bench Press", "Deadlift"],
  B: ["Back Squat", "Strict Press", "Deadlift"],
};
const NOVICE_WORK_SETS = { Deadlift: 1 };
const NOVICE_DEFAULT_WORK_SETS = 3;
const NOVICE_REPS = 5;

// The program adds weight every session, so a novice who's been away longer
// than this repeats last time's weight before climbing again.
const NOVICE_REPEAT_AFTER_DAYS = 14;
// Sets of five after a session of only shorter ones, as a share of its
// estimated max. A single five takes about 89%.
const FIVES_FROM_SHORT_SETS = 0.85;

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * What the athlete should lift next, in one of two modes.
 *
 * "novice": the dashboard's early stages (starter sheet, first week, first
 * month), the same line the log's first-time coaching draws. There is no
 * weekday or rhythm to read yet, and a new athlete gains most from the
 * Starting Strength novice linear progression, fitted to what they've logged.
 * "pattern": everything after, ranked by getBigFourNextUp.
 *
 * @param {Object} params
 * @param {Array} params.parsedData
 * @param {string} params.referenceDate - YYYY-MM-DD, usually today.
 * @param {boolean} params.isMetric
 * @param {string} params.dashboardStage - From getDashboardStage.
 * @param {Object} [params.standards] - From useAthleteBio, for first-time
 *   weights. Without it a first lift starts from the empty bar.
 * @param {number} params.barWeight - In the display unit.
 * @returns {{mode: "novice"|"pattern", lifts: Array, workout?: "A"|"B"|null,
 *   nextWorkout?: "A"|"B"|null, trainedYesterday?: boolean, phase?: string,
 *   newLift?: string|null, nextNewLift?: string|null,
 *   restingLifts?: string[]}|null}
 */
export function getNextLiftPlan({
  parsedData,
  referenceDate,
  isMetric,
  dashboardStage,
  standards,
  barWeight,
}) {
  if (!Array.isArray(parsedData) || !referenceDate) return null;

  if (!isEarlyStrengthJourneyStage(dashboardStage)) {
    const lifts = getBigFourNextUp({ parsedData, referenceDate, isMetric });
    return lifts.length ? { mode: "pattern", lifts } : null;
  }

  return getNovicePlan({
    parsedData,
    referenceDate,
    isMetric,
    standards,
    barWeight,
  });
}

/**
 * @param {Object} params
 * @param {Array} params.parsedData - The athlete's parsed lifts.
 * @param {string} params.referenceDate - YYYY-MM-DD, usually today.
 * @param {boolean} params.isMetric
 * @returns {Array<{
 *   liftType: string,
 *   lastDate: string|null,
 *   daysSince: number|null,
 *   cadenceDays: number|null,
 *   isDue: boolean,
 *   usualWeekday: string|null,
 *   companionOf: string|null,
 *   lastTopSet: {reps: number, weight: number}|null,
 *   nextTopSet: {reps: number, weight: number}|null,
 *   unit: string,
 * }>} All four lifts, most due first, with each companion straight after its
 *   lift. Empty when none has been trained.
 */
export function getBigFourNextUp({ parsedData, referenceDate, isMetric }) {
  if (!Array.isArray(parsedData) || !referenceDate) return [];

  const unit = isMetric ? "kg" : "lb";
  const minIncrement = isMetric ? 2.5 : 5;
  const todayWeekday = parseYmdUtc(referenceDate).getUTCDay();
  const priorByLift = Object.fromEntries(
    BIG_FOUR_LIFT_TYPES.map((liftType) => [liftType, []]),
  );
  for (const entry of parsedData) {
    if (!entry.date || entry.date >= referenceDate) continue;
    priorByLift[entry.liftType]?.push(entry);
  }

  const lifts = BIG_FOUR_LIFT_TYPES.map((liftType, registryIndex) => {
    const prior = priorByLift[liftType];
    const dates = [...new Set(prior.map((e) => e.date))].sort();
    const recentDates = dates.filter(
      (date) => getDaysBetweenYmd(date, referenceDate) <= RHYTHM_WINDOW_DAYS,
    );
    const lastDate = dates.at(-1) ?? null;
    const daysSince = lastDate
      ? getDaysBetweenYmd(lastDate, referenceDate)
      : null;
    const cadenceDays = getCadenceDays(recentDates);
    const isOnItsWeekday =
      daysSince >= WEEKDAY_RECENT_DAYS &&
      isUsualWeekday(recentDates, todayWeekday);
    const isCompetitionLift = Boolean(getCuratedLift(liftType)?.powerlifting);
    const rhythmRatio = cadenceDays ? daysSince / cadenceDays : null;

    const history = getRecentTopSetHistory({
      prior,
      isMetric,
      limit: RECENT_TOP_SET_SESSION_LIMIT,
    });
    const last = history.at(-1) ?? null;
    const target = getTargetTopSetSummary({
      topSetHistory: history,
      minIncrement,
    });
    const isStale = daysSince === null || daysSince > STALE_TOP_SET_DAYS;

    return {
      liftType,
      registryIndex,
      recentDates,
      isCompetitionLift,
      // Out of the pattern entirely, so it ranks after the lifts in rotation.
      score:
        rhythmRatio === null
          ? null
          : Math.min(rhythmRatio, MAX_OVERDUE_RATIO) *
              (isCompetitionLift ? 1 : SUPPORTING_LIFT_WEIGHT) +
            (isOnItsWeekday ? WEEKDAY_BONUS : 0),
      lastDate,
      daysSince,
      cadenceDays,
      isDue: isOnItsWeekday || rhythmRatio >= 1,
      usualWeekday: isOnItsWeekday ? WEEKDAY_NAMES[todayWeekday] : null,
      companionOf: null,
      lastTopSet: last ? { reps: last.reps, weight: last.weight } : null,
      nextTopSet:
        target && !isStale
          ? {
              reps: target.reps,
              // Rounded to the plates, since a kg log viewed in lb would
              // otherwise propose something like 221.6lb.
              weight:
                Math.round((target.weight + minIncrement) / minIncrement) *
                minIncrement,
            }
          : null,
      unit,
    };
  });

  if (lifts.every((lift) => !lift.lastDate)) return [];

  for (const lift of lifts) {
    lift.companionOf = findCompanionHost(lift, lifts);
  }

  const leads = lifts
    .filter((lift) => !lift.companionOf)
    .sort((a, b) => {
      if (a.score !== null && b.score !== null) {
        return b.score - a.score || b.daysSince - a.daysSince;
      }
      if (a.score !== null) return -1;
      if (b.score !== null) return 1;
      // Outside the pattern: the more recently trained lift is the likelier
      // comeback, and never-trained lifts keep registry order at the end.
      if (a.lastDate && b.lastDate) return b.lastDate.localeCompare(a.lastDate);
      if (a.lastDate || b.lastDate) return a.lastDate ? -1 : 1;
      return a.registryIndex - b.registryIndex;
    });
  const ordered = leads.flatMap((lead) => [
    lead,
    ...lifts.filter((lift) => lift.companionOf === lead.liftType),
  ]);

  return ordered.map(
    ({
      registryIndex: _index,
      recentDates: _dates,
      isCompetitionLift: _competition,
      score: _score,
      ...lift
    }) => lift,
  );
}

/**
 * The competition lift a supporting lift usually rides along with, or null.
 * Only a supporting lift can be a companion, so squat and bench on the same
 * full-body day never demote each other.
 */
function findCompanionHost(lift, lifts) {
  if (lift.isCompetitionLift) return null;
  const sessions = lift.recentDates.length;
  if (sessions < COMPANION_MIN_SESSIONS) return null;

  let best = null;
  for (const host of lifts) {
    if (!host.isCompetitionLift) continue;
    const hostDates = new Set(host.recentDates);
    const shared = lift.recentDates.filter((d) => hostDates.has(d)).length;
    if (shared / sessions < COMPANION_MIN_SHARE) continue;
    if (!best || shared > best.shared)
      best = { liftType: host.liftType, shared };
  }
  return best?.liftType ?? null;
}

/** Whether the lift lands on this weekday most weeks it's trained. */
function isUsualWeekday(recentDates, weekday) {
  const onWeekday = recentDates.filter(
    (date) => parseYmdUtc(date).getUTCDay() === weekday,
  ).length;
  return (
    onWeekday >= WEEKDAY_MIN_SESSIONS &&
    onWeekday / recentDates.length >= WEEKDAY_MIN_SHARE
  );
}

/**
 * The lift's typical days between sessions inside the rhythm window, or null
 * when it wasn't trained there. The median ignores one missed week. A lift
 * trained once in the window counts the window as its interval, so it still
 * ranks, just as a slow one.
 */
function getCadenceDays(recent) {
  if (recent.length === 0) return null;
  if (recent.length === 1) return RHYTHM_WINDOW_DAYS / 2;

  const gaps = recent
    .slice(1)
    .map((date, i) => getDaysBetweenYmd(recent[i], date))
    .sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  return gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
}

/** "3 sets of 5 at 100lb", for an athlete still learning the shorthand. */
export function describeWorkSets({ sets, reps, weight }, unit) {
  const load = weight ? `at ${weight}${unit}` : "with the empty bar";
  return `${sets > 1 ? `${sets} sets` : "1 set"} of ${reps} ${load}`;
}

/**
 * "5@152.5kg", the app's usual shorthand for a set, or "3×5@60kg" when the
 * set carries a count of work sets.
 */
export function formatNextUpSet(set, unit) {
  if (!set) return null;
  const sets = set.sets > 1 ? `${set.sets}×` : "";
  return `${sets}${set.reps}@${set.weight}${unit}`;
}

/**
 * A new athlete's next step on one lift, or null before its first session.
 * Linear progression: once every work set of five is done, a little more
 * weight (deadlift by two steps, as programs do early on). Until then, or
 * after two weeks away, the same weight again. `reason` says which it was:
 * "up", "repeat", "break", or "fives" after a session of shorter sets.
 */
export function getNoviceStep({
  parsedData,
  liftType,
  referenceDate,
  isMetric,
}) {
  const unit = isMetric ? "kg" : "lb";
  const minIncrement = isMetric ? 2.5 : 5;
  const past = parsedData.filter(
    (e) =>
      e.liftType === liftType &&
      e.date < referenceDate &&
      !isRememberedBest(e) &&
      e.reps > 0,
  );
  if (!past.length) return null;
  const lastDate = past.reduce(
    (latest, { date }) => (date > latest ? date : latest),
    "",
  );
  const sets = NOVICE_WORK_SETS[liftType] ?? NOVICE_DEFAULT_WORK_SETS;
  const next = (weight) => ({ sets, reps: NOVICE_REPS, weight });

  let last = null;
  let max = 0;
  for (const entry of past) {
    if (entry.date !== lastDate) continue;
    const estimate = estimateEntryE1RM(entry, "Brzycki", unit);
    if (estimate > max) {
      max = estimate;
      last = {
        reps: entry.reps,
        weight: getDisplayWeight(entry, isMetric).value,
      };
    }
  }
  const fromShortSets =
    Math.floor((max * FIVES_FROM_SHORT_SETS) / minIncrement) * minIncrement;

  // The heaviest five may only be a warmup for a triple, and then the triple
  // says more: a weight that leaves room for fives.
  const work = getLastFiveRepWork(past, liftType, lastDate, isMetric);
  if (!work || work.weight < fromShortSets) {
    if (fromShortSets <= 0) return { last, next: null, reason: null };
    return { last, next: next(fromShortSets), reason: "fives" };
  }
  if (getDaysBetweenYmd(lastDate, referenceDate) > NOVICE_REPEAT_AFTER_DAYS) {
    return { last: work, next: next(work.weight), reason: "break" };
  }
  if (work.sets < sets) {
    return { last: work, next: next(work.weight), reason: "repeat" };
  }
  const step = liftType === "Deadlift" ? minIncrement * 2 : minIncrement;
  const up = Math.round((work.weight + step) / minIncrement) * minIncrement;
  return { last: work, next: next(up), reason: "up" };
}

/**
 * A new athlete's next session. Until all four lifts have been trained they
 * arrive one at a time (see lib/guided-start.js). After that it is the
 * Starting Strength workout that comes next. Bench last time means B,
 * press last time means A, and a first session is A. Each lift takes its next
 * step (see getNoviceStep), or starts from the lift block's own first-time
 * target.
 */
function getNovicePlan({
  parsedData: allParsedData,
  referenceDate,
  isMetric,
  standards,
  barWeight,
}) {
  const unit = isMetric ? "kg" : "lb";
  const minIncrement = isMetric ? 2.5 : 5;
  const guided = pickGuidedLifts({ parsedData: allParsedData, referenceDate });
  const parsedData = allParsedData.filter((e) => !isRememberedBest(e));
  const lastDateOf = (liftType) =>
    parsedData.reduce(
      (latest, e) =>
        e.liftType === liftType &&
        e.date < referenceDate &&
        (!latest || e.date > latest)
          ? e.date
          : latest,
      null,
    );
  const lastBench = lastDateOf("Bench Press");
  const lastPress = lastDateOf("Strict Press");
  const workout =
    lastBench && (!lastPress || lastBench > lastPress) ? "B" : "A";
  const yesterday = subtractDaysFromStr(referenceDate, 1);

  const isProgram = guided.phase === "program";
  const rotation = NOVICE_WORKOUTS[workout].filter(
    (liftType) => !guided.restingLifts.includes(liftType),
  );
  const liftTypes = !isProgram
    ? guided.liftTypes
    : rotation.length
      ? rotation
      : NOVICE_WORKOUTS[workout];

  const lifts = liftTypes.map((liftType) => {
    const lastDate = lastDateOf(liftType);
    const daysSince = lastDate
      ? getDaysBetweenYmd(lastDate, referenceDate)
      : null;
    const sets = NOVICE_WORK_SETS[liftType] ?? NOVICE_DEFAULT_WORK_SETS;
    const step = getNoviceStep({
      parsedData,
      liftType,
      referenceDate,
      isMetric,
    });

    return {
      liftType,
      lastDate,
      daysSince,
      cadenceDays: null,
      isDue: true,
      usualWeekday: null,
      companionOf: null,
      workSets: sets,
      lastTopSet: step?.last ?? null,
      nextTopSet: step?.next ?? null,
      stepReason: step?.reason ?? null,
      // First time under this bar: the same target the lift block builds its
      // warmups toward, or null to start from the empty bar.
      firstTimeTarget: lastDate
        ? null
        : {
            sets,
            reps: NOVICE_REPS,
            weight: getFirstTimeTargetWeight({
              standards,
              liftType,
              barWeight,
              minIncrement,
              parsedData: allParsedData,
              referenceDate,
              isMetric,
            }),
          },
      // The best they typed in, which the first-time target came from.
      rememberedBest: lastDate
        ? null
        : getRememberedBest(allParsedData, liftType, isMetric),
      isNew: liftType === guided.newLift,
      unit,
    };
  });

  return {
    mode: "novice",
    phase: guided.phase,
    newLift: guided.newLift,
    nextNewLift: guided.nextNewLift,
    // Only the ones this session would otherwise have held.
    restingLifts: guided.restingLifts.filter(
      (liftType) =>
        !liftTypes.includes(liftType) &&
        (!isProgram || NOVICE_WORKOUTS[workout].includes(liftType)),
    ),
    // The rotation, once all four lifts have been trained.
    workout: isProgram ? workout : null,
    nextWorkout: isProgram ? (workout === "A" ? "B" : "A") : null,
    // Any lift yesterday, since the program wants a rest day between sessions.
    trainedYesterday: parsedData.some((e) => e.date === yesterday),
    lifts,
  };
}

function getRememberedBest(parsedData, liftType, isMetric) {
  let best = null;
  for (const e of parsedData) {
    if (e.liftType !== liftType || !isRememberedBest(e)) continue;
    const { value } = getDisplayWeight(e, isMetric);
    if (!best || value > best.weight) best = { reps: e.reps, weight: value };
  }
  return best;
}

/**
 * The heaviest weight done for five or more reps in that session, with how
 * many such sets were done at it, e.g. 3x5@60kg. Null when every set was
 * under five reps, since a heavy single says little about a five.
 */
function getLastFiveRepWork(parsedData, liftType, date, isMetric) {
  let best = null;
  for (const e of parsedData) {
    if (e.liftType !== liftType || e.date !== date) continue;
    if ((e.reps ?? 0) < NOVICE_REPS) continue;
    const { value } = getDisplayWeight(e, isMetric);
    if (!(value > 0)) continue;
    if (!best || value > best.weight) {
      best = { sets: 1, reps: e.reps, weight: value };
    } else if (value === best.weight) {
      best.sets += 1;
    }
  }
  return best;
}
