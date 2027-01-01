/**
 * Prints the anonymous Buy Me a Coffee click counts described in
 * src/lib/coffee-telemetry.js, by month and by where the link was.
 *
 * Donations are not in KV. Take the month's new supporters from the Buy Me a
 * Coffee dashboard: "browsers" minus those is roughly who looked and left.
 *
 * Reads whatever KV the local .env names, which is production. Read only.
 *
 * Usage:
 *   node scripts/coffee-stats.mjs [months] [--dev]
 */

import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

process.loadEnvFile(path.join(repositoryRoot, ".env"));

const { readCoffeeMonths } = await import("@/lib/coffee-stats");

const args = process.argv.slice(2);
const monthCount = Number(args.find((arg) => /^\d+$/.test(arg))) || 3;
const now = new Date();
const monthKeys = Array.from({ length: monthCount }, (_, index) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1))
    .toISOString()
    .slice(0, 7),
);
const months = await readCoffeeMonths(monthKeys, {
  env: args.includes("--dev") ? "development" : "production",
});

for (const { month, counts } of months) {
  const rows = {};
  const total = { clicks: 0, browsers: 0 };
  for (const [field, value] of Object.entries(counts)) {
    const [surface, kind] = field.split("|");
    const column = kind === "browser" ? "browsers" : "clicks";
    rows[surface] ??= { clicks: 0, browsers: 0 };
    rows[surface][column] += Number(value) || 0;
    total[column] += Number(value) || 0;
  }
  console.log(`\n${month}${total.clicks ? "" : "  (no clicks)"}`);
  if (total.clicks) console.table({ ...rows, TOTAL: total });
}
