/**
 * Features a lifter's account may use beyond the free app, read from the
 * `entitlements` object on their KV user record (see user-kv-keys.js):
 *
 *   sj:user:<email> -> { ..., entitlements: { logCoach: true } }
 *
 * Today they are switched on by hand with scripts/user-entitlements.mjs, to
 * try a feature on one account before anyone else sees it. A paid tier would
 * set the same field, so the checks below would not change.
 *
 * Always check on the server. The client only asks so it knows what to draw.
 */

import { readUserRecord } from "@/lib/user-kv-keys";

/** The entitlements the app knows about. */
export const ENTITLEMENTS = {
  // The AI coach on /log: a review of the day's session, saved to its note.
  LOG_COACH: "logCoach",
  // Keeps the sets, notes and answer behind a thumbs down on that coach (see
  // lib/ai/log-coach-transcripts.js). Apart from the coach on purpose, so
  // opening the coach to more lifters never starts storing their training.
  COACH_TRANSCRIPTS: "coachTranscripts",
};

const KNOWN = new Set(Object.values(ENTITLEMENTS));

/**
 * The entitlements switched on for this email, as { name: true }. Unknown
 * names and a missing record give {}; a KV failure throws.
 *
 * @param {string | null | undefined} email
 * @returns {Promise<Record<string, true>>}
 */
export async function readUserEntitlements(email) {
  if (!email) return {};
  const { record } = await readUserRecord(email);
  return entitlementsOf(record);
}

/** The same, from a user record already in hand. */
export function entitlementsOf(record) {
  const stored = record?.entitlements;
  if (!stored || typeof stored !== "object") return {};
  return Object.fromEntries(
    Object.entries(stored)
      .filter(([name, on]) => KNOWN.has(name) && on === true)
      .map(([name]) => [name, true]),
  );
}

/**
 * @param {string | null | undefined} email
 * @param {string} name One of ENTITLEMENTS.
 * @returns {Promise<boolean>} False on a KV failure too: a gated feature stays shut.
 */
export async function hasUserEntitlement(email, name) {
  try {
    return Boolean((await readUserEntitlements(email))[name]);
  } catch (error) {
    console.error("Entitlement lookup failed:", error?.message);
    return false;
  }
}
