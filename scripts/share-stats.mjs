/**
 * Prints the anonymous share-dialog counts described in
 * src/lib/share-telemetry.js: which buttons athletes press, from which
 * surface, and which image formats they save or copy.
 *
 * Reads whatever KV the local .env names, which is production. Read only.
 *
 * Usage:
 *   node scripts/share-stats.mjs [months] [--dev]
 */

import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

process.loadEnvFile(path.join(repositoryRoot, ".env"));

const { readShareMonths } = await import("@/lib/share-stats");

const args = process.argv.slice(2);
const monthCount = Number(args.find((arg) => /^\d+$/.test(arg))) || 3;
const monthKeys = Array.from({ length: monthCount }, (_, index) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1))
    .toISOString()
    .slice(0, 7);
});
const months = await readShareMonths(monthKeys, {
  env: args.includes("--dev") ? "development" : "production",
});

const totals = {};
for (const { month, counts } of months) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  console.log(`\n${month}${entries.length ? "" : "  (no events)"}`);
  for (const [field, count] of entries) {
    console.log(`  ${String(count).padStart(6)}  ${field}`);
    totals[field] = (totals[field] ?? 0) + count;
  }
}

// Roll up by surface and action, ignoring the image format detail.
const byAction = {};
for (const [field, count] of Object.entries(totals)) {
  const [surface, action] = field.split("|");
  byAction[action] ??= {};
  byAction[action][surface] = (byAction[action][surface] ?? 0) + count;
}
console.log(`\nAll ${monthCount} months, by action and surface`);
console.table(byAction);
