/**
 * The models behind the gated /log coach (see lib/user-entitlements.js).
 *
 * While the coach is tried, every feature runs two models side by side and
 * labels each answer: Sonnet, the coach itself, and a much cheaper model
 * being weighed against it (DeepSeek V4.1 Flash 1214, chosen Dec 21 2026
 * after replaying real sessions: about a twentieth of Sonnet's price per
 * live line, and close on quality). Sonnet's answer is the one the page acts
 * on (goals, the plan's targets); the other is shown beside it to compare.
 *
 * The compare model is not in the chat catalog, so the public chat never
 * offers it. Safe to import in the browser: no provider code here.
 */

import { findChatModel } from "@/lib/ai/chat-model-catalog";

export const LOG_COACH_PRIMARY_MODEL_ID = "claude-sonnet-5.6";

export const LOG_COACH_COMPARE_MODEL = {
  id: "deepseek-v4.1-flash-1214",
  label: "DeepSeek V4.1 Flash 1214",
  provider: "deepseek",
  gatewayId: "deepseek/deepseek-v4.1-flash-1214",
  blurb: "Quick and cheap, tried against Sonnet",
  openWeights: true,
  cost: "Lowest cost",
  access: "signed-in",
};

export const LOG_COACH_COMPARE_MODEL_ID = LOG_COACH_COMPARE_MODEL.id;

// Short names for the labels beside each answer.
const SHORT_LABELS = {
  [LOG_COACH_PRIMARY_MODEL_ID]: "Sonnet 5.6",
  [LOG_COACH_COMPARE_MODEL_ID]: "DeepSeek Flash",
};

/**
 * A chat catalog entry, or the compare model's own entry.
 * @param {string} id
 */
export function findLogCoachModel(id) {
  return id === LOG_COACH_COMPARE_MODEL_ID
    ? LOG_COACH_COMPARE_MODEL
    : findChatModel(id);
}

/** True for any model a coach endpoint may be asked to use. */
export function isLogCoachModelId(id) {
  return typeof id === "string" && Boolean(findLogCoachModel(id));
}

/** "Sonnet", "DeepSeek Flash", or the model's full label. */
export function getLogCoachModelShortLabel(id) {
  return SHORT_LABELS[id] ?? findLogCoachModel(id)?.label ?? "AI";
}
