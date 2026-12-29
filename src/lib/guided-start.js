/**
 * The guided start: a new athlete's way into the big four, from the first
 * session until all four lifts have been trained. It keeps the lift they came
 * for and brings in the others one at a time.
 *
 * Everything here is worked out from the log. The AI may word the session (see
 * lib/ai/guided-words.js), but which lifts, which weights and what has been
 * earned are always decided in this file and the planner that uses it
 * (components/log/big-four-next-up-utils.js).
 */

import { BIG_FOUR_LIFT_TYPES } from "@/lib/lifts/lift-registry";
import { estimateEntryE1RM } from "@/lib/estimate-e1rm";
import { getStrengthRatingForE1RM } from "@/lib/lifting-standards-kg";
import { getDaysBetweenYmd } from "@/lib/date-utils";
import { getDisplayWeight } from "@/lib/processing-utils";
import { isRememberedBest } from "@/lib/remembered-bests";

// The order the lifts arrive in. Most people come for the bench.
const INTRODUCTION_ORDER = [
  "Bench Press",
  "Back Squat",
  "Deadlift",
  "Strict Press",
];
const PRESSES = ["Bench Press", "Strict Press"];

// Three sets of five at about three quarters of a max leaves a few reps in
// hand. A best from long ago says less about today, so it starts lower.
const WORK_SHARE_OF_MAX = 0.75;
const OLD_BEST_WORK_SHARE = 0.65;
const OLD_BEST_DAYS = 180;

// A lift whose last session carries a note like this sits out the next one.
const PAIN_NOTE =
  /\b(hurts?|hurting|pain|painful|injur\w*|tweaked|felt weird)\b/i;
const NO_PAIN_NOTE =
  /\b(no|without|zero|not any)\s+(\w+\s+)?pain\b|pain[- ]free/i;
const PAIN_NOTE_DAYS = 10;

const NEXT_LEVEL = {
  "Physically Active": ["Beginner", "beginner"],
  Beginner: ["Intermediate", "intermediate"],
  Intermediate: ["Advanced", "advanced"],
  Advanced: ["Elite", "elite"],
};

/** "bench press", for the middle of a sentence. */
export function liftInSentence(liftType) {
  return liftType === "Back Squat" ? "squat" : liftType.toLowerCase();
}

/**
 * A sensible first working weight for a lift the athlete has only given a
 * best for, or null when they haven't.
 */
export function getRememberedWorkWeight({
  parsedData,
  liftType,
  referenceDate,
  isMetric,
  barWeight,
  minIncrement,
}) {
  let weight = 0;
  for (const entry of parsedData ?? []) {
    if (entry.liftType !== liftType || !isRememberedBest(entry)) continue;
    const max = estimateEntryE1RM(entry, "Brzycki", isMetric ? "kg" : "lb");
    const isOld = getDaysBetweenYmd(entry.date, referenceDate) > OLD_BEST_DAYS;
    weight = Math.max(
      weight,
      max * (isOld ? OLD_BEST_WORK_SHARE : WORK_SHARE_OF_MAX),
    );
  }
  if (!(weight > 0)) return null;
  return Math.max(barWeight, Math.floor(weight / minIncrement) * minIncrement);
}

/**
 * Which lifts the next session holds while the big four are being introduced.
 *
 * @param {Array} parsedData
 * @param {string} referenceDate YYYY-MM-DD, the day of the session.
 * @returns {{ phase: "first"|"building"|"program", liftTypes: string[],
 *   newLift: string|null, nextNewLift: string|null, restingLifts: string[] }}
 *   In the "program" phase all four have been trained and liftTypes is empty:
 *   the planner's own rotation takes over.
 */
export function pickGuidedLifts({ parsedData, referenceDate }) {
  const lastSession = {};
  const remembered = new Set();
  for (const entry of parsedData ?? []) {
    if (!BIG_FOUR_LIFT_TYPES.includes(entry.liftType)) continue;
    if (isRememberedBest(entry)) {
      remembered.add(entry.liftType);
    } else if (entry.date < referenceDate) {
      const last = lastSession[entry.liftType];
      if (!last || entry.date > last.date) {
        lastSession[entry.liftType] = { date: entry.date, entries: [entry] };
      } else if (entry.date === last.date) last.entries.push(entry);
    }
  }
  const trained = INTRODUCTION_ORDER.filter((lift) => lastSession[lift]);
  const untrained = INTRODUCTION_ORDER.filter((lift) => !lastSession[lift]);
  const restingLifts = trained.filter((lift) => {
    const { date, entries } = lastSession[lift];
    return (
      getDaysBetweenYmd(date, referenceDate) <= PAIN_NOTE_DAYS &&
      entries.some(
        ({ notes }) => PAIN_NOTE.test(notes ?? "") && !NO_PAIN_NOTE.test(notes),
      )
    );
  });

  if (!untrained.length) {
    return {
      phase: "program",
      liftTypes: [],
      newLift: null,
      nextNewLift: null,
      restingLifts,
    };
  }

  if (!trained.length) {
    // The lift they came with, then one they haven't given a number for.
    const known = INTRODUCTION_ORDER.find((lift) => remembered.has(lift));
    const others = untrained.filter((lift) => lift !== known);
    const newLift = known
      ? (others.find((lift) => !remembered.has(lift)) ?? others[0])
      : null;
    const liftTypes = known ? [known, newLift] : ["Back Squat", "Bench Press"];
    return {
      phase: "first",
      liftTypes,
      newLift,
      nextNewLift: untrained.find((lift) => !liftTypes.includes(lift)) ?? null,
      restingLifts: [],
    };
  }

  const [newLift, nextNewLift = null] = untrained;
  // One press a session: the new one, or whichever wasn't done last.
  const press = PRESSES.includes(newLift)
    ? newLift
    : PRESSES.filter((lift) => lastSession[lift]).sort((a, b) =>
        lastSession[a].date.localeCompare(lastSession[b].date),
      )[0];
  const liftTypes = ["Back Squat", press, "Deadlift"].filter(
    (lift) =>
      lift === newLift || (lastSession[lift] && !restingLifts.includes(lift)),
  );
  return { phase: "building", liftTypes, newLift, nextNewLift, restingLifts };
}

/**
 * Where each of the big four stands: the best set so far, typed or trained,
 * its rank, and what the next rank takes.
 *
 * @returns {Array<{ liftType: string, best: Object|null, isRemembered: boolean,
 *   rating: string|null, level: number|null, nextRating: string|null,
 *   nextWeight: number|null }>}
 *   In the order the lifts are introduced. level is 1 to 5. nextWeight is
 *   about what the next rank takes for the reps of the best set, so the two
 *   compare at a glance, in the display unit.
 */
export function getBigFourRanks({
  parsedData,
  standards,
  isMetric,
  e1rmFormula = "Brzycki",
}) {
  const unit = isMetric ? "kg" : "lb";
  return INTRODUCTION_ORDER.map((liftType) => {
    let best = null;
    let max = 0;
    for (const entry of parsedData ?? []) {
      if (entry.liftType !== liftType || !(entry.reps > 0)) continue;
      const estimate = estimateEntryE1RM(entry, e1rmFormula, unit);
      if (estimate > max) {
        max = estimate;
        best = entry;
      }
    }
    const standard = standards?.[liftType];
    const rating =
      best && standard ? getStrengthRatingForE1RM(max, standard) : null;
    const [nextRating = null, nextKey = null] = NEXT_LEVEL[rating] ?? [];
    const weight = best ? getDisplayWeight(best, isMetric).value : null;
    const step = isMetric ? 2.5 : 5;
    return {
      liftType,
      best: best && { reps: best.reps, weight },
      isRemembered: isRememberedBest(best),
      rating,
      nextRating,
      level: rating ? Object.keys(NEXT_LEVEL).indexOf(rating) + 1 || 5 : null,
      nextWeight: nextKey
        ? Math.ceil((weight * standard[nextKey]) / max / step) * step
        : null,
    };
  });
}

/**
 * What today's session earned on the big four, lifts in the order they stand
 * in getBigFourRanks. `isFirst` is the lift's first ever session, `rankedUp` a
 * higher rank than the one held this morning.
 */
export function getGuidedEarnings({ parsedData, today, ...options }) {
  const entries = parsedData ?? [];
  const before = getBigFourRanks({
    parsedData: entries.filter(({ date }) => date < today),
    ...options,
  });
  const now = getBigFourRanks({ parsedData: entries, ...options });
  const todays = getBigFourRanks({
    parsedData: entries.filter(({ date }) => date === today),
    ...options,
  });
  return now.flatMap((rank, i) => {
    if (!todays[i].best) return [];
    const isFirst = !entries.some(
      (entry) =>
        entry.liftType === rank.liftType &&
        entry.date < today &&
        !isRememberedBest(entry),
    );
    return [
      {
        ...rank,
        best: todays[i].best,
        isFirst,
        rankedUp: Boolean(rank.rating && rank.rating !== before[i].rating),
      },
    ];
  });
}

/** The plain words for a guided session, before or without the AI's. */
export function describeGuidedPlan(plan) {
  const { phase, newLift, nextNewLift, restingLifts = [], lifts } = plan;
  const title = phase === "first" ? "Your First Session" : "Your Next Session";
  const names = lifts.map(({ liftType }) => liftInSentence(liftType));

  let note;
  if (phase === "first") {
    note = newLift
      ? `Start with the ${names[0]} you know, then meet the ${liftInSentence(newLift)}.`
      : `Two lifts to begin: the ${names[0]} and the ${names[1]}. Start light and add a little while it moves well.`;
  } else if (phase === "building") {
    note =
      names.length > 1
        ? `The ${liftInSentence(newLift)} joins in today. Everything else picks up where you left it.`
        : `The ${liftInSentence(newLift)} gets the day to itself.`;
  } else {
    note = "In this order, each building on last time.";
  }
  if (restingLifts.length) {
    const resting = restingLifts.map((lift) => `the ${liftInSentence(lift)}`);
    const list = resting.join(" and ");
    note += ` ${list[0].toUpperCase()}${list.slice(1)} can wait after your note last time. Start again whenever it feels right.`;
  }
  if (plan.trainedYesterday) {
    note +=
      " You trained yesterday, and strength builds on the rest day, so this might suit tomorrow.";
  }

  const footer = nextNewLift
    ? `Next time, the ${liftInSentence(nextNewLift)} joins in.`
    : phase === "building"
      ? "That makes all four of the big lifts."
      : null;
  return { title, note, footer };
}
