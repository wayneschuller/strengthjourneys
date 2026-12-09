/**
 * The SJ AI Coach's use on /log for one account: calls and tokens per
 * feature and model, month by month (src/lib/ai/log-coach-usage.js). Prices
 * are left out on purpose: apply the current per-token rates when reviewing.
 *
 * Usage: node scripts/log-coach-usage.mjs <email> [YYYY-MM ...]
 */

import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

process.loadEnvFile(path.join(repositoryRoot, ".env"));
const { kv } = await import("../src/lib/kv.js");
const { logCoachUsageKey } = await import("../src/lib/ai/log-coach-usage.js");

const [email, ...requested] = process.argv.slice(2);
if (!email) {
  console.error(
    "Usage: node scripts/log-coach-usage.mjs <email> [YYYY-MM ...]",
  );
  process.exit(1);
}
const months = requested.length
  ? requested
  : [0, 1, 2].map((back) => {
      const date = new Date();
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth() - back);
      return date.toISOString().slice(0, 7);
    });

for (const month of months) {
  const hash = (await kv.hgetall(logCoachUsageKey(email, month))) ?? {};
  const rows = {};
  for (const [field, value] of Object.entries(hash)) {
    const [feature, model, kind] = field.split("|");
    const row = (rows[`${feature} ${model}`] ??= {
      calls: 0,
      in: 0,
      out: 0,
      cacheRead: 0,
      cacheWrite: 0,
    });
    row[kind] = Number(value) || 0;
  }
  console.log(`\n${month}`);
  if (!Object.keys(rows).length) console.log("  no use");
  for (const [name, row] of Object.entries(rows)) {
    console.log(
      `  ${name.padEnd(30)} ${String(row.calls).padStart(5)} calls  ${String(row.in).padStart(9)} in  ${String(row.out).padStart(7)} out  (~${Math.round(row.in / Math.max(row.calls, 1))} in per call)`,
    );
    // "in" includes cached tokens: reads bill at about a tenth, one-hour
    // writes at about double (counted from Dec 10 2026).
    if (row.cacheRead || row.cacheWrite) {
      console.log(
        `  ${"".padEnd(30)}   of which cache read ${row.cacheRead}, cache write ${row.cacheWrite}`,
      );
    }
  }
}
