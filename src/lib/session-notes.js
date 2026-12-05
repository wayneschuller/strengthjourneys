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
