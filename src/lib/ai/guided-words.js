/**
 * The AI's words on a new athlete's guided session: a headline, a note and a
 * line per lift. The lifts and weights are already decided (lib/guided-start.js
 * and the planner) and are sent as facts. Words that name a number the session
 * doesn't hold are dropped, and the app's own copy stands in.
 *
 * Shared by the client (facts, check) and /api/log-coach/plan (the answer's
 * shape). How to say it lives in the KV prompt ("guided" in app-prompts.js).
 */

import { getDaysBetweenYmd } from "@/lib/date-utils";

const MAX_HEADLINE_CHARS = 70;
const MAX_NOTE_CHARS = 300;
const MAX_LINE_CHARS = 160;

// "threes" beside sets of five: number words slip past a digit check.
const REP_WORDS =
  /\b(doubles?|triples?|twos|threes|fours|sixes|sevens|eights|nines|tens|twelves)\b/i;

function formatWork(set, unit) {
  const sets = set.sets > 1 ? `${set.sets} sets of ${set.reps}` : `${set.reps}`;
  return `${sets}${set.sets > 1 ? "" : set.reps === 1 ? " rep" : " reps"} at ${set.weight}${unit}`;
}

/**
 * @param {Object} args
 * @param {Object} args.plan A novice plan from getNextLiftPlan.
 * @param {Array} args.ranks From getBigFourRanks.
 * @param {boolean} args.hasProfile Whether the ranks rest on their own profile.
 * @param {number} args.sessionCount Sessions logged before this one.
 * @param {string|null} args.lastSessionDate
 * @param {string} args.today YYYY-MM-DD.
 * @returns {string}
 */
export function buildGuidedRequest({
  plan,
  ranks,
  hasProfile,
  sessionCount,
  lastSessionDate,
  today,
}) {
  const lines = [
    sessionCount
      ? `Session number ${sessionCount + 1} in their log. The last one was ${describeDays(lastSessionDate, today)}.`
      : "This will be the first session in their log.",
    "",
    "The app has chosen this session, in this order:",
    ...plan.lifts.map((lift) => `- ${describeLift(lift)}`),
  ];
  if (plan.nextNewLift) lines.push(`Joins next time: ${plan.nextNewLift}.`);
  if (plan.restingLifts?.length) {
    lines.push(
      `Left out this time because of their own note: ${plan.restingLifts.join(", ")}.`,
    );
  }
  const ranked = ranks.filter(({ best }) => best);
  if (ranked.length && hasProfile) {
    lines.push(
      "",
      "Strength levels so far:",
      ...ranked.map(
        ({ liftType, rating, level }) =>
          `- ${liftType}: ${rating}, level ${level} of 5.`,
      ),
    );
  }
  lines.push("", "Write the words for this session.");
  return lines.join("\n");
}

function describeDays(date, today) {
  const days = getDaysBetweenYmd(date, today);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

function describeLift(lift) {
  const target = lift.nextTopSet ?? lift.firstTimeTarget;
  const work = target?.weight
    ? formatWork(target, lift.unit)
    : target
      ? `sets of ${target.reps} from the empty bar, a little more each set until the bar slows down, to find their starting weight`
      : "fives at a weight that moves well";
  const history = lift.rememberedBest
    ? `they know this lift, best ${formatWork(lift.rememberedBest, lift.unit)} from memory`
    : lift.lastTopSet
      ? `last time ${formatWork(lift.lastTopSet, lift.unit)}${lift.stepReason === "repeat" ? ", same weight until every set is done" : ""}`
      : lift.lastDate
        ? "trained before"
        : "their first time on this lift";
  return `${lift.liftType}: ${work}, ${history}.`;
}

/**
 * The words that hold up against the session, or null when the note doesn't.
 *
 * @param {{ headline?: string, note?: string,
 *   lines?: Array<{ liftType: string, line: string }> }} words
 * @param {Object} plan
 * @param {string} request The facts the words were written from.
 * @returns {{ headline: string|null, note: string,
 *   lines: Record<string, string> }|null}
 */
export function checkGuidedWords(words, plan, request) {
  const known = new Set(request.match(/\d+(?:\.\d+)?/g) ?? []);
  const check = (value, max) => {
    const text = String(value ?? "")
      .replace(/\s*—\s*/g, ", ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text || text.length > max || REP_WORDS.test(text)) return null;
    const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
    return numbers.every((number) => known.has(number)) ? text : null;
  };
  const note = check(words?.note, MAX_NOTE_CHARS);
  if (!note) return null;
  const lines = {};
  for (const { liftType, line } of words.lines ?? []) {
    if (!plan.lifts.some((lift) => lift.liftType === liftType)) continue;
    const text = check(line, MAX_LINE_CHARS);
    if (text) lines[liftType] = text;
  }
  return { headline: check(words.headline, MAX_HEADLINE_CHARS), note, lines };
}
