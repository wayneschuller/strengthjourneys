/**
 * Missed sets: a set logged with 0 reps is a missed attempt at that weight.
 *
 * This is the convention lifters already use in their sheets, most often for
 * a heavy single in training or a meet attempt that did not go up, with the
 * story in the note. A set of several reps that ran out early is logged as
 * the reps actually made, not as a miss, so 0 reps only ever means "the
 * attempt did not go up". Nothing new is stored: the row is a normal row with
 * 0 in the Reps column, so it survives export and every other app.
 *
 * A miss predicts nothing about strength. e1RM, PRs, progression and the
 * charts skip it; the log and session summaries show it as "Missed".
 */

export const MISSED_SET_LABEL = "Missed";

/**
 * @param {{reps?: number}} entry - A lift entry or set.
 * @returns {boolean} True when the set is a missed attempt (0 reps).
 */
export function isMissedSet(entry) {
  return entry?.reps === 0;
}

/**
 * A set as short text: "5@100kg", or "Missed 100kg" for a miss. A run of
 * identical sets gets a count in front: "3×5@100kg", "2× missed 100kg".
 *
 * @param {Object} args
 * @param {number} args.reps
 * @param {number|string} args.weight - Display weight, already converted.
 * @param {string} [args.unit]
 * @param {number} [args.count]
 * @returns {string}
 */
export function formatSetText({ reps, weight, unit = "", count = 1 }) {
  if (reps === 0) {
    return count > 1
      ? `${count}× missed ${weight}${unit}`
      : `${MISSED_SET_LABEL} ${weight}${unit}`;
  }
  return count > 1
    ? `${count}×${reps}@${weight}${unit}`
    : `${reps}@${weight}${unit}`;
}
