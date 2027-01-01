/**
 * The pre-sign-in funnel, end to end: strangers who saw their own data (an
 * imported file or lifts typed from memory) before signing in, and what they
 * did next. See src/lib/preview-funnel-store.js for what is stored.
 *
 *   preview started  ->  signed in  ->  Drive granted  ->  sheet read  ->  came back
 *
 * Prints counts and durations only, never addresses. Uses the read-only KV
 * token, so it cannot change anything. Excludes the owner's accounts.
 *
 * Usage:
 *   node scripts/preview-funnel-stats.mjs [--dev] [--since YYYY-MM-DD]
 *     --dev    read the dev and preview pool instead of production
 *     --since  only previews (and sign-ins) from this date on
 */

import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

process.loadEnvFile(path.join(repositoryRoot, ".env"));

const URL_ = process.env.KV_REST_API_URL;
const TOKEN = process.env.KV_REST_API_READ_ONLY_TOKEN;
const args = process.argv.slice(2);
const useDev = args.includes("--dev");
const since = args[args.indexOf("--since") + 1]?.match(/^\d{4}-\d{2}-\d{2}$/)
  ? args[args.indexOf("--since") + 1]
  : "2000-01-01";
// Test accounts stay in .env (comma separated), since this repo is public.
const TEST_ACCOUNTS = (process.env.SJ_TEST_ACCOUNTS ?? "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);
const OWNER_PATTERN = new RegExp(["schuller", ...TEST_ACCOUNTS].join("|"));

async function call(command) {
  const response = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(command),
  });
  return (await response.json()).result;
}

async function scanValues(pattern, keep = () => true) {
  let cursor = "0";
  const keys = [];
  do {
    const [next, batch] = await call([
      "SCAN",
      cursor,
      "MATCH",
      pattern,
      "COUNT",
      1000,
    ]);
    cursor = next;
    keys.push(...batch.filter(keep));
  } while (cursor !== "0");
  const values = [];
  for (let i = 0; i < keys.length; i += 100) {
    for (const value of await call(["MGET", ...keys.slice(i, i + 100)])) {
      try {
        values.push(typeof value === "string" ? JSON.parse(value) : value);
      } catch {
        // skip a malformed record
      }
    }
  }
  return values;
}

const day = (iso) => (iso ? iso.slice(0, 10) : null);
const hours = (from, to) => (Date.parse(to) - Date.parse(from)) / 36e5;

function describeDuration(h) {
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} days`;
}

function summarise(durations) {
  if (!durations.length) return "none";
  const sorted = [...durations].sort((a, b) => a - b);
  const at = (q) =>
    sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return `median ${describeDuration(at(0.5))}, quickest ${describeDuration(sorted[0])}, 75% within ${describeDuration(at(0.75))}, slowest ${describeDuration(sorted.at(-1))}`;
}

function tally(items, keyOf) {
  const counts = {};
  for (const item of items) {
    const key = keyOf(item) || "(none)";
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => `${key} ${count}`)
    .join(", ");
}

const pct = (n, d) => (d ? `${Math.round((n / d) * 100)}%` : "-");

// --- Previews (anonymous) ----------------------------------------------------
const previewPattern = useDev ? "sj:preview:dev:*" : "sj:preview:*";
const records = (
  await scanValues(
    previewPattern,
    (key) => useDev || !key.startsWith("sj:preview:dev:"),
  )
).filter(Boolean);
const previews = records.filter(
  (p) => p.firstStartedAt && day(p.firstStartedAt) >= since,
);

const signedIn = previews.filter((p) => p.signedInAt);
console.log(
  `Previews started${since !== "2000-01-01" ? ` since ${since}` : ""}: ${previews.length}`,
);
console.log(`  by source: ${tally(previews, (p) => p.firstSource)}`);
console.log(`  by first page: ${tally(previews, (p) => p.firstPage)}`);
console.log(
  `  started more than one preview: ${previews.filter((p) => p.starts > 1).length}`,
);
// Steps toward sign-in, tracked from 2026-12-09: a save click, the trip to
// Google's consent screen, and whether the sign-in that followed granted Drive.
const saved = previews.filter((p) => p.firstSaveAt);
const toGoogle = previews.filter((p) => p.firstGoogleAt);
console.log(`Clicked save (tracked from 2026-12-09): ${saved.length}`);
if (saved.length) {
  console.log(`  by button: ${tally(saved, (p) => p.firstSaveCta)}`);
  console.log(
    `  closed the Drive primer without going on: ${saved.filter((p) => !p.firstGoogleAt).length}`,
  );
}
console.log(`Went to Google's consent screen: ${toGoogle.length}`);
if (toGoogle.length) {
  console.log(
    `  came back without signing in: ${toGoogle.filter((p) => !p.signedInAt).length}`,
  );
}
console.log(
  `Signed in from a preview: ${signedIn.length} (${pct(signedIn.length, previews.length)})`,
);
console.log(
  `  Drive granted on that sign-in: ${signedIn.filter((p) => p.driveGrantedAtSignIn === true).length}, missed: ${signedIn.filter((p) => p.driveGrantedAtSignIn === false).length}, unknown: ${signedIn.filter((p) => typeof p.driveGrantedAtSignIn !== "boolean").length}`,
);
console.log(
  `  time in preview before sign-in: ${summarise(signedIn.map((p) => hours(p.firstStartedAt, p.signedInAt)))}`,
);

// --- Files turned away ------------------------------------------------------
// Signed-out visitors only, tracked from 2026-12-22. A visitor's last five
// failed files are kept, so the breakdowns can add up to less than the total.
const failed = records.filter(
  (p) => p.lastFailedAt && day(p.lastFailedAt) >= since,
);
console.log(
  `\nVisitors with a file we could not read (tracked from 2026-12-22): ${failed.length}`,
);
if (failed.length) {
  const files = failed
    .flatMap((p) => p.failedFiles || [])
    .filter((file) => day(file.at) >= since);
  const workedLater = failed.filter((p) => p.lastStartedAt > p.firstFailedAt);
  console.log(`  files turned away: ${files.length}`);
  console.log(`  by reason: ${tally(files, (f) => f.reason)}`);
  console.log(`  by app matched: ${tally(files, (f) => f.source)}`);
  console.log(`  by kind of file: ${tally(files, (f) => f.fileKind)}`);
  console.log(`  by page: ${tally(files, (f) => f.page)}`);
  console.log(
    `  saw a preview afterwards: ${workedLater.length} (${pct(workedLater.length, failed.length)})`,
  );
  console.log(
    `  never saw one: ${failed.filter((p) => !p.firstStartedAt).length}, of whom signed in anyway: ${failed.filter((p) => p.signedInAfterFailureAt).length}`,
  );
}

// --- The athletes they became ---------------------------------------------
const users = (
  await scanValues("sj:user:*", (key) => !OWNER_PATTERN.test(key))
).filter((u) => day(u?.firstSignInAt) >= since);
// A preview counts toward the funnel only when it came before the first sign-in.
const fromPreview = users.filter(
  (u) => u.previewStartedAt && u.previewStartedAt <= u.firstSignInAt,
);
const direct = users.filter((u) => !fromPreview.includes(u));

function athleteFunnel(group) {
  const readDays = (u) => Object.keys(u.sheetReadDays || {}).sort();
  const missed = group.filter((u) => u.firstMissingDriveScopeAt);
  const recovered = missed.filter((u) => u.driveScopeRecoveredAt);
  const setUp = group.filter((u) => readDays(u).length);
  const returned = setUp.filter((u) =>
    readDays(u).some((d) => d > readDays(u)[0]),
  );
  return { n: group.length, missed, recovered, setUp, returned, readDays };
}

for (const [label, group] of [
  ["Sign-ins that came from a preview", fromPreview],
  ["Sign-ins with no preview first", direct],
]) {
  const f = athleteFunnel(group);
  console.log(`\n${label}: ${f.n}`);
  if (!f.n) continue;
  console.log(
    `  missed Drive at first consent: ${f.missed.length}, fixed it: ${f.recovered.length}`,
  );
  console.log(
    `  finished set-up (sheet read): ${f.setUp.length} (${pct(f.setUp.length, f.n)})`,
  );
  console.log(
    `  came back on a later day: ${f.returned.length} (${pct(f.returned.length, f.n)})`,
  );
  if (group === fromPreview) {
    console.log(`  by preview source: ${tally(group, (u) => u.previewSource)}`);
    console.log(
      `  by sign-in button: ${tally(group, (u) => u.firstSignInCta)}`,
    );
    console.log(
      `  preview to sign-in: ${summarise(group.map((u) => hours(u.previewStartedAt, u.firstSignInAt)))}`,
    );
  }
}

// --- By app ---------------------------------------------------------------
// Which way in works: each source from first preview to a sheet in use.
// "own-spreadsheet" is a lifter's own sheet; "quick-entry" is lifts typed
// from memory; "strength-journeys" is one of our own exports.
const sources = [...new Set(previews.map((p) => p.firstSource || "(none)"))];
if (sources.length) {
  const athletes = athleteFunnel(fromPreview);
  const rows = sources
    .map((source) => {
      const started = previews.filter(
        (p) => (p.firstSource || "(none)") === source,
      );
      const group = fromPreview.filter(
        (u) => (u.previewSource || "(none)") === source,
      );
      const setUp = group.filter((u) => athletes.readDays(u).length);
      const returned = setUp.filter((u) => {
        const days = athletes.readDays(u);
        return days.some((d) => d > days[0]);
      });
      return {
        source,
        started: started.length,
        signedIn: started.filter((p) => p.signedInAt).length,
        setUp: setUp.length,
        returned: returned.length,
      };
    })
    .sort((a, b) => b.started - a.started);
  console.log("\nBy app: started -> signed in -> set up -> came back");
  for (const r of rows) {
    console.log(
      `  ${r.source.padEnd(18)} ${String(r.started).padStart(4)} -> ${String(r.signedIn).padStart(3)} (${pct(r.signedIn, r.started)}) -> ${String(r.setUp).padStart(3)} -> ${String(r.returned).padStart(3)}`,
    );
  }
}
