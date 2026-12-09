/**
 * The /log coach's instructions, kept in KV like the chat's prompt editions
 * (see prompt-editions.js): the repo is open source, the coaching is not.
 *
 *   sj:ai:log-coach:prompt -> { text, note, updatedAt }
 *
 * One key while the coach is tried on a single account; set it with
 * scripts/log-coach-prompt.mjs, which keeps every version in the private
 * prompts folder. Move to numbered editions if the coach launches.
 */

import { kv } from "@/lib/kv";

export const LOG_COACH_PROMPT_KEY = "sj:ai:log-coach:prompt";

// Answers only when KV has no prompt: plain, and enough to be useful.
export const LOG_COACH_BASELINE_PROMPT =
  "You are a strength coach reviewing one training session with the lifter who did it. Use only the numbers and notes you are given. Keep it short and specific.";

const CACHE_TTL_MS = 60_000;
let cache = { prompt: null, fetchedAt: 0 };

/**
 * @returns {Promise<{ text: string, updatedAt: string | null } | null>}
 */
export async function getLogCoachPrompt() {
  if (Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.prompt;
  try {
    const stored = await kv.get(LOG_COACH_PROMPT_KEY);
    cache = {
      prompt:
        stored?.text && typeof stored.text === "string"
          ? { text: stored.text, updatedAt: stored.updatedAt ?? null }
          : null,
      fetchedAt: Date.now(),
    };
  } catch (error) {
    console.error("Log coach prompt lookup failed:", error?.message);
    return cache.prompt;
  }
  return cache.prompt;
}

/**
 * @param {{ text: string, note?: string }} prompt
 */
export async function setLogCoachPrompt({ text, note = "" }) {
  const value = { text, note, updatedAt: new Date().toISOString() };
  await kv.set(LOG_COACH_PROMPT_KEY, value);
  return value;
}
