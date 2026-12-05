/**
 * The log session as plain text, for the "Copy today's session" button: the
 * athlete pastes it into whatever AI or chat they like, so it has to read on
 * its own with no app around it.
 *
 * One heading line with the date, then one line per lift with every set in
 * the order it was logged: "Back Squat: 5@100kg, 5@105kg, 3@110kg (PR)". A
 * note follows the set it belongs to, in full, since notes hold the story.
 * Missed attempts (0 reps) stay in as "Missed 110kg". Sets still on their way
 * to the sheet are left out, so the text matches what the sheet will hold.
 *
 * Kept apart from the in-app AI review prompt on purpose: that prompt speaks
 * to our coach, this text speaks to whoever the athlete pastes it to.
 */

import { getLongReadableDateString } from "@/lib/date-utils";
import { formatSetText, isMissedSet } from "@/lib/missed-sets";
import { getDisplayWeight } from "@/lib/processing-utils";

/**
 * @param {Object} args
 * @param {string} args.sessionDate - "YYYY-MM-DD".
 * @param {Object<string, Array>} args.sessionLiftsWithPending - Sets by lift type.
 * @param {boolean} args.isMetric - The athlete's preferred unit.
 * @returns {string} The session as text, or "" when there is nothing to copy.
 */
export function buildSessionCopyText({
  sessionDate,
  sessionLiftsWithPending,
  isMetric,
}) {
  const liftLines = Object.entries(sessionLiftsWithPending ?? {})
    .map(([liftType, sets]) => {
      const setTexts = (Array.isArray(sets) ? sets : [])
        .filter((set) => !set._pending)
        .map((set) => formatCopySet(set, isMetric))
        .filter(Boolean);
      return setTexts.length > 0 ? `${liftType}: ${setTexts.join(", ")}` : null;
    })
    .filter(Boolean);

  if (liftLines.length === 0) return "";

  const readableDate = getLongReadableDateString(sessionDate) ?? sessionDate;
  return [`Lifting session, ${readableDate}`, "", ...liftLines].join("\n");
}

function formatCopySet(set, isMetric) {
  const reps = set.reps ?? 0;
  const weight = set.weight ?? 0;
  if (reps <= 0 && !isMissedSet(set)) return null;

  let text;
  if (weight > 0) {
    const { value, unit } = getDisplayWeight(set, isMetric);
    text = formatSetText({ reps, weight: formatNumber(value), unit });
  } else if (reps > 0) {
    // A bodyweight set: the reps are the whole story.
    text = `${reps} reps`;
  } else {
    return null;
  }

  if (set.isHistoricalPR && !isMissedSet(set)) text += " (PR)";

  const note = typeof set.notes === "string" ? set.notes.trim() : "";
  if (note) text += ` [note: ${note.replace(/\s+/g, " ")}]`;

  return text;
}

function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return String(Math.round(n * 10) / 10);
}
