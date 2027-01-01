/**
 * Storage for the anonymous Buy Me a Coffee click counts described in
 * lib/coffee-telemetry.js. One KV hash per UTC month, field = counter name,
 * left to expire after thirteen months. Server only.
 *
 * Read it with `node scripts/coffee-stats.mjs`.
 */

import { coffeeEventFields } from "@/lib/coffee-telemetry";
import { kv } from "@/lib/kv";

const KEY_PREFIX = "sj:coffee:counts";
const TTL_SECONDS = 400 * 24 * 60 * 60;

/** Production writes the real counts; dev and preview get their own. */
function coffeeStatsKey(monthKey, env = process.env.VERCEL_ENV) {
  return `${KEY_PREFIX}:${monthKey}${env === "production" ? "" : ":dev"}`;
}

/** @returns {Promise<boolean>} false when the event was not one we count. */
export async function recordCoffeeEvent(raw) {
  const fields = coffeeEventFields(raw);
  if (!fields) return false;
  const key = coffeeStatsKey(new Date().toISOString().slice(0, 7));
  const pipeline = kv.pipeline();
  fields.forEach((field) => pipeline.hincrby(key, field, 1));
  await pipeline.expire(key, TTL_SECONDS).exec();
  return true;
}

/** Counts for the given months (YYYY-MM), for the stats script. */
export async function readCoffeeMonths(monthKeys, { env } = {}) {
  const pipeline = kv.pipeline();
  monthKeys.forEach((month) =>
    pipeline.hgetall(coffeeStatsKey(month, env ?? "production")),
  );
  const results = await pipeline.exec();
  return monthKeys.map((month, index) => ({
    month,
    counts: results[index] ?? {},
  }));
}
