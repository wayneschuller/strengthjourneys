/**
 * What the /log coach was told and what it answered, kept when the lifter
 * gives an answer a thumbs down, so a weak one can be read and replayed. The
 * votes themselves are only counts (log-coach-votes.js).
 *
 *   sj:ai:log-coach:downvote:<prod|dev>:<email>:<id>
 *     { at, feature, model, lift, asked, answer, promptUpdatedAt }
 *
 * This is training data, and the app tells lifters it stores none, so it is
 * only for accounts with the coachTranscripts entitlement, never for everyone
 * with the coach. Each record has its own key so that each one expires on its
 * own day. Read with scripts/log-coach-votes.mjs --transcripts <email>.
 */

import { createHash } from "node:crypto";

import { getLogCoachPrompt } from "@/lib/ai/log-coach-prompt";
import { kv } from "@/lib/kv";

const TTL_SECONDS = 90 * 24 * 60 * 60;
const MAX_ASKED_CHARS = 8000;
const MAX_ANSWER_CHARS = 8000;

// The stored prompt behind each kind of answer.
const PROMPT_KIND = { line: "lift", goal: "lift", plan: "plan", next: "plan" };

export function logCoachDownvotePrefix(email, env = process.env.VERCEL_ENV) {
  const pool = env === "production" ? "prod" : "dev";
  return `sj:ai:log-coach:downvote:${pool}:${String(email).trim().toLowerCase()}:`;
}

const clip = (value, max) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/**
 * Keeps a thumbs down's transcript, or removes it when the vote changes to
 * up. Never throws.
 *
 * @param {Object} args
 * @param {string} args.email
 * @param {string} args.feature One of LOG_COACH_VOTE_FEATURES.
 * @param {string} args.model
 * @param {"up"|"down"} args.sentiment
 * @param {{ lift?: string, asked?: string, answer?: string }} args.transcript
 */
export async function recordLogCoachTranscript({
  email,
  feature,
  model,
  sentiment,
  transcript,
}) {
  const answer = clip(transcript?.answer, MAX_ANSWER_CHARS);
  if (!answer) return;
  const asked = clip(transcript.asked, MAX_ASKED_CHARS);
  // The same answer to the same sets is one record, however often it is voted.
  const id = createHash("sha256")
    .update(JSON.stringify([feature, model, asked, answer]))
    .digest("hex")
    .slice(0, 16);
  const key = logCoachDownvotePrefix(email) + id;
  try {
    if (sentiment === "up") {
      await kv.del(key);
      return;
    }
    const kind = PROMPT_KIND[feature];
    const prompt = kind ? await getLogCoachPrompt(kind) : null;
    await kv.set(
      key,
      {
        at: new Date().toISOString(),
        feature,
        model,
        lift: clip(transcript.lift, 80) || null,
        asked,
        answer,
        promptUpdatedAt: prompt?.updatedAt ?? null,
      },
      { ex: TTL_SECONDS },
    );
  } catch (error) {
    console.error("Log coach transcript failed:", error?.message);
  }
}

/** Every kept transcript for one account and pool, newest first. */
export async function readLogCoachTranscripts(email, env) {
  const match = `${logCoachDownvotePrefix(email, env)}*`;
  const keys = [];
  let cursor = "0";
  do {
    const [next, found] = await kv.scan(cursor, { match, count: 500 });
    cursor = String(next);
    keys.push(...found);
  } while (cursor !== "0");
  if (!keys.length) return [];
  const records = await kv.mget(...new Set(keys));
  return records.filter(Boolean).sort((a, b) => b.at.localeCompare(a.at));
}
