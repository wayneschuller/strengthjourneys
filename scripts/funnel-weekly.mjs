/**
 * The funnel week by week, to see whether more search traffic turns into more
 * athletes. One row per week (Monday start, UTC):
 *
 *   visitor-days  ->  previews started  ->  clicked save  ->  sign-ins  ->  set up
 *   ->  came back
 *
 * plus active readers (anyone whose sheet was read that week). Visitor-days
 * come from Vercel Web Analytics through the CLI, which keeps 30 days (asking
 * for 31 is refused on Hobby), so older weeks show "-". The visitorId hash resets daily, so a week's figure is
 * the sum of daily uniques, not distinct people.
 *
 * Prints counts only, never addresses. Uses the read-only KV token. Excludes
 * the owner's accounts. Funnel steps are counted by the week of first sign-in,
 * so recent weeks fill in as athletes come back.
 *
 * Usage:
 *   node scripts/funnel-weekly.mjs [--weeks N] [--no-traffic]
 */

import { execFileSync } from "node:child_process";
import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

process.loadEnvFile(path.join(repositoryRoot, ".env"));

const URL_ = process.env.KV_REST_API_URL;
const TOKEN = process.env.KV_REST_API_READ_ONLY_TOKEN;
const args = process.argv.slice(2);
const weeksArg = Number(args[args.indexOf("--weeks") + 1]);
const WEEKS = args.includes("--weeks") && weeksArg > 0 ? weeksArg : 12;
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
  return values.filter(Boolean);
}

// Monday (UTC) of the week holding an ISO date or timestamp, as YYYY-MM-DD.
function weekOf(iso) {
  const date = new Date(iso.slice(0, 10) + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

const thisWeek = weekOf(new Date().toISOString());
const weeks = [];
for (let i = WEEKS - 1; i >= 0; i--) {
  const date = new Date(thisWeek + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - 7 * i);
  weeks.push(date.toISOString().slice(0, 10));
}
const row = Object.fromEntries(
  weeks.map((w) => [
    w,
    {
      visitors: null,
      days: 0,
      previews: 0,
      saved: 0,
      previewSignIns: 0,
      signIns: 0,
      setUp: 0,
      returned: 0,
      readers: new Set(),
    },
  ]),
);

// --- Traffic (Vercel Web Analytics, ~31 days) --------------------------------
if (!args.includes("--no-traffic")) {
  try {
    const output = execFileSync(
      "vercel",
      [
        "metrics",
        "vercel.analytics.page_view.count",
        "--since",
        "30d",
        "--prod",
        "-g",
        "1d",
        "-a",
        "unique/visitorId",
        "--format",
        "json",
      ],
      {
        cwd: repositoryRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    const { data } = JSON.parse(output.slice(output.indexOf("{")));
    for (const point of data) {
      const r = row[weekOf(point.timestamp)];
      if (!r) continue;
      r.visitors =
        (r.visitors || 0) +
        point.vercel_analytics_page_view_count_unique_visitorId;
      r.days++;
    }
  } catch {
    console.log("(Vercel CLI unavailable: traffic column left blank)\n");
  }
}

// --- Previews and athletes (KV) ----------------------------------------------
const previews = await scanValues(
  "sj:preview:*",
  (key) => !key.startsWith("sj:preview:dev:"),
);
for (const p of previews) {
  const r = p.firstStartedAt && row[weekOf(p.firstStartedAt)];
  if (!r) continue;
  r.previews++;
  if (p.firstSaveAt) r.saved++;
  if (p.signedInAt) r.previewSignIns++;
}

const users = await scanValues("sj:user:*", (key) => !OWNER_PATTERN.test(key));
for (const u of users) {
  const readDays = Object.keys(u.sheetReadDays || {}).sort();
  for (const d of readDays) row[weekOf(d)]?.readers.add(u);
  const r = u.firstSignInAt && row[weekOf(u.firstSignInAt)];
  if (!r) continue;
  r.signIns++;
  if (readDays.length) r.setUp++;
  if (readDays.some((d) => d > readDays[0])) r.returned++;
}

// --- Print -------------------------------------------------------------------
const pad = (value, width) => String(value).padStart(width);
const perThousand = (n, d) => (d ? ((n / d) * 1000).toFixed(1) : "-");
console.log(
  "week of      visitor-days  previews  saved  (signed in)  sign-ins  per 1k  set up  came back  readers",
);
for (const w of weeks) {
  const r = row[w];
  const partial = r.visitors !== null && r.days < 7 ? `*` : " ";
  console.log(
    `${w}  ${pad(r.visitors ?? "-", 11)}${partial}  ${pad(r.previews, 8)}  ${pad(r.saved, 5)}  ${pad(r.previewSignIns, 11)}  ${pad(r.signIns, 8)}  ${pad(perThousand(r.signIns, r.days === 7 ? r.visitors : 0), 6)}  ${pad(r.setUp, 6)}  ${pad(r.returned, 9)}  ${pad(r.readers.size, 7)}`,
  );
}
console.log(
  "\n* partial week of traffic data. Sign-ins and later steps are by week of first sign-in;",
);
console.log(
  "  'came back' keeps growing for recent weeks. Previews tracked from 2026-12-08.",
);
