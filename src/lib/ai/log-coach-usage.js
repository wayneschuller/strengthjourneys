/**
 * What the SJ AI Coach on /log costs, counted per account and month so its
 * price can be set from real use (Wayne asked to review pricing against his
 * own). Only counts: calls and tokens per feature and model, never content.
 *
 *   sj:ai:log-coach:usage:<email>:<YYYY-MM>  hash
 *     "<feature>|<model>|calls", "...|in", "...|out"
 *
 * Read with scripts/log-coach-usage.mjs.
 */

import { kv } from "@/lib/kv";

const TTL_SECONDS = 400 * 24 * 60 * 60;

export function logCoachUsageKey(email, month) {
  return `sj:ai:log-coach:usage:${String(email).trim().toLowerCase()}:${month}`;
}

/**
 * Never throws: a failed count must not fail the coach.
 *
 * @param {Object} args
 * @param {string} args.email
 * @param {"review" | "lift" | "plan"} args.feature
 * @param {string} args.model Catalog ID of the model that answered.
 * @param {{ inputTokens?: number, outputTokens?: number } | undefined} args.usage
 */
export async function recordLogCoachUsage({ email, feature, model, usage }) {
  try {
    const key = logCoachUsageKey(email, new Date().toISOString().slice(0, 7));
    const field = `${feature}|${model}`;
    await Promise.all([
      kv.hincrby(key, `${field}|calls`, 1),
      kv.hincrby(key, `${field}|in`, Math.round(usage?.inputTokens ?? 0)),
      kv.hincrby(key, `${field}|out`, Math.round(usage?.outputTokens ?? 0)),
      // Of the input above, how much was read from or written to the prompt
      // cache: reads cost about a tenth, a one-hour write about double.
      kv.hincrby(
        key,
        `${field}|cacheRead`,
        Math.round(usage?.inputTokenDetails?.cacheReadTokens ?? 0),
      ),
      kv.hincrby(
        key,
        `${field}|cacheWrite`,
        Math.round(usage?.inputTokenDetails?.cacheWriteTokens ?? 0),
      ),
      kv.expire(key, TTL_SECONDS),
    ]);
  } catch (error) {
    console.error("Log coach usage count failed:", error?.message);
  }
}
