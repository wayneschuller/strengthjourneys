/**
 * Switches a gated feature on or off for one account (see
 * src/lib/user-entitlements.js). Talks to whatever KV the local .env names,
 * which is production.
 *
 * Usage:
 *   node scripts/user-entitlements.mjs show <email>
 *   node scripts/user-entitlements.mjs grant <email> <entitlement>
 *   node scripts/user-entitlements.mjs revoke <email> <entitlement>
 *
 * Entitlements: logCoach, coachTranscripts
 */

import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

process.loadEnvFile(path.join(repositoryRoot, ".env"));
const { readUserRecord, mergeUserRecord } =
  await import("../src/lib/user-kv-keys.js");
const { ENTITLEMENTS } = await import("../src/lib/user-entitlements.js");

const [command, email, name] = process.argv.slice(2);
const known = new Set(Object.values(ENTITLEMENTS));

if (!email || !["show", "grant", "revoke"].includes(command)) usage();
const { record, writeKey } = await readUserRecord(email);
if (!record || Object.keys(record).length === 0) {
  console.error(`No user record for that email; they must sign in once first.`);
  process.exit(1);
}

if (command === "show") {
  console.log(JSON.stringify(record.entitlements ?? {}, null, 2));
} else {
  if (!known.has(name)) usage();
  const next = await mergeUserRecord(writeKey, (latest) => {
    const entitlements = { ...(latest.entitlements ?? {}) };
    if (command === "grant") entitlements[name] = true;
    else delete entitlements[name];
    return { entitlements };
  });
  console.log(`${command === "grant" ? "Granted" : "Revoked"} ${name}:`);
  console.log(JSON.stringify(next.entitlements, null, 2));
}

function usage() {
  console.error(
    `Usage: node scripts/user-entitlements.mjs show|grant|revoke <email> [${[...known].join("|")}]`,
  );
  process.exit(1);
}
