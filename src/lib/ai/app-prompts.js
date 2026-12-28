/**
 * The prompts behind the AI features across the app. The repo is open source,
 * the coaching is not: each prompt here is a minimal working version, one
 * sentence or two, and the one that answers in production lives in KV with
 * every version kept. A new AI feature adds its prompt here, never a long one
 * in the code that calls it.
 *
 *   <key>                 { text, note, updatedAt, version } the live prompt
 *   <key>:v:<version>     the same, written once and never changed
 *   <key>:versions        list of version IDs, newest first
 *
 * Set, list and roll back with scripts/app-prompts.mjs, which also copies each
 * version to the private prompts folder. The chat's own prompt has dated
 * editions with vote counts instead; see prompt-editions.js.
 */

import { kv } from "@/lib/kv";

/** One entry per prompt: its KV key and the version that ships in the code. */
export const APP_PROMPTS = {
  // The review of today's session on /log.
  review: {
    key: "sj:ai:log-coach:prompt",
    minimal:
      "You are a strength coach reviewing one training session with the lifter who did it. Use only the numbers and notes you are given. Keep it short and specific.",
  },
  // The review of an older session. Its own prompt, because one serving both
  // kept leaking advice into reviews that should only look back.
  reviewPast: {
    key: "sj:ai:log-coach:review-past-prompt",
    minimal:
      "You are a strength coach looking back at one of the lifter's earlier sessions with them. Say what it meant, using only the numbers and notes you are given. Keep it short.",
  },
  // The live line under each lift.
  lift: {
    key: "sj:ai:log-coach:lift-prompt",
    minimal:
      "You are a strength coach watching one lift in progress. In one short sentence, using only the numbers given, say something useful about the sets so far. Reply with a single hyphen if there is nothing worth saying.",
  },
  // Today's plan (lib/ai/coach-plan.js).
  plan: {
    key: "sj:ai:log-coach:plan-prompt",
    minimal:
      "You are a strength coach planning the lifter's session for today from their training history. Pick the lifts, in order, with a top set for each that fits their recent work, and say briefly why.",
  },
  // The words on a new lifter's guided session (lib/ai/guided-words.js).
  guided: {
    key: "sj:ai:prompt:guided",
    minimal:
      "You are a strength coach introducing a session to someone new to the big four lifts. The app has already chosen the lifts and weights, so never change them: write a short headline, a note and one line per lift, using only the facts given.",
  },
  // The follow-up questions under a chat answer (lib/ai/chat-suggestions.js).
  chatSuggestions: {
    key: "sj:ai:prompt:chat-suggestions",
    minimal:
      "Write short follow-up questions the user could ask their strength coach next, in the user's own voice, based on the latest answer.",
  },
};

const CACHE_TTL_MS = 60_000;
const cache = {};

/**
 * The live prompt, or the minimal one when KV has none or can't be reached.
 *
 * @param {keyof typeof APP_PROMPTS} name
 * @returns {Promise<{ text: string, updatedAt: string | null }>} A null
 *   updatedAt means the minimal prompt.
 */
export async function getAppPrompt(name) {
  const { key, minimal } = APP_PROMPTS[name];
  const cached = cache[name];
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.prompt;
  }
  try {
    const stored = await kv.get(key);
    const prompt =
      stored?.text && typeof stored.text === "string"
        ? { text: stored.text, updatedAt: stored.updatedAt ?? null }
        : { text: minimal, updatedAt: null };
    cache[name] = { prompt, fetchedAt: Date.now() };
    return prompt;
  } catch (error) {
    console.error(`App prompt ${name} lookup failed:`, error?.message);
    return cached?.prompt ?? { text: minimal, updatedAt: null };
  }
}

/**
 * Saves a new version and makes it live.
 *
 * @param {keyof typeof APP_PROMPTS} name
 * @param {{ text: string, note?: string }} prompt
 */
export async function setAppPrompt(name, { text, note = "" }) {
  const { key } = APP_PROMPTS[name];
  // The live prompt may predate versions; keep it before it is replaced.
  const current = await kv.get(key);
  if (current?.text && !current.version) await keepVersion(key, current);
  const saved = await keepVersion(key, {
    text,
    note,
    updatedAt: new Date().toISOString(),
  });
  await kv.set(key, saved);
  return saved;
}

async function keepVersion(key, prompt) {
  const version = prompt.updatedAt.replace(/[:.]/g, "-");
  const value = { ...prompt, version };
  const created = await kv.set(`${key}:v:${version}`, value, { nx: true });
  if (created) await kv.lpush(`${key}:versions`, version);
  return value;
}

/** Makes an earlier version live again. */
export async function restoreAppPromptVersion(name, version) {
  const { key } = APP_PROMPTS[name];
  const kept = await kv.get(`${key}:v:${version}`);
  if (!kept?.text) throw new Error(`No ${name} version ${version}`);
  await kv.set(key, kept);
  return kept;
}

/** @returns {Promise<string[]>} Version IDs, newest first. */
export function listAppPromptVersions(name) {
  return kv.lrange(`${APP_PROMPTS[name].key}:versions`, 0, -1);
}
