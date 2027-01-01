/**
 * LocalStorage key constants – single source of truth.
 * Import from here when reading/writing localStorage to avoid typos and collisions.
 *
 *
 * Common `usehooks-ts` patterns:
 * - **Read/write preference with `useLocalStorage` (SSR‑safe)**:
 *   - Use `initializeWithValue: false` so the hook doesn’t touch `window` during SSR.
 *   - Example:
 *     const [isMetricPreference, setIsMetricPreference] = useLocalStorage(
 *       LOCAL_STORAGE_KEYS.CALC_IS_METRIC,
 *       false,
 *       { initializeWithValue: false },
 *     );
 *
 * - **Read‑only value with `useReadLocalStorage` (SSR‑safe)**:
 *   - Also pass `{ initializeWithValue: false }` and provide a fallback.
 *   - Example:
 *     const e1rmFormula =
 *       useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, { initializeWithValue: false }) ??
 *       "Brzycki";
 *
 * We also have a dedicated hook, `useStateFromQueryOrLocalStorage`, for values that should be
 * both persisted in localStorage and shareable via URL query params (calculators, biodata, etc.).
 *
 * Following these patterns keeps pages SSR‑safe and avoids hydration warnings while still
 * benefiting from client‑side persistence.
 */

export const LOCAL_STORAGE_KEYS = {
  // Theme
  THEME: "theme",
  SHOW_BACKGROUND: "sj-show-background",
  ANIMATED_BACKGROUND: "sj-animated-background",

  // Rewards
  SEEN_REWARD_ANNOUNCEMENTS: "SJ_seenRewardAnnouncements",

  // Lift colors
  LIFT_COLOR_OVERRIDES: "liftColorOverrides",

  // Selected lifts (use getSelectedLiftsKey helper for demo vs auth)
  SELECTED_LIFTS: "selectedLifts",
  SELECTED_LIFTS_DEMO: "selectedLifts_demoMode",

  // E1RM calculator
  REPS: "reps",
  WEIGHT: "weight",
  FORMULA: "formula",
  WARMUP_REPS: "warmupReps",
  WARMUP_WEIGHT: "warmupWeight",
  CALC_IS_METRIC: "calcIsMetric",

  // Warm-up calculator
  WARMUPS_BAR_TYPE: "SJ_WarmupsBarType",
  WARMUPS_PLATE_PREFERENCE: "SJ_WarmupsPlatePreference",
  WARMUPS_SET_COUNT: "SJ_WarmupsSetCount",

  // Athlete biodata
  ATHLETE_AGE: "AthleteAge",
  ATHLETE_SEX: "AthleteSex",
  ATHLETE_BODY_WEIGHT: "AthleteBodyWeight",
  ATHLETE_LIFT_TYPE: "AthleteLiftType",
  ATHLETE_HEIGHT: "AthleteHeight",
  // The newest weigh-in from the lifter's sheet that bodyweight was last set
  // from ("2026-11-14|84.20"), so a new weigh-in updates it once and a
  // what-if on a calculator slider is left alone until the next one.
  ATHLETE_BODY_WEIGHT_SYNCED_WEIGH_IN: "SJ_bodyWeightSyncedWeighIn",
  // The Monday ("2026-11-09") of the week the dashboard's weigh-in nudge was
  // put away, so it stays away for the rest of that week only.
  WEIGH_IN_NUDGE_DISMISSED_WEEK: "SJ_weighInNudgeDismissedWeek",
  // Set to "1" when the user (or a shared URL) explicitly provides a unit preference.
  // Prevents the data-driven auto-init from overriding an intentional choice.
  UNIT_PREFERENCE_SET: "SJ_unitPreferenceSet",

  // Best lifts a signed-out visitor typed in on a strength standards page
  // ({ values, when }), kept on this device so a return visit opens with them
  // filled in. Never sent anywhere until the athlete signs in and saves.
  QUICK_LIFTS_DRAFT: "SJ_quickLiftsDraft",

  // Google Sheet / data source
  SHEET_INFO: "SJ_sheetInfo",
  // The lifter closed sheet setup without a sheet, so it stops opening itself.
  // The stored name is from when closing setup also switched on demo data.
  SHEET_SETUP_DISMISSED: "SJ_signedInDemoMode",
  // Until when the signed-in, no-sheet welcome banner stays hidden ("Not now", rest of today).
  SHEET_SETUP_BANNER_SNOOZED_UNTIL: "SJ_sheetSetupBannerSnoozedUntil",
  // Marks a browser that has completed (or attempted) a Google sign-in before.
  // Read at module load to suppress the sign-in education dialog for returners.
  SIGNED_IN_BEFORE: "SJ_signedInBefore",
  // The signed-in lifter's name, email and picture (never a token) while this
  // browser holds a session, cleared once the server confirms a sign-out.
  // Lets ResilientSession tell a dropped session request from a real
  // sign-out, and open the app offline as the lifter rather than the demo.
  SESSION_EXPECTED: "SJ_sessionExpected",
  // The last read of the linked sheet, so the app opens on the lifter's own
  // log with no connection (see sheet-local-cache.js). Cleared on sign-out.
  SHEET_CACHE: "SJ_sheetCache",
  // Prefix for the log's unsent changes, one record per tab and sheet (see
  // log-sync-persistence.js). Cleared on sign-out.
  LOG_OUTBOX: "SJ_logOutbox",
  // Rare recovery rail only: stores the interrupted save intent long enough to
  // resume after Google re-consent. Do not expand this into a general workflow
  // state machine.
  PENDING_SHEET_ACTION: "SJ_pendingSheetAction",
  DISMISSED_DATA_QUALITY_WARNINGS: "SJ_dismissedDataQualityWarnings",
  // Strength Unwrapped season: when the lifter last closed the banner, and the
  // recap year they last watched with their own data.
  RECAP_BANNER_SNOOZED_AT: "SJ_recapBannerSnoozedAt",
  RECAP_VIEWED_YEAR: "SJ_recapViewedYear",
  SSID: "ssid", // deprecated — migrated to SHEET_INFO
  SHEET_URL: "sheetURL", // deprecated — migrated to SHEET_INFO
  SHEET_FILENAME: "sheetFilename", // deprecated — migrated to SHEET_INFO

  // 1000 lb club
  THOUSAND_SQUAT: "SJ_thousand_squat",
  THOUSAND_BENCH: "SJ_thousand_bench",
  THOUSAND_DEADLIFT: "SJ_thousand_deadlift",

  // 200/300/400/500 strength club
  STRENGTH_CLUB_PRESS: "SJ_strength_club_press",
  STRENGTH_CLUB_BENCH: "SJ_strength_club_bench",
  STRENGTH_CLUB_SQUAT: "SJ_strength_club_squat",
  STRENGTH_CLUB_DEADLIFT: "SJ_strength_club_deadlift",

  // Plate milestones (1/2/3/4 plate club)
  PLATE_MILESTONE_PRESS: "SJ_plate_milestone_press",
  PLATE_MILESTONE_BENCH: "SJ_plate_milestone_bench",
  PLATE_MILESTONE_SQUAT: "SJ_plate_milestone_squat",
  PLATE_MILESTONE_DEADLIFT: "SJ_plate_milestone_deadlift",
  PLATE_MILESTONE_MODE: "SJ_plate_milestone_mode",

  // Gorilla comparison
  GORILLA_IS_METRIC: "SJ_gorilla_is_metric",
  GORILLA_BENCH: "SJ_gorilla_bench",

  // Playlist leaderboard
  PLAYLIST_VOTES: "SJ_playlistVotes",
  SAVED_PLAYLISTS: "SJ_savedPlaylists",
  REPORTED_PLAYLISTS: "SJ_reportedPlaylists",

  // Visualizer
  TIME_RANGE: "SJ_timeRange",
  SHOW_LABEL_VALUES: "SJ_showLabelValues",
  VIS_MINI_SHOW_STANDARDS: "SJ_VisMiniShowStandards",
  VIS_MINI_SHOW_BODYWEIGHT_MULTIPLES: "SJ_VisMiniShowBodyweightMultiples",

  // AI assistant
  USER_LIFTING_METADATA: "userLiftingMetadata-selected-options",
  SHARE_BIO_DETAILS_AI: "SJ_ShareBioDetailsAI",
  // The SJ AI Coach's live line per lift on /log, for one day: { date, lines }.
  LOG_COACH_LINES: "SJ_LogCoachLines",
  LOG_COACH_PLAN: "SJ_LogCoachPlan",
  LOG_COACH_PLAN_COMPARE: "SJ_LogCoachPlanCompare",
  LOG_COACH_NEXT_PLAN: "SJ_LogCoachNextPlan",
  LOG_COACH_GUIDED_WORDS: "SJ_LogCoachGuidedWords",
  LOG_COACH_NEXT_PLAN_COMPARE: "SJ_LogCoachNextPlanCompare",
  // Catalog ID from lib/ai/chat-model-catalog.js; the server re-validates it.
  AI_CHAT_MODEL: "SJ_AIChatModel",
  // The adaptive opening chips this browser showed lately, so a returning
  // athlete gets fresh ones (hooks/use-opening-suggestion-tracking.js).
  AI_RECENT_OPENING_CHIPS: "SJ_AIRecentOpeningChips",

  // Session analysis – creative ratings cache (per date, auth only)
  SESSION_RATING_CACHE: "sj-session-rating-cache",

  // Analyzer
  HEATMAP_VIEW_MODE: "SJ_heatmapViewMode",

  // Changelog: date of the newest entry this browser has seen, which the
  // "What's new" dot compares against the newest one shipped.
  CHANGELOG_SEEN: "SJ_changelogSeen",

  // Gym timer
  // Repeating ping interval in seconds; 0 means the clock runs silently. The
  // clock always counts forward, so these are nudges along the way rather than
  // a rest period to obey.
  TIMER_PING_INTERVAL: "SJ_timerPingInterval",
  LOG_REST_SECONDS: "SJ_logRestSeconds",
  TIMER_MUTED: "SJ_timerMuted",

  // Analytics flags
  // UTC month ("2027-01") this browser last clicked a Buy Me a Coffee link, so
  // repeat clicks count as one browser (lib/coffee-telemetry.js).
  COFFEE_CLICK_MONTH: "SJ_coffeeClickMonth",
  HOME_DASHBOARD_FIRST_VIEW_TRACKED: "SJ_homeDashboardFirstViewTracked",
  HOME_DASHBOARD_LAST_TRACKED_STAGE: "SJ_homeDashboardLastTrackedStage",
  HOME_DASHBOARD_IMPORT_NUDGE_DISMISSED: "SJ_homeDashboardImportNudgeDismissed",
  // The import the repeat-import banner was dismissed after (its checked-at
  // time, per linked sheet). The banner returns once a newer import replaces it.
  HOME_DASHBOARD_REPEAT_IMPORT_DISMISSED:
    "SJ_homeDashboardRepeatImportDismissed",
  // Which ranked story the dashboard greeting shows next; advances on every visit.
  HOME_DASHBOARD_STORY_CURSOR: "SJ_homeDashboardStoryCursor",
  // Classic lifts the story of the day has already shown (date|lift ids), so
  // every memory gets a turn before any repeats. Emptied once all are seen.
  HOME_DASHBOARD_CLASSICS_SEEN: "SJ_homeDashboardClassicsSeen",
  // Cached copy of the authenticated user's KV-backed recurring-import profile.
  // Contains workflow freshness only, never filenames or lifting data.
  IMPORT_PROFILE: "SJ_importProfile",
};

export const SESSION_STORAGE_KEYS = {
  FEEDBACK_TRIGGER_LABEL_INDEX: "sj-feedback-trigger-label-index",
  FEEDBACK_GIVEN: "sj-feedback-given",
  ARTICLE_FEEDBACK_PREFIX: "article_feedback_",
};

/**
 * Returns a localStorage key scoped to a specific linked Google Sheet.
 *
 * Some dashboard state must follow the active sheet rather than the browser
 * profile. Otherwise a brand-new or switched sheet can inherit UI state from a
 * completely different training history, which is especially confusing during
 * onboarding. When no ssid exists yet we fall back to the base key.
 *
 * @param {string} baseKey
 * @param {string|null|undefined} ssid
 * @returns {string}
 */
export const getSheetScopedStorageKey = (baseKey, ssid) => {
  if (!ssid) return baseKey;
  return `${baseKey}:${ssid}`;
};

/**
 * Returns the appropriate selected lifts key based on auth status and optional prefix.
 * Use a prefix when the lift selector is scoped to a specific component (e.g. "visualizer").
 * @param {string} dataSource - From useUserLiftingData; "demo" keeps its own selection
 * @param {string|null} [prefix] - Optional prefix for component-scoped keys (e.g. "visualizer" → "visualizer_selectedLifts")
 * @returns {string}
 */
export const getSelectedLiftsKey = (dataSource, prefix = null) => {
  if (prefix) {
    return dataSource === "demo"
      ? `${prefix}_selectedLifts_demo`
      : `${prefix}_selectedLifts`;
  }
  return dataSource === "demo"
    ? LOCAL_STORAGE_KEYS.SELECTED_LIFTS_DEMO
    : LOCAL_STORAGE_KEYS.SELECTED_LIFTS;
};
