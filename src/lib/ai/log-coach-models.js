/**
 * The model behind the gated /log coach (see lib/user-entitlements.js): the
 * plans, live tips and reviews.
 *
 * DeepSeek V4.1 Flash 1214 since Dec 22 2026, as the best value for now.
 * Claude Sonnet 5.5 ran the coach before it and did the job well, so it is
 * the proven step up if quality ever matters more than price. Flash was
 * judged near enough in quality and is far cheaper and quicker. Real sessions
 * replayed on Dec 22 2026, billed cost and average time to the full answer:
 *
 *                              plan          review        live tip
 *   DeepSeek V4.1 Flash 1214   $0.002 2.0s   $0.002 2.8s   $0.0005 1.2s
 *   Claude Sonnet 5.5          $0.023 2.7s   $0.023 5.8s   $0.006  2.1s
 *   Claude Sonnet 5.6 (low)    $0.026 4.1s   $0.028 7.4s   $0.008  3.4s
 *
 * A training day of a plan, a review and eight tips came to $0.01, $0.13 and
 * $0.16. Sonnet 5.6 cannot turn its reasoning off, which made it the slowest.
 *
 * The coach's model is not in the chat catalog, so the public chat never
 * offers it. Safe to import in the browser: no provider code here.
 */

import { findChatModel } from "@/lib/ai/chat-model-catalog";

export const LOG_COACH_PRIMARY_MODEL = {
  id: "deepseek-v4.1-flash-1214",
  label: "DeepSeek V4.1 Flash 1214",
  provider: "deepseek",
  gatewayId: "deepseek/deepseek-v4.1-flash-1214",
  blurb: "The quick, low-cost model behind AI coaching",
  openWeights: true,
  cost: "Lowest cost",
  access: "signed-in",
};

export const LOG_COACH_PRIMARY_MODEL_ID = LOG_COACH_PRIMARY_MODEL.id;

/**
 * A second model to run beside the coach on every feature, each answer
 * labeled, or null for none. Set it to a chat catalog ID to trial one; every
 * plan, tip and review then costs a second call.
 * @type {string | null}
 */
export const LOG_COACH_COMPARE_MODEL_ID = null;

/**
 * Whether answers name their model: only while a compare model runs beside
 * the coach, when the lifter has two to tell apart.
 */
export const SHOW_LOG_COACH_MODEL_NAMES = Boolean(LOG_COACH_COMPARE_MODEL_ID);

// Short names for the labels beside each answer.
const SHORT_LABELS = {
  [LOG_COACH_PRIMARY_MODEL_ID]: "DeepSeek Flash",
};

/**
 * The coach's own model, or a chat catalog entry.
 * @param {string} id
 */
export function findLogCoachModel(id) {
  return id === LOG_COACH_PRIMARY_MODEL_ID
    ? LOG_COACH_PRIMARY_MODEL
    : findChatModel(id);
}

/** True for any model a coach endpoint may be asked to use. */
export function isLogCoachModelId(id) {
  return typeof id === "string" && Boolean(findLogCoachModel(id));
}

/** "DeepSeek Flash", or the model's full label. */
export function getLogCoachModelShortLabel(id) {
  return SHORT_LABELS[id] ?? findLogCoachModel(id)?.label ?? "AI";
}
