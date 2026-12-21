/**
 * The small context the SJ AI Coach's live line reads for one lift on /log:
 * today's sets so far, this lift's last few sessions with their notes, and
 * its records. Kept far smaller than the chat's training summary
 * (lifting-context.js) so a line comes back in about a second.
 *
 * Plain text in the chat's set notation (5@100kg, Missed 110kg), in the
 * lifter's preferred unit. Pure, so a script can build it from a sheet too.
 */

import { findSessionBestSince, getStandoutBadgeText } from "@/lib/best-since";
import { getDisplayWeight } from "@/lib/processing-utils";
import { formatSetText, isMissedSet } from "@/lib/missed-sets";
import { splitCoachReview } from "@/lib/session-notes";
import { describeDaysAgo, getDaysBetweenYmd } from "@/lib/date-utils";

const RECENT_SESSIONS = 6;
const RECORD_REPS = [1, 2, 3, 4, 5, 6, 8, 10];
const NOTE_MAX_CHARS = 160;

function setText(set, isMetric) {
  const { value, unit } = getDisplayWeight(set, isMetric);
  return formatSetText({ reps: set.reps, weight: value, unit });
}

function toKgValue(set) {
  return set.unitType === "lb" ? set.weight / 2.2046 : set.weight;
}

function clip(text, max = NOTE_MAX_CHARS) {
  const clean = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

// A set worth showing: reps done or a logged miss, with a load.
function isRealSet(set) {
  return ((set.reps ?? 0) > 0 || isMissedSet(set)) && (set.weight ?? 0) > 0;
}

function clipLiveNote(text) {
  const clean = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > 400
    ? clean.slice(0, 197) + "..." + clean.slice(-200)
    : clean;
}

function describeSets(sets, isMetric, includeNotes, live = false) {
  return sets
    .map((set, index) => {
      // Decisions about the next set often come at the end of a long note.
      const note = !includeNotes
        ? ""
        : live && index === sets.length - 1
          ? clipLiveNote(set.notes)
          : clip(set.notes);
      return `${setText(set, isMetric)}${note ? ` ("${note}")` : ""}`;
    })
    .join(", ");
}

/**
 * @param {Object} args
 * @param {string} args.liftType
 * @param {string} args.sessionDate YYYY-MM-DD, the day being logged.
 * @param {Array} args.todaySets This lift's sets today, in order (pending included).
 * @param {string[]} args.otherLiftsToday The day's other lifts, in order.
 * @param {boolean} [args.includeNotes] Applies to current and earlier sets.
 * @param {string} [args.sessionNote] The day's note so far.
 * @param {Array} args.parsedData The whole log.
 * @param {Object} [args.topLiftsByTypeAndReps]
 * @param {Object} [args.topLiftsByTypeAndRepsLast12Months]
 * @param {boolean} args.isMetric
 * @returns {{ context: string, hasSets: boolean }}
 */
export function buildLiftCoachContext({
  liftType,
  sessionDate,
  todaySets,
  otherLiftsToday = [],
  sessionNote = "",
  includeNotes = false,
  parsedData,
  topLiftsByTypeAndReps,
  topLiftsByTypeAndRepsLast12Months,
  isMetric,
}) {
  const today = (todaySets ?? []).filter(isRealSet);
  const lines = [`Lift: ${liftType}`, `Today: ${humanDate(sessionDate)}`];

  lines.push(
    today.length
      ? `Sets so far today, in order: ${describeSets(today, isMetric, includeNotes, true)}`
      : "No sets yet today.",
  );
  if (otherLiftsToday.length) {
    lines.push(`Other lifts today: ${otherLiftsToday.join(", ")}`);
  }
  const lifterNote = includeNotes && splitCoachReview(sessionNote).lifter;
  if (lifterNote)
    lines.push(`Lifter's note about today: "${clip(lifterNote, 240)}"`);

  // This lift's last sessions before today, newest first.
  const byDate = new Map();
  for (const entry of parsedData ?? []) {
    if (entry.liftType !== liftType || entry.date >= sessionDate) continue;
    if (!isRealSet(entry)) continue;
    if (!byDate.has(entry.date)) byDate.set(entry.date, []);
    byDate.get(entry.date).push(entry);
  }
  const recentDates = [...byDate.keys()]
    .sort()
    .reverse()
    .slice(0, RECENT_SESSIONS);
  if (recentDates.length) {
    lines.push("Recent sessions of this lift, newest first:");
    for (const date of recentDates) {
      lines.push(
        `  ${humanDate(date)} (${ago(date, sessionDate)}): ${describeSets(byDate.get(date), isMetric, includeNotes)}`,
      );
    }
  } else {
    lines.push("No earlier sessions of this lift.");
  }

  // Records, ignoring today's sets so a set just logged reads as new.
  const best = (table, reps) =>
    (table?.[liftType]?.[reps - 1] ?? []).find(
      (entry) => entry.date < sessionDate && (entry.weight ?? 0) > 0,
    );
  const records = RECORD_REPS.map((reps) => {
    const ever = best(topLiftsByTypeAndReps, reps);
    if (!ever) return null;
    const year = best(topLiftsByTypeAndRepsLast12Months, reps);
    // A 12-month "best" far under the lifetime one is usually a warm-up
    // (8@20kg on an empty bar) and only misleads.
    const yearCounts = year && toKgValue(year) >= toKgValue(ever) * 0.6;
    const yearText =
      yearCounts && year !== ever
        ? `, 12 months ${setText(year, isMetric)} (${humanDate(year.date)})`
        : "";
    return `  ${reps}RM: ever ${setText(ever, isMetric)} (${humanDate(ever.date)})${yearText}`;
  }).filter(Boolean);
  if (records.length) {
    lines.push("Best sets before today:");
    lines.push(...records);
  }

  // The comparisons, made here rather than by the model, which misreads
  // which of two weights is heavier often enough to matter mid-session.
  lines.push(
    ...describeJustLogged({
      today,
      parsedData,
      liftType,
      lastSession: recentDates[0] ? byDate.get(recentDates[0]) : null,
      lastSessionDate: recentDates[0] ?? null,
      sessionDate,
      everBest: (reps) => best(topLiftsByTypeAndReps, reps),
      yearBest: (reps) => best(topLiftsByTypeAndRepsLast12Months, reps),
      isMetric,
    }),
  );

  return { context: lines.join("\n"), hasSets: today.length > 0 };
}

// Always with the year: "Dec 2" alone reads as last week to a model, even
// when it was six years ago.
const HUMAN_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
function humanDate(ymd) {
  return HUMAN_DATE.format(new Date(`${ymd}T00:00:00Z`));
}

// How long before today a date was, in plain words, so a model never has to
// work out the gap itself.
function ago(ymd, todayYmd) {
  const days = getDaysBetweenYmd(ymd, todayYmd);
  if (!Number.isFinite(days)) return "";
  if (days < 60) return describeDaysAgo(days);
  if (days < 730) return `about ${Math.round(days / 30.4)} months ago`;
  return `about ${Math.round(days / 365.25)} years ago`;
}

function heaviest(sets) {
  return sets
    .filter((set) => (set.reps ?? 0) > 0)
    .reduce(
      (top, set) => (!top || toKgValue(set) > toKgValue(top) ? set : top),
      null,
    );
}

// Facts about the set just logged and the day so far, in plain words.
function describeJustLogged({
  today,
  parsedData,
  liftType,
  lastSession,
  lastSessionDate,
  sessionDate,
  everBest,
  yearBest,
  isMetric,
}) {
  const last = today.at(-1);
  if (!last) return [];
  const facts = [];
  const earlier = today.slice(0, -1);
  const lastText = setText(last, isMetric);

  if (isMissedSet(last)) {
    facts.push(`Just logged: ${lastText}, a missed attempt.`);
  } else {
    facts.push(`Just logged: ${lastText}.`);
    const reps = last.reps;
    const kg = toKgValue(last);
    const sameRepsToday = earlier.filter(
      (set) => set.reps === reps && toKgValue(set) >= kg - 0.01,
    );
    // The live request can precede the sheet acknowledgement. Sync alone
    // does not change the signature, so project the badge after it lands.
    const standout = findSessionBestSince(
      parsedData,
      today.map((set) => (set._pending ? { ...set, _pending: false } : set)),
      liftType,
      sessionDate,
    ).at(-1);
    const ever = reps <= 10 ? everBest(reps) : null;
    const year = reps <= 10 ? yearBest(reps) : null;
    const compare = (record) =>
      !record
        ? null
        : kg > toKgValue(record) + 0.01
          ? "beats"
          : Math.abs(kg - toKgValue(record)) <= 0.01
            ? "ties"
            : null;
    if (sameRepsToday.length) {
      facts.push(
        `It repeats a ${reps}-rep set at this weight or more from earlier today, so any best it sets was already set today.`,
      );
    } else if (compare(ever)) {
      facts.push(
        `It ${compare(ever)} the lifetime best ${reps}-rep set, ${setText(ever, isMetric)} on ${humanDate(ever.date)}.`,
      );
    } else if (standout) {
      const badge = getStandoutBadgeText(standout, sessionDate);
      facts.push(
        `Log badge for ${lastText}: "${badge}". Last matched by ${setText(standout.previous, isMetric)} on ${humanDate(standout.since)} (at least this weight and reps).`,
      );
    } else if (compare(year)) {
      facts.push(
        `It ${compare(year)} the 12-month best ${reps}-rep set, ${setText(year, isMetric)} on ${humanDate(year.date)}.`,
      );
    } else {
      facts.push(
        "It is not a best for its rep count; do not mention bests for it.",
      );
    }
  }

  const todayTop = heaviest(today);
  const lastTop = lastSession ? heaviest(lastSession) : null;
  if (todayTop && lastTop) {
    const diff = toKgValue(todayTop) - toKgValue(lastTop);
    const relation =
      Math.abs(diff) <= 0.01
        ? "the same weight as"
        : diff > 0
          ? "heavier than"
          : "lighter than";
    facts.push(
      `Heaviest set so far today, ${setText(todayTop, isMetric)}, is ${relation} the heaviest last session (${humanDate(lastSessionDate)}, ${ago(lastSessionDate, sessionDate)}), ${setText(lastTop, isMetric)}.`,
    );
  }
  const workSets = lastSession
    ? lastSession.filter(
        (set) => lastTop && toKgValue(set) >= toKgValue(lastTop) * 0.8,
      ).length
    : 0;
  if (workSets) {
    const todayWork = today.filter(
      (set) => lastTop && toKgValue(set) >= toKgValue(lastTop) * 0.8,
    ).length;
    facts.push(
      `Sets at 80% or more of last session's heaviest: ${todayWork} today, ${workSets} last session.`,
    );
  }
  return facts;
}

/**
 * A short fingerprint of a lift's sets today: the live line asks again only
 * when it changes. Escape the delimiter so an edited note cannot look
 * like another set appended to the previous signature.
 */
export function getLiftSetsSignature(sets, includeNotes = false) {
  return (sets ?? [])
    .filter(isRealSet)
    .map(
      (set) =>
        `${set.reps}@${set.weight}${set.unitType}:${String(
          includeNotes ? (set.notes ?? "") : "",
        )
          .replaceAll("%", "%25")
          .replaceAll("|", "%7C")}`,
    )
    .join("|");
}
