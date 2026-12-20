/**
 * Storage for the anonymous share-dialog counts described in
 * lib/share-telemetry.js. One KV hash per UTC month, field = counter name,
 * left to expire after thirteen months. Server only.
 *
 * Read it with `node scripts/share-stats.mjs`.
 */

import { kv } from "@/lib/kv";
import { shareEventField } from "@/lib/share-telemetry";

const KEY_PREFIX = "sj:share:counts";
const TTL_SECONDS = 400 * 24 * 60 * 60;

/** Production writes the real counts; dev and preview get their own. */
export function shareStatsKey(monthKey, env = process.env.VERCEL_ENV) {
  return `${KEY_PREFIX}:${monthKey}${env === "production" ? "" : ":dev"}`;
}

/** @returns {Promise<boolean>} false when the event was not one we count. */
export async function recordShareEvent(raw) {
  const field = shareEventField(raw);
  if (!field) return false;
  const key = shareStatsKey(new Date().toISOString().slice(0, 7));
  await kv.pipeline().hincrby(key, field, 1).expire(key, TTL_SECONDS).exec();
  return true;
}

/** Counts for the given months (YYYY-MM), for the stats script. */
export async function readShareMonths(monthKeys, { env } = {}) {
  const pipeline = kv.pipeline();
  monthKeys.forEach((month) =>
    pipeline.hgetall(shareStatsKey(month, env ?? "production")),
  );
  const results = await pipeline.exec();
  return monthKeys.map((month, index) => ({
    month,
    counts: Object.fromEntries(
      Object.entries(results[index] ?? {}).map(([field, count]) => [
        field,
        Number(count) || 0,
      ]),
    ),
  }));
}
