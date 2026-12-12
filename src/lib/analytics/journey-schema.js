// Keep the wire format small. Details are categories, never input values.
export const journeyEvents = new Set(
  `page demo slider calculator age sex bodyweight units
bench squat deadlift press stepper general gym barbell powerlifting unlock_gym unlock_barbell unlock_powerlifting
copy shared_arrival save_seen save_click import_seen import_click picker file invalid_file import_error imported
typed_preview quick_input signin_seen signin_click primer google signed_in linked read import_source
second_lift three_lifts second_page second_tool third_tool`.split(/\s+/),
);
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
