/**
 * Thumbs on the SJ AI Coach's answers on /log, per feature and model, month
 * by month (src/lib/ai/log-coach-votes.js). Both pools: production, and dev
 * (dev server, previews and git-main).
 *
 * Usage: node scripts/log-coach-votes.mjs [YYYY-MM ...]
 *        node scripts/log-coach-votes.mjs --transcripts <email>
 *
 * --transcripts prints what the coach was sent and said behind each thumbs
 * down, for an account that keeps them (src/lib/ai/log-coach-transcripts.js).
 */

import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

process.loadEnvFile(path.join(repositoryRoot, ".env"));
const { kv } = await import("../src/lib/kv.js");
const { logCoachVotesKey } = await import("../src/lib/ai/log-coach-votes.js");

const requested = process.argv.slice(2);
if (requested[0] === "--transcripts") {
  if (!requested[1]) {
    console.error("Usage: log-coach-votes.mjs --transcripts <email>");
    process.exit(1);
  }
  const { readLogCoachTranscripts } =
    await import("../src/lib/ai/log-coach-transcripts.js");
  for (const env of ["production", "development"]) {
    const records = await readLogCoachTranscripts(requested[1], env);
    console.log(
      `\n${env === "production" ? "production" : "dev"}: ${records.length} kept`,
    );
    for (const { at, feature, model, lift, asked, answer } of records) {
      console.log(
        `\n=== ${at} ${feature} ${lift ?? ""} (${model})\n--- said\n${answer}\n--- was sent\n${asked}`,
      );
    }
  }
  process.exit(0);
}
const months = requested.length
  ? requested
  : [0, 1].map((back) => {
      const date = new Date();
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth() - back);
      return date.toISOString().slice(0, 7);
    });

for (const month of months) {
  for (const env of ["production", "development"]) {
    const hash = (await kv.hgetall(logCoachVotesKey(month, env))) ?? {};
    const rows = {};
    for (const [field, value] of Object.entries(hash)) {
      const [feature, model, side] = field.split("|");
      const row = (rows[`${feature} ${model}`] ??= { up: 0, down: 0 });
      row[side] = Number(value);
    }
    if (!Object.keys(rows).length) continue;
    console.log(`\n${month} ${env === "production" ? "production" : "dev"}`);
    for (const [name, { up, down }] of Object.entries(rows).sort()) {
      console.log(`  ${name.padEnd(48)} up ${up}  down ${down}`);
    }
  }
}
