/**
 * Today's plan from the SJ AI Coach: which of the big four to train, in what
 * order, the top set to work up to, and one short reason each. Shown in place
 * of the rules plan (useNextLiftPlan) on /log and the home dashboard, for
 * accounts with the logCoach entitlement.
 *
 * The rules plan always comes first and stays the fallback. The coach only
 * reorders it and changes targets: a lift it names that the rules plan does
 * not offer, or a weight far past anything the lifter has done, is dropped,
 * and if nothing it says survives the rules plan shows unchanged.
 *
 * Shared by the client (request facts, merge) and /api/log-coach/plan
 * (the answer's shape). The coaching itself lives in the KV prompt.
 */

import { convertWeight } from "@/lib/weight-units";
import { getDaysBetweenYmd, parseYmdUtc, shiftYmd } from "@/lib/date-utils";
import { RHYTHM_WEEKS } from "@/lib/next-session";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const MAX_PLAN_LIFTS = 4;
export const MAX_PLAN_REASON_CHARS = 200;
export const MAX_PLAN_NOTE_CHARS = 240;
// A target may beat the heaviest weight ever lifted on that lift by this
// much and no more; past it the coach has misread something.
const MAX_OVER_HEAVIEST = 1.05;
// On a lift's first day its heaviest is only today's sets, often an empty bar.
const MAX_OVER_FIRST_DAY = 2;

function formatShortDate(ymd) {
  const date = parseYmdUtc(ymd);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

// "Friday Dec 25".
function formatWeekday(ymd) {
  return `${WEEKDAYS[parseYmdUtc(ymd).getUTCDay()]} ${formatShortDate(ymd)}`;
}

function formatSet(set, unit) {
  return set ? `${set.reps}@${set.weight}${unit}` : null;
}

/**
 * The plain facts the coach plans from, on top of the whole training summary:
 * today's date and the lifts the app can start, each with what the rules
 * plan would suggest.
 *
 * @param {Object} args
 * @param {{ lifts: Array }} args.plan A pattern plan from getNextLiftPlan.
 * @param {string} args.today YYYY-MM-DD, the lifter's local date.
 * @param {boolean} args.isMetric
 * @param {string|null} [args.lastSessionDate] The lifter's last training day.
 * @returns {string}
 */
export function buildCoachPlanRequest({
  plan,
  today,
  isMetric,
  lastSessionDate = null,
  parsedData = null,
  dayFit = null,
}) {
  const unit = isMetric ? "kg" : "lb";
  const weekday = WEEKDAYS[parseYmdUtc(today).getUTCDay()];
  const lines = [
    `Plan the lifter's session for today, ${weekday} ${formatShortDate(today)}.`,
    `Weights in ${unit}.`,
  ];
  // Only when the session could be on either day. Any mention of other days,
  // even that Wednesday's session is being done today, invites the coach to
  // offer moving it.
  if (dayFit?.otherDate) {
    const days = getDaysBetweenYmd(today, dayFit.otherDate);
    lines.push(
      `Over the last ${RHYTHM_WEEKS} weeks they usually trained on ${listWeekdays(dayFit.usualWeekdays)}. This plan may be for today or for ${formatWeekday(dayFit.otherDate)}${days === 1 ? " (tomorrow)" : ""}.`,
    );
  }
  if (lastSessionDate) {
    const days = getDaysBetweenYmd(lastSessionDate, today);
    lines.push(
      `Last training day: ${formatShortDate(lastSessionDate)} (${days === 1 ? "yesterday" : `${days} days ago`}).`,
    );
  }
  // Put completed work next to the decision, even if the much longer
  // lifting summary has dropped recent sessions to fit its size budget.
  const recent = describeRecentWork(parsedData, today, plan.lifts, unit);
  if (recent.length) {
    lines.push(
      "",
      "Already completed in the past seven days (newest first):",
      ...recent,
      "Base recovery and targets on these sessions. Prefer lifts not trained yesterday. If repeating one, explain why in light of yesterday's work.",
    );
  }
  lines.push("", "Lifts the app can start, with its rules-based suggestion:");
  lines.push(...plan.lifts.map((lift) => describePlanLift(lift, unit)));
  const perSession = describeLiftsPerSession(
    parsedData,
    today,
    plan.lifts.map(({ liftType }) => liftType),
  );
  if (perSession) lines.push("", perSession);
  return lines.join("\n");
}

/**
 * The plain facts for planning the session after today's, once the lifter
 * has trained today: today's work and the week behind it, their usual gap
 * between training days and the day it points to, and the lifts the app can
 * start. Same answer shape as today's plan, plus the day.
 *
 * @param {Object} args
 * @param {Object} args.plan The rules plan (pattern mode).
 * @param {string} args.today YYYY-MM-DD, a day they trained.
 * @param {boolean} args.isMetric
 * @param {Array|null} args.parsedData
 * @param {{ days: number, date: string, usualWeekdays?: string[] }} args.rhythm
 *   From getSuggestedNextSession.
 * @returns {string}
 */
export function buildCoachNextSessionRequest({
  plan,
  today,
  isMetric,
  parsedData,
  rhythm,
}) {
  const unit = isMetric ? "kg" : "lb";
  const weekday = WEEKDAYS[parseYmdUtc(today).getUTCDay()];
  const nextWeekday = WEEKDAYS[parseYmdUtc(rhythm.date).getUTCDay()];
  const lines = [
    `The lifter has already trained today, ${weekday} ${formatShortDate(today)}. Plan their next session, on a later day.`,
    `Weights in ${unit}.`,
    rhythm.usualWeekdays?.length
      ? `Over the last ${RHYTHM_WEEKS} weeks they usually trained on ${listWeekdays(rhythm.usualWeekdays)}, so their next usual training day is ${nextWeekday} ${formatShortDate(rhythm.date)}.`
      : `Their usual gap between training days over the last ${RHYTHM_WEEKS} weeks: ${rhythm.days === 1 ? "1 day" : `${rhythm.days} days`}, which points to ${nextWeekday} ${formatShortDate(rhythm.date)}.`,
  ];
  // Tomorrow as the reference day takes today's work in as well.
  const recent = describeRecentWork(
    parsedData,
    shiftYmd(today, 1),
    plan.lifts,
    unit,
  );
  if (recent.length) {
    lines.push(
      "",
      "Completed in the past seven days, today included (newest first):",
      ...recent,
    );
  }
  lines.push("", "Lifts the app can start, with its rules-based suggestion:");
  lines.push(...plan.lifts.map((lift) => describePlanLift(lift, unit)));
  const perSession = describeLiftsPerSession(
    parsedData,
    today,
    plan.lifts.map(({ liftType }) => liftType),
  );
  if (perSession) lines.push("", perSession);
  return lines.join("\n");
}

// "Mondays, Wednesdays and Fridays".
function listWeekdays(names) {
  const plural = names.map((name) => `${name}s`);
  return plural.length > 1
    ? `${plural.slice(0, -1).join(", ")} and ${plural.at(-1)}`
    : plural[0];
}

// One lift the app can start, as plain facts. A rules target is left out
// for a lift trained today or yesterday, which it would only repeat.
function describePlanLift(lift, unit) {
  const parts = [];
  const ago =
    lift.daysSince === 0
      ? "today"
      : lift.daysSince === 1
        ? "yesterday"
        : `${lift.daysSince} days ago`;
  parts.push(
    lift.lastDate
      ? `last trained ${formatShortDate(lift.lastDate)} (${ago})`
      : "never trained",
  );
  const last = formatSet(lift.lastTopSet, unit);
  if (last) parts.push(`last top set ${last}`);
  const next = formatSet(lift.nextTopSet, unit);
  if (next && lift.daysSince !== 0 && lift.daysSince !== 1)
    parts.push(`rules suggest ${next}`);
  if (lift.usualWeekday) parts.push(`usually on ${lift.usualWeekday}s`);
  if (lift.companionOf) parts.push(`usually after ${lift.companionOf}`);
  if (lift.cadenceDays)
    parts.push(`trained about every ${lift.cadenceDays} days`);
  return `- ${lift.liftType}: ${parts.join(", ")}.`;
}

// One heaviest completed set per lift and date, including how many times
// it was repeated. Seven days of four lifts stays inside the request cap.
function describeRecentWork(parsedData, today, lifts, unit) {
  const cutoff = shiftYmd(today, -7);
  const wanted = new Set(lifts.map((lift) => lift.liftType));
  const days = new Map();
  for (const entry of parsedData ?? []) {
    if (
      !entry?.date ||
      entry.date < cutoff ||
      entry.date >= today ||
      !wanted.has(entry.liftType) ||
      !(entry.reps > 0) ||
      !(entry.weight > 0)
    )
      continue;
    if (!days.has(entry.date)) days.set(entry.date, new Map());
    const byLift = days.get(entry.date);
    const weight =
      Math.round(
        convertWeight(entry.weight, entry.unitType ?? unit, unit) * 10,
      ) / 10;
    const best = byLift.get(entry.liftType);
    if (
      !best ||
      weight > best.weight ||
      (weight === best.weight && entry.reps > best.reps)
    ) {
      byLift.set(entry.liftType, { weight, reps: entry.reps, count: 1 });
    } else if (weight === best.weight && entry.reps === best.reps) {
      best.count++;
    }
  }
  return [...days.keys()]
    .sort()
    .reverse()
    .map((date) => {
      const sets = [...days.get(date)].map(
        ([name, set]) =>
          `${name} ${set.count > 1 ? set.count + "x" : ""}${formatSet(set, unit)}`,
      );
      const weekday = WEEKDAYS[parseYmdUtc(date).getUTCDay()];
      return `- ${weekday} ${formatShortDate(date)}: ${sets.join(", ")}.`;
    });
}

/**
 * How many of the given lifts the lifter does in one session, counted over
 * the last six months: "1 of them in 44 sessions, 2 in 17, 3 or more in 0".
 * A plain fact, so a suggestion can be the size of a session they really do.
 *
 * @param {Array|null} parsedData
 * @param {string} today YYYY-MM-DD.
 * @param {string[]} liftTypes
 * @returns {string|null}
 */
export function describeLiftsPerSession(parsedData, today, liftTypes) {
  if (!parsedData?.length || !liftTypes?.length) return null;
  const wanted = new Set(liftTypes);
  const byDate = new Map();
  for (const entry of parsedData) {
    if (!wanted.has(entry?.liftType) || !(entry.reps > 0)) continue;
    if (!entry.date || entry.date >= today) continue;
    const days = getDaysBetweenYmd(entry.date, today);
    if (!(days <= 182)) continue;
    if (!byDate.has(entry.date)) byDate.set(entry.date, new Set());
    byDate.get(entry.date).add(entry.liftType);
  }
  if (byDate.size < 4) return null;
  const counts = [0, 0, 0];
  for (const lifts of byDate.values()) counts[Math.min(lifts.size, 3) - 1] += 1;
  return `Of these lifts, how many they did per session over the last six months: 1 in ${counts[0]} sessions, 2 in ${counts[1]}, 3 or more in ${counts[2]}.`;
}

/**
 * The heaviest weight each lift has ever been done with, in the display unit.
 *
 * @param {Array} parsedData
 * @param {boolean} isMetric
 * @returns {Record<string, number>}
 */
export function getHeaviestByLift(parsedData, isMetric) {
  const unit = isMetric ? "kg" : "lb";
  const heaviest = {};
  for (const entry of parsedData ?? []) {
    if (!entry?.liftType || !(entry.reps > 0) || !(entry.weight > 0)) continue;
    const weight = convertWeight(entry.weight, entry.unitType ?? unit, unit);
    if (!(weight > 0)) continue;
    if (!(heaviest[entry.liftType] >= weight)) {
      heaviest[entry.liftType] = weight;
    }
  }
  return heaviest;
}

function tidyText(value, max) {
  const text = String(value ?? "")
    // Invisible characters a model sometimes leaves behind.
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    // Stray JSON punctuation a model sometimes leaves on the end ("back.}").
    .replace(/[\s{}\[\]"]+$/, "")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = cut.lastIndexOf(". ");
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

/**
 * One goal from the coach for one lift, checked: whole reps from 1 to 20, a
 * weight on the plates, and no more than 5% past the heaviest weight ever
 * lifted on it. A lift never done before gets no weight to aim for.
 *
 * @param {string} liftType
 * @param {{ reps: number, weight: number, reason?: string }} goal
 * @param {Object} limits
 * @param {Record<string, number>} limits.heaviestByLift From getHeaviestByLift.
 * @param {boolean} limits.isMetric
 * @param {number} [limits.maxOverHeaviest] How far past the heaviest to allow.
 * @returns {{ nextTopSet: { reps: number, weight: number },
 *   coachReason: string|null, unit: string }|null}
 */
export function checkCoachGoal(
  liftType,
  goal,
  { heaviestByLift, isMetric, maxOverHeaviest = MAX_OVER_HEAVIEST },
) {
  const increment = isMetric ? 2.5 : 5;
  const reps = Math.round(Number(goal?.reps));
  const weight = Math.round(Number(goal?.weight) / increment) * increment;
  const heaviest = heaviestByLift?.[liftType];
  if (!(reps >= 1 && reps <= 20) || !(weight > 0)) return null;
  if (!heaviest || weight > heaviest * maxOverHeaviest) return null;
  return {
    nextTopSet: { reps, weight },
    coachReason: tidyText(goal.reason, MAX_PLAN_REASON_CHARS) || null,
    unit: isMetric ? "kg" : "lb",
  };
}

/**
 * The next set a live line suggests, checked like a goal: whole reps from 1
 * to 20, a weight on the plates, no more than 5% past the heaviest weight
 * ever lifted on the lift (today's sets included). On the lift's first day
 * there is only today to go by, so up to double today's heaviest is allowed.
 *
 * @param {string} liftType
 * @param {{ reps: number, weight: number }} set
 * @param {Object} limits
 * @param {Record<string, number>} limits.heaviestByLift From getHeaviestByLift.
 * @param {boolean} limits.isMetric
 * @param {boolean} [limits.isFirstDay]
 * @returns {{ reps: number, weight: number }|null}
 */
export function checkCoachNextSet(
  liftType,
  set,
  { heaviestByLift, isMetric, isFirstDay = false },
) {
  const goal = checkCoachGoal(liftType, set, {
    heaviestByLift,
    isMetric,
    maxOverHeaviest: isFirstDay ? MAX_OVER_FIRST_DAY : MAX_OVER_HEAVIEST,
  });
  return goal ? goal.nextTopSet : null;
}

/**
 * The rules plan with the coach's order, targets and reasons laid over it.
 * Lifts the coach leaves out keep their rules suggestion and follow its
 * lifts, so all four can still be started. Null when nothing it said holds.
 *
 * @param {Object} rulesPlan A pattern plan from getNextLiftPlan.
 * @param {{ note?: string, lifts?: Array<{ liftType: string, reps: number,
 *   weight: number, reason?: string }> }} coach The coach's answer.
 * @param {Object} limits
 * @param {Record<string, number>} limits.heaviestByLift From getHeaviestByLift.
 * @param {boolean} limits.isMetric
 * @returns {Object|null} A plan with source "coach", or null.
 */
export function mergeCoachPlan(rulesPlan, coach, { heaviestByLift, isMetric }) {
  if (rulesPlan?.mode !== "pattern" || !Array.isArray(coach?.lifts)) {
    return null;
  }
  const byType = new Map(rulesPlan.lifts.map((lift) => [lift.liftType, lift]));
  const picked = [];
  for (const suggestion of coach.lifts.slice(0, MAX_PLAN_LIFTS)) {
    const rules = byType.get(suggestion?.liftType);
    if (!rules || picked.some((lift) => lift.liftType === rules.liftType)) {
      continue;
    }
    const goal = checkCoachGoal(rules.liftType, suggestion, {
      heaviestByLift,
      isMetric,
    });
    if (!goal) continue;
    picked.push({ ...rules, isDue: true, ...goal });
  }
  if (!picked.length) return null;
  const rest = rulesPlan.lifts
    .filter((lift) => !picked.some((p) => p.liftType === lift.liftType))
    // The coach left these out. They are not shown as cards (the AI's
    // session is its lifts only), and carry no rules target that could
    // argue with its note if they are.
    .map((lift) => ({
      ...lift,
      isDue: false,
      nextTopSet: null,
      coachLeftOut: true,
    }));
  return {
    ...rulesPlan,
    source: "coach",
    coachNote: tidyText(coach.note, MAX_PLAN_NOTE_CHARS) || null,
    coachLiftCount: picked.length,
    lifts: [...picked, ...rest],
  };
}
