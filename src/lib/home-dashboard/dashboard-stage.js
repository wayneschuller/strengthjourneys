/**
 * Home dashboard staging rules.
 *
 * The dashboard needs two related but distinct concepts:
 * - starterSheetState: whether the linked sheet still looks like the legacy
 *   onboarding example
 * - dashboardStage: which home-dashboard experience should be shown
 *
 * Keep this logic centralized so analytics and UI stay in sync.
 *
 * Stage taxonomy:
 * - `starter_sample`: the linked sheet is still in first-run setup, either
 *   empty or still showing the legacy auto-provisioned sample
 * - `first_real_week`: at least one real session exists, and the log is still within its first 7-day window
 * - `first_month`: early real data, enough to coach but not enough to compare meaningfully
 * - `early_base`: real training base exists; some mature visualizations can unlock
 * - `established`: enough history for the full dashboard experience
 */

import { isRememberedBest } from "@/lib/remembered-bests";

// Stage boundaries, exported so the Long Game card can tell a new lifter exactly
// what the next threshold is instead of promising vaguely that things "unlock
// with more history". Changing a number here changes the promise the UI makes.
export const FIRST_WEEK_SPAN_DAYS = 7;
export const FIRST_MONTH_MAX_SESSIONS = 20;
export const EARLY_BASE_MAX_SESSIONS = 60;

// A best typed in from memory is a record, not a session.
function toEntries(parsedData) {
  return Array.isArray(parsedData)
    ? parsedData.filter((entry) => !isRememberedBest(entry))
    : [];
}

/**
 * Count unique training sessions in parsedData.
 *
 * @param {Array|null|undefined} parsedData
 * @returns {number}
 */
export function getSessionCount(parsedData) {
  const uniqueDates = new Set();
  toEntries(parsedData).forEach((entry) => {
    if (entry?.date) uniqueDates.add(entry.date);
  });
  return uniqueDates.size;
}

/**
 * Days between the first and last logged session. Zero for a single session.
 *
 * @param {Array|null|undefined} parsedData
 * @returns {number}
 */
export function getTrainingSpanDays(parsedData) {
  const uniqueDates = Array.from(
    new Set(
      toEntries(parsedData)
        .map((entry) => entry?.date)
        .filter(Boolean),
    ),
  ).sort();

  if (uniqueDates.length <= 1) return 0;

  const firstDate = new Date(`${uniqueDates[0]}T00:00:00`);
  const lastDate = new Date(`${uniqueDates[uniqueDates.length - 1]}T00:00:00`);
  const diffMs = lastDate.getTime() - firstDate.getTime();

  return Math.max(0, Math.floor(diffMs / 86400000));
}

/**
 * Detect whether the currently linked sheet still looks like the legacy
 * auto-provisioned starter sample.
 *
 * @param {object} params
 * @param {Array|null|undefined} params.parsedData
 * @param {number|null|undefined} params.rawRows
 * @param {{filename?: string}|null|undefined} params.sheetInfo
 * @returns {"starter_sample"|"active_sheet"}
 */
export function detectStarterSheetState({
  parsedData,
  rawRows,
  sheetInfo,
} = {}) {
  const entries = toEntries(parsedData);
  const sessionCount = getSessionCount(parsedData);
  const firstEntry = entries[0] ?? null;
  const lowerFilename = sheetInfo?.filename?.toLowerCase?.() ?? "";
  const uniqueDates = new Set(
    entries.map((entry) => entry?.date).filter(Boolean),
  );
  const uniqueLiftTypes = new Set(
    entries.map((entry) => entry?.liftType).filter(Boolean),
  );
  const allEntriesMatchSeed =
    entries.length >= 1 &&
    entries.every(
      (entry) =>
        entry?.liftType === "Back Squat" &&
        entry?.reps === 5 &&
        ((entry?.weight === 20 && entry?.unitType === "kg") ||
          (entry?.weight === 45 && entry?.unitType === "lb")),
    );

  // This heuristic is intentionally strict. We only want to call something a
  // legacy starter sample when it still closely resembles the old
  // auto-provisioned example, not merely because the user is new.
  //
  // Older starter sheets seeded a single Back Squat session at 3x5@20kg or
  // 3x5@45lb, which arrives in parsedData as multiple rows on the
  // same date. Match that exact shape so the onboarding dashboard only treats
  // real rows as sample data when they have not been personalized.
  const looksLikeSeededSample =
    entries.length <= 4 &&
    sessionCount === 1 &&
    uniqueDates.size === 1 &&
    uniqueLiftTypes.size === 1 &&
    rawRows != null &&
    rawRows <= 5 &&
    firstEntry?.liftType === "Back Squat" &&
    allEntriesMatchSeed &&
    !lowerFilename.includes("sample") &&
    !lowerFilename.includes("demo");

  return looksLikeSeededSample ? "starter_sample" : "active_sheet";
}

/**
 * Derive the current home-dashboard stage from the linked sheet and parsed
 * lifting data.
 *
 * This is the main entrypoint for home-dashboard staging. It returns both the
 * newer `dashboardStage` orchestration signal and the older
 * `dataMaturityStage` compatibility signal used by existing card components.
 *
 * @param {object} params
 * @param {Array|null|undefined} params.parsedData
 * @param {number|null|undefined} params.rawRows
 * @param {{filename?: string}|null|undefined} params.sheetInfo
 * @returns {{
 *   dashboardStage: "starter_sample"|"first_real_week"|"first_month"|"early_base"|"established",
 *   starterSheetState: "starter_sample"|"active_sheet",
 *   sessionCount: number,
 *   dataMaturityStage: "no_sessions"|"first_week"|"first_month"|"mature",
 * }}
 */
export function getDashboardStage({ parsedData, rawRows, sheetInfo } = {}) {
  const sessionCount = getSessionCount(parsedData);
  const trainingSpanDays = getTrainingSpanDays(parsedData);
  const starterSheetState = detectStarterSheetState({
    parsedData,
    rawRows,
    sheetInfo,
  });

  // `dataMaturityStage` is the legacy coarse-grained signal already consumed by
  // several dashboard cards. `dashboardStage` is the newer orchestration layer
  // that drives onboarding behavior, copy, and analytics.

  if (starterSheetState === "starter_sample") {
    return {
      dashboardStage: "starter_sample",
      starterSheetState,
      sessionCount,
      dataMaturityStage: "first_week",
    };
  }

  // A headers-only new sheet has no real sessions yet. Keep it in the
  // starter-style experience until the first real session is logged.
  if (sessionCount === 0) {
    return {
      dashboardStage: "starter_sample",
      starterSheetState,
      sessionCount,
      dataMaturityStage: "no_sessions",
    };
  }

  // Treat "first real week" as the first 7-day window after the first real
  // session: day 0 through day 6. Once the log reaches day 7, users have
  // entered week two even if they only have a handful of sessions.
  if (sessionCount > 0 && trainingSpanDays < FIRST_WEEK_SPAN_DAYS) {
    return {
      dashboardStage: "first_real_week",
      starterSheetState,
      sessionCount,
      dataMaturityStage: "first_week",
    };
  }

  if (sessionCount <= FIRST_MONTH_MAX_SESSIONS) {
    return {
      dashboardStage: "first_month",
      starterSheetState,
      sessionCount,
      dataMaturityStage: "first_month",
    };
  }

  if (sessionCount <= EARLY_BASE_MAX_SESSIONS) {
    return {
      dashboardStage: "early_base",
      starterSheetState,
      sessionCount,
      dataMaturityStage: "mature",
    };
  }

  return {
    dashboardStage: "established",
    starterSheetState,
    sessionCount,
    dataMaturityStage: "mature",
  };
}
