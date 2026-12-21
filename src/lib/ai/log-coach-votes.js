/**
 * Thumbs up and down on the SJ AI Coach's answers on /log, counted per
 * feature and model so the models it runs side by side can be compared on
 * what the athlete thought of them. Only counts: no account, no content.
 *
 *   sj:ai:log-coach:votes:<YYYY-MM>[:dev]  hash
 *     "<feature>|<model>|up", "<feature>|<model>|down"
 *
 * Production writes the real pool; dev and preview (git-main included) get
 * their own. Read with scripts/log-coach-votes.mjs.
 */

import { kv } from "@/lib/kv";

const TTL_SECONDS = 400 * 24 * 60 * 60;

export const LOG_COACH_VOTE_FEATURES = [
  "line",
  "goal",
  "plan",
  "next",
  "review",
];

export function logCoachVotesKey(month, env = process.env.VERCEL_ENV) {
  return `sj:ai:log-coach:votes:${month}${env === "production" ? "" : ":dev"}`;
}

/**
 * Counts a vote, moving a changed vote off its earlier side. Never throws.
 *
 * @param {Object} args
 * @param {string} args.feature One of LOG_COACH_VOTE_FEATURES.
 * @param {string} args.model Catalog ID of the model that answered.
 * @param {"up"|"down"} args.sentiment
 * @param {"up"|"down"|null} [args.previous]
 */
export async function recordLogCoachVote({
  feature,
  model,
  sentiment,
  previous = null,
}) {
  try {
    const key = logCoachVotesKey(new Date().toISOString().slice(0, 7));
    const field = `${feature}|${model}`;
    const writes = [kv.hincrby(key, `${field}|${sentiment}`, 1)];
    if (previous && previous !== sentiment) {
      writes.push(kv.hincrby(key, `${field}|${previous}`, -1));
    }
    writes.push(kv.expire(key, TTL_SECONDS));
    await Promise.all(writes);
  } catch (error) {
    console.error("Log coach vote failed:", error?.message);
  }
}
