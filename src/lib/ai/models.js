/**
 * The one place that turns a model choice into a provider model for the AI
 * lifting assistant.
 *
 * The chat route, the suggestions call, and the coach details shown in the UI
 * all ask here, so what the page says and what actually answers cannot drift.
 * Lifters pick a chat model from lib/ai/chat-model-catalog.js; anything not in
 * that catalog, or locked for this lifter, gets the default. This is the
 * enforcement point for model access: the page's lock icons are only a hint.
 *
 * Every model is reached through the Vercel AI Gateway, on one key and one
 * credit balance. Never call a provider directly from here: the privacy policy
 * promises zero data retention, and only GATEWAY_OPTIONS enforces it.
 */

import { gateway } from "ai";
import {
  CHAT_MODELS,
  DEFAULT_CHAT_MODEL_ID,
  FALLBACK_CHAT_MODEL_ID,
  canUseChatModel,
  findChatModel,
  resolveChatModelId,
} from "@/lib/ai/chat-model-catalog";
import { LOG_COACH_PRIMARY_MODEL } from "@/lib/ai/log-coach-models";

// Every request goes only to providers with a zero data retention
// agreement: they keep neither the training data sent nor the answer. The
// gateway refuses a request it can't place, and the fallback model answers.
// Hobby teams need purchased gateway credits for this; free credits get a 403.
const GATEWAY_OPTIONS = { gateway: { zeroDataRetention: true } };

const SUGGESTION_MODEL_ID = "gpt-6-luna";

/** A catalog or coach model entry as the settings a request needs. */
function toRequestModel(entry) {
  return {
    id: entry.id,
    model: gateway(entry.gatewayId),
    providerOptions: GATEWAY_OPTIONS,
    reasoning: entry.reasoning ?? "none",
  };
}

/**
 * IDs of the catalog models that can answer here: all of them, or none
 * without a gateway key.
 *
 * @returns {string[]}
 */
export function getAvailableChatModelIds() {
  if (!process.env.AI_GATEWAY_API_KEY) return [];
  return CHAT_MODELS.map((entry) => entry.id);
}

/**
 * The model that writes coaching answers, plus the provider options it needs,
 * or null when no gateway key is configured.
 *
 * Models are told not to reason, which is slow, unless their catalog entry
 * names another setting.
 * Left alone, Claude Sonnet 5.5 took 5.2s to its first word instead
 * of 2.0s, and DeepSeek V4.1 Flash, since dropped, 4.9s instead of 1.1s
 * (Oct 2 2026).
 *
 * `id` is the catalog ID, which differs from the SDK's
 * modelId ("anthropic/claude-sonnet-5.5").
 *
 * @param {string} [requestedId] A catalog ID chosen by the lifter.
 * @param {{ isSignedIn?: boolean }} [requester] Who is asking, from the session.
 * @returns {{ id: string, model: import("ai").LanguageModel, providerOptions?: object, reasoning?: string } | null}
 */
export function getChatModel(requestedId, { isSignedIn = false } = {}) {
  const available = getAvailableChatModelIds().filter((id) =>
    canUseChatModel(findChatModel(id), isSignedIn),
  );
  const resolvedId = resolveChatModelId(requestedId);
  const id = available.includes(resolvedId)
    ? resolvedId
    : available.includes(DEFAULT_CHAT_MODEL_ID)
      ? DEFAULT_CHAT_MODEL_ID
      : available[0];
  if (!id) return null;

  return toRequestModel(findChatModel(id));
}

/**
 * The model for one of the gated /log coach endpoints: the chat catalog
 * model asked for, or the coach's own (lib/ai/log-coach-models.js), or null
 * without a gateway key. Coach lifters are always signed in.
 *
 * @param {unknown} requestedId From the request body; anything unknown means the default.
 */
export function getLogCoachModel(requestedId) {
  if (typeof requestedId === "string" && findChatModel(requestedId)) {
    return getChatModel(requestedId, { isSignedIn: true });
  }
  if (!process.env.AI_GATEWAY_API_KEY) return null;
  return toRequestModel(LOG_COACH_PRIMARY_MODEL);
}

/**
 * The model that answers when the picked one fails before writing anything:
 * the fallback model.
 *
 * @param {{ isSignedIn?: boolean }} [requester]
 */
export function getFallbackChatModel(requester) {
  return getChatModel(FALLBACK_CHAT_MODEL_ID, requester);
}

/**
 * The model that writes follow-up question suggestions, with its provider
 * options. Suggestions are three short questions in JSON, built from the
 * latest question and answer only. Timed on Sep 26 2026 against Grok 4.20,
 * GPT-4.1 mini and nano: all took 1.3-2s, but GPT-6 Luna and Grok kept the
 * questions tied to the answer (mini and nano drifted generic), and Luna is
 * the cheaper by far.
 *
 * @returns {{ id: string, model: import("ai").LanguageModel, providerOptions: object, reasoning: string } | null}
 */
export function getSuggestionModel() {
  if (!process.env.AI_GATEWAY_API_KEY) return null;
  return toRequestModel(findChatModel(SUGGESTION_MODEL_ID));
}
