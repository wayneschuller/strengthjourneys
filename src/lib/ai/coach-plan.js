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
import { getDaysBetweenYmd, parseYmdUtc } from "@/lib/date-utils";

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

function formatShortDate(ymd) {
  const date = parseYmdUtc(ymd);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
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
}) {
  const unit = isMetric ? "kg" : "lb";
  const weekday = WEEKDAYS[parseYmdUtc(today).getUTCDay()];
  const lines = [
    `Plan the lifter's session for today, ${weekday} ${formatShortDate(today)}.`,
    `Weights in ${unit}.`,
  ];
  if (lastSessionDate) {
    const days = getDaysBetweenYmd(lastSessionDate, today);
    lines.push(
      `Last training day: ${formatShortDate(lastSessionDate)} (${days === 1 ? "yesterday" : `${days} days ago`}).`,
    );
  }
  lines.push("", "Lifts the app can start, with its rules-based suggestion:");
  for (const lift of plan.lifts) {
    const parts = [];
    parts.push(
      lift.lastDate
        ? `last trained ${formatShortDate(lift.lastDate)} (${lift.daysSince} days ago)`
        : "never trained",
    );
    const last = formatSet(lift.lastTopSet, unit);
    if (last) parts.push(`last top set ${last}`);
    const next = formatSet(lift.nextTopSet, unit);
    if (next) parts.push(`rules suggest ${next}`);
    if (lift.usualWeekday) parts.push(`usually on ${lift.usualWeekday}s`);
    if (lift.companionOf) parts.push(`usually after ${lift.companionOf}`);
    if (lift.cadenceDays)
      parts.push(`trained about every ${lift.cadenceDays} days`);
    lines.push(`- ${lift.liftType}: ${parts.join(", ")}.`);
  }
  const perSession = describeLiftsPerSession(
    parsedData,
    today,
    plan.lifts.map(({ liftType }) => liftType),
  );
  if (perSession) lines.push("", perSession);
  return lines.join("\n");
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
 * @returns {{ nextTopSet: { reps: number, weight: number },
 *   coachReason: string|null, unit: string }|null}
 */
export function checkCoachGoal(liftType, goal, { heaviestByLift, isMetric }) {
  const increment = isMetric ? 2.5 : 5;
  const reps = Math.round(Number(goal?.reps));
  const weight = Math.round(Number(goal?.weight) / increment) * increment;
  const heaviest = heaviestByLift?.[liftType];
  if (!(reps >= 1 && reps <= 20) || !(weight > 0)) return null;
  if (!heaviest || weight > heaviest * MAX_OVER_HEAVIEST) return null;
  return {
    nextTopSet: { reps, weight },
    coachReason: tidyText(goal.reason, MAX_PLAN_REASON_CHARS) || null,
    unit: isMetric ? "kg" : "lb",
  };
}

/**
 * The next set a live line suggests, checked like a goal: whole reps from 1
 * to 20, a weight on the plates, no more than 5% past the heaviest weight
 * ever lifted on the lift (today's sets included).
 *
 * @param {string} liftType
 * @param {{ reps: number, weight: number }} set
 * @param {Object} limits
 * @param {Record<string, number>} limits.heaviestByLift From getHeaviestByLift.
 * @param {boolean} limits.isMetric
 * @returns {{ reps: number, weight: number }|null}
 */
export function checkCoachNextSet(liftType, set, { heaviestByLift, isMetric }) {
  const goal = checkCoachGoal(liftType, set, { heaviestByLift, isMetric });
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
