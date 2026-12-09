/**
 * The SJ AI Coach's instructions on /log, kept in KV like the chat's prompt
 * editions (see prompt-editions.js): the repo is open source, the coaching is
 * not. Two prompts, one key each:
 *
 *   sj:ai:log-coach:prompt              the review of today's session
 *   sj:ai:log-coach:review-past-prompt  the review of an older session
 *   sj:ai:log-coach:lift-prompt         the live line per lift
 *   sj:ai:log-coach:plan-prompt         today's plan (lib/ai/coach-plan.js)
 *
 * Each value is { text, note, updatedAt }. An older session gets its own
 * prompt because one prompt serving both kept leaking advice into reviews
 * that should only look back.
 *
 * One key each while the coach is tried on a single account; set them with
 * scripts/log-coach-prompt.mjs, which keeps every version in the private
 * prompts folder. Move to numbered editions if the coach launches.
 */

import { kv } from "@/lib/kv";

export const LOG_COACH_PROMPT_KEYS = {
  review: "sj:ai:log-coach:prompt",
  reviewPast: "sj:ai:log-coach:review-past-prompt",
  lift: "sj:ai:log-coach:lift-prompt",
  plan: "sj:ai:log-coach:plan-prompt",
};

// Answer only when KV has no prompt: plain, and enough to be useful.
export const LOG_COACH_BASELINE_PROMPTS = {
  review:
    "You are a strength coach reviewing one training session with the lifter who did it. Use only the numbers and notes you are given. Keep it short and specific.",
  reviewPast:
    "You are a strength coach looking back at one of the lifter's earlier sessions with them. Say what it meant, using only the numbers and notes you are given. Keep it short.",
  plan: "You are a strength coach planning the lifter's session for today from their training history. Pick the lifts, in order, with a top set for each that fits their recent work, and say briefly why.",
  lift: "You are a strength coach watching one lift in progress. In one short sentence, using only the numbers given, say something useful about the sets so far. Reply with a single hyphen if there is nothing worth saying.",
};

const CACHE_TTL_MS = 60_000;
const cache = {};

/**
 * @param {"review" | "reviewPast" | "lift" | "plan"} kind
 * @returns {Promise<{ text: string, updatedAt: string | null } | null>}
 */
export async function getLogCoachPrompt(kind = "review") {
  const cached = cache[kind];
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.prompt;
  }
  try {
    const stored = await kv.get(LOG_COACH_PROMPT_KEYS[kind]);
    const prompt =
      stored?.text && typeof stored.text === "string"
        ? { text: stored.text, updatedAt: stored.updatedAt ?? null }
        : null;
    cache[kind] = { prompt, fetchedAt: Date.now() };
    return prompt;
  } catch (error) {
    console.error(`Log coach ${kind} prompt lookup failed:`, error?.message);
    return cached?.prompt ?? null;
  }
}

/**
 * @param {"review" | "reviewPast" | "lift" | "plan"} kind
 * @param {{ text: string, note?: string }} prompt
 */
export async function setLogCoachPrompt(kind, { text, note = "" }) {
  const value = { text, note, updatedAt: new Date().toISOString() };
  await kv.set(LOG_COACH_PROMPT_KEYS[kind], value);
  return value;
}
