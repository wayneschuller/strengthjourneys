// Browser code / legacy KV field -> permanent KV event name. See docs/agents/kv-funnel-review.md.
// Preserve published names. A change of meaning requires a new event.
export const storedEventNames = Object.freeze({
  page: "page_viewed",
  demo: "demo_page_viewed",
  slider: "slider_value_changed",
  calculator: "calculator_input_edited",
  age: "age_input_edited",
  sex: "sex_option_selected",
  bodyweight: "bodyweight_input_edited",
  units: "weight_unit_changed",
  bench: "bench_press_adjusted",
  squat: "squat_adjusted",
  deadlift: "deadlift_adjusted",
  press: "overhead_press_adjusted",
  stepper: "weight_step_button_clicked",
  general: "general_population_ring_selected",
  gym: "gym_goers_ring_selected",
  barbell: "barbell_lifters_ring_selected",
  powerlifting: "powerlifting_culture_ring_selected",
  unlock_gym: "gym_goers_ring_unlocked",
  unlock_barbell: "barbell_lifters_ring_unlocked",
  unlock_powerlifting: "powerlifting_culture_ring_unlocked",
  copy: "strength_result_copied",
  shared_arrival: "shared_result_opened",
  rank_seen: "rank_lifts_cta_visible",
  rank_click: "rank_lifts_cta_clicked",
  rank_invalid: "rank_lifts_validation_failed",
  rank_result_seen: "quick_lift_ranking_headline_visible",
  circles_result_seen: "percentile_chart_visible_after_lift_edit",
  club_result_seen: "personal_thousand_pound_club_verdict_visible",
  preview_edit: "typed_lifts_edit_requested",
  preview_clear: "typed_lifts_clear_requested",
  save_seen: "save_cta_visible",
  save_click: "save_cta_clicked",
  import_seen: "import_cta_visible",
  import_click: "import_cta_clicked",
  picker: "import_file_picker_requested",
  file: "import_file_supplied",
  invalid_file: "import_file_extension_rejected",
  import_error: "import_processing_failed",
  imported: "import_file_preview_created",
  typed_preview: "typed_lifts_preview_created",
  quick_input: "quick_lift_input_edited",
  signin_seen: "sign_in_cta_visible",
  signin_click: "sign_in_cta_clicked",
  primer: "drive_primer_requested",
  primer_dismissed: "drive_primer_dismissed",
  google: "google_sign_in_started",
  signed_in: "authenticated_browser_returned",
  linked: "sheet_link_observed",
  read: "sheet_read_succeeded",
  import_source: "import_source_guide_viewed",
  second_lift: "two_distinct_lifts_adjusted",
  three_lifts: "three_distinct_lifts_adjusted",
  second_page: "second_distinct_page_viewed",
  second_tool: "second_distinct_tool_viewed",
  third_tool: "third_distinct_tool_viewed",
});
export const journeyEvents = new Set(Object.keys(storedEventNames));
export const journeyId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export const maxEvents = 160;
export const idle = 30 * 60 * 1000;
export const pagePattern = /^\/(?:[a-z0-9-]{1,80}(?:\/[a-z0-9-]{1,100})?)?$/;
export const detailPattern = /^[a-z0-9_-]{0,64}$/i;
export const devices = ["mobile", "tablet", "desktop"];
export const sources = [
  "google",
  "search",
  "paid",
  "social",
  "referral",
  "direct",
  "internal",
  "shared",
];
export function journeyPrefix(env = process.env.VERCEL_ENV) {
  return env === "production" ? "sj:journey:prod" : "sj:journey:dev";
}
