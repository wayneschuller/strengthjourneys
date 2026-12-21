/**
 * A few words about an imported history, for the moments we ask an athlete
 * to let Google save it: the Drive primer before consent, and the repair
 * prompt when the Drive box came back unticked.
 *
 * Only for a real history brought in from an app or a spreadsheet. Best lifts
 * typed from memory, or a handful of sessions, get the plain copy.
 *
 * What it may say is deliberately narrow: the app's name, how many sets, and
 * how long the history spans. Those are facts the athlete just handed over
 * and saw on the import screen. Never weights, bodyweight, gaps, streaks or
 * anything that reads like we studied them. It runs in the browser on data
 * that has not left it.
 *
 * Pure, so it can be checked against real exports in Node.
 */

import { getImportSource, IMPORT_SOURCES } from "@/lib/import/import-sources";

// Enough training to be a history rather than a test file.
const MIN_SETS = 50;
const MIN_TRAINING_DAYS = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

function spanPhrase(firstDate, lastDate) {
  const first = Date.parse(firstDate);
  const last = Date.parse(lastDate);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) {
    return null;
  }
  const days = (last - first) / DAY_MS;
  const years = Math.floor(days / 365.25);
  if (years >= 2) return { lower: `${years} years`, title: `${years} Years` };
  // Under two years counts in months, so the phrase always follows "your"
  // and takes "are": never "your a year of training is".
  const months = Math.floor(days / 30.44);
  if (months >= 3) {
    return { lower: `${months} months`, title: `${months} Months` };
  }
  return null;
}

/**
 * @param {{ entries?: Array<{date: string}>, formatId?: string, formatName?: string }} input
 * @returns {null | {
 *   appName: string | null,
 *   setsLabel: string,       // "3,412 sets"
 *   history: string,         // "4 years of Hevy training" / "312 sets from Hevy"
 *   historyTitle: string,    // "4 Years of Hevy Training" / "312 Sets From Hevy"
 * }}
 */
export function buildImportSaveStory({ entries, formatId, formatName } = {}) {
  if (!Array.isArray(entries) || entries.length < MIN_SETS) return null;

  const source = getImportSource({ formatId, formatName });
  if (!source || source.typedIn) return null;

  let first = null;
  let last = null;
  const days = new Set();
  for (const entry of entries) {
    const date = entry?.date;
    if (!date) continue;
    days.add(date);
    if (first === null || date < first) first = date;
    if (last === null || date > last) last = date;
  }
  if (days.size < MIN_TRAINING_DAYS) return null;

  // Name only apps we know. A Strength Journeys file is usually the
  // athlete's own sheet, so it gets none: "4 years of training", not "of
  // Strength Journeys training". Neither does a format we could not place.
  const appName =
    source.id !== "strength-journeys" &&
    IMPORT_SOURCES.some((known) => known.id === source.id)
      ? source.name
      : null;

  const setsLabel = `${entries.length.toLocaleString()} sets`;
  const span = spanPhrase(first, last);

  if (span) {
    return {
      appName,
      setsLabel,
      history: `${span.lower} of ${appName ? `${appName} ` : ""}training`,
      historyTitle: `${span.title} of ${appName ? `${appName} ` : ""}Training`,
    };
  }
  return {
    appName,
    setsLabel,
    history: appName ? `${setsLabel} from ${appName}` : `${setsLabel}`,
    historyTitle: appName
      ? `${entries.length.toLocaleString()} Sets From ${appName}`
      : `${entries.length.toLocaleString()} Sets`,
  };
}
