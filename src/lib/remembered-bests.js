/**
 * Bests an athlete typed in from memory (see quick-lifts-entry.js). They are
 * saved to the sheet as ordinary rows, so the note is what tells them apart: a
 * remembered best counts for ranks and records, but it was never a session, so
 * it must not count as one or as last time's work.
 */

export const REMEMBERED_BEST_NOTE = "Best entered from memory";

export function isRememberedBest(entry) {
  return entry?.notes === REMEMBERED_BEST_NOTE;
}
