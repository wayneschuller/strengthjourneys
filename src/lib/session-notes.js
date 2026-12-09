/**
 * Session notes: a few words about a whole training day ("slept badly, squats
 * moved well anyway"), as opposed to a note on one set.
 *
 * A session note is an ordinary row of the lifter's sheet whose Lift Type is
 * "Session Note", with the words in Notes and Reps and Weight left blank:
 *
 *   2026-12-06 | Session Note |   |   | Done 12:02pm. 80 minutes, felt strong
 *
 * The Lift Type is written on every note row, never left blank to inherit,
 * and a note row never changes the lift the rows below it inherit: a note can
 * sit between two sets of one lift and the second set still belongs to it.
 * The parser takes these rows out of the lifts (like weigh-ins, see
 * src/lib/bodyweight.js), so PRs, tonnage, session counts and streaks never
 * see them. A day may hold several, read in sheet order.
 */

/** The lift type the app writes on a session note row. */
export const SESSION_NOTE_LIFT_TYPE = "Session Note";

// Names a lifter might type for a session note, compared with case, spaces
// and punctuation set aside ("Workout notes", "session-note").
const SESSION_NOTE_NAMES = new Set([
  "sessionnote",
  "sessionnotes",
  "workoutnote",
  "workoutnotes",
]);

/** Is this lift-type cell a session note rather than a lift? */
export function isSessionNoteLiftType(liftType) {
  if (liftType == null || liftType === "") return false;
  const key = String(liftType)
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return SESSION_NOTE_NAMES.has(key);
}

/**
 * The notes of each day, oldest day first, each day's notes in sheet order.
 *
 * @param {Array<{date: string, notes?: string}>} entries Session note rows.
 * @returns {Map<string, string[]>} date -> note texts.
 */
export function groupSessionNotesByDate(entries) {
  const byDate = new Map();
  if (!Array.isArray(entries)) return byDate;
  const sorted = [...entries].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || (a.rowIndex ?? 0) - (b.rowIndex ?? 0),
  );
  for (const entry of sorted) {
    const text = String(entry.notes ?? "").trim();
    if (!text) continue;
    if (!byDate.has(entry.date)) byDate.set(entry.date, []);
    byDate.get(entry.date).push(text);
  }
  return byDate;
}

/**
 * The /log coach's review, when the lifter saves it, goes at the end of the
 * day's note after this line, so the sheet stays one readable note per day:
 *
 *   Felt strong, squats moved well.
 *
 *   AI suggestion:
 *   Best squat volume in a month...
 *
 * Reviews saved before Dec 10 2026 were headed "SJ AI Coach review:" or
 * "Coach review:", so those still read.
 */
export const COACH_REVIEW_HEADING = "AI suggestion:";

const COACH_REVIEW_SPLIT =
  /(?:^|\n)[ \t]*(?:AI suggestion|(?:SJ AI )?Coach review):[ \t]*(?:\n|$)/i;

/**
 * Splits a note into the lifter's own words and a saved coach review, so the
 * AI never quotes its own earlier review back as the lifter's.
 *
 * @param {string} text
 * @returns {{ lifter: string, coach: string }}
 */
export function splitCoachReview(text) {
  const value = String(text ?? "");
  const match = COACH_REVIEW_SPLIT.exec(value);
  if (!match) return { lifter: value.trim(), coach: "" };
  return {
    lifter: value.slice(0, match.index).trim(),
    coach: value.slice(match.index + match[0].length).trim(),
  };
}

/**
 * The note with this review at its end, replacing any review saved before.
 *
 * @param {string} noteText The day's note as it stands ("" for none).
 * @param {string} review
 */
export function withCoachReview(noteText, review) {
  const { lifter } = splitCoachReview(noteText);
  const body = `${COACH_REVIEW_HEADING}\n${String(review).trim()}`;
  return lifter ? `${lifter}\n\n${body}` : body;
}
