/**
 * node scripts/session-journey-stats.mjs --days 14 [--dev] [--source google]
 *   [--device mobile] [--landing /how-strong-am-i] [--limit 20]
 * Use --daily for long-run milestone counts. No raw session or user IDs printed.
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { repositoryRoot } from "./source-loader.mjs";
const { sessionForReport, receiptForReport, dailyForReport } =
  await import("@/lib/analytics/journey-storage");
const { journeyPrefix, storedEventNames } =
  await import("@/lib/analytics/journey-schema");

const eventLabel = (name) => storedEventNames[name] ?? name;
const { values: opts } = parseArgs({
  options: Object.fromEntries(
    [
      "days",
      "source",
      "device",
      "landing",
      "limit",
      "daily",
      "dev",
      "example",
    ].map((k) => [
      k,
      { type: ["daily", "dev", "example"].includes(k) ? "boolean" : "string" },
    ]),
  ),
});
const days = Number(opts.days ?? 14),
  limit = Number(opts.limit ?? 20);
if (
  !Number.isInteger(days) ||
  days < 1 ||
  days > (opts.daily ? 365 : 30) ||
  !Number.isInteger(limit) ||
  limit < 1
)
  throw Error("Choose 1–30 days (365 for --daily) and a positive limit");
const prefix = journeyPrefix(opts.dev ? "dev" : "production");
const now = Date.now(),
  since = now - days * 86400000;
const day = (t) => new Date(t).toISOString().slice(0, 10);
if (!opts.example && existsSync(repositoryRoot + "/.env"))
  process.loadEnvFile(repositoryRoot + "/.env");
async function call(command) {
  const token = process.env.KV_REST_API_READ_ONLY_TOKEN;
  const url = process.env.KV_REST_API_URL;
  if (!url || !token)
    throw Error(
      "Set KV_REST_API_URL and KV_REST_API_READ_ONLY_TOKEN, or use --example.",
    );
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body: JSON.stringify(command),
  });
  const { result, error } = await response.json();
  if (error || !response.ok)
    throw Error("Read-only KV request failed: " + (error ?? response.status));
  return result;
}

async function load() {
  let cursor = "0";
  const keys = new Set();
  do {
    const [next, batch] = await call([
      "SCAN",
      cursor,
      "MATCH",
      prefix + ":session:*",
      "COUNT",
      1000,
    ]);
    cursor = String(next);
    for (const key of batch)
      if (key.split(":").at(-2) >= day(since)) keys.add(key);
  } while (cursor !== "0");
  const rows = [],
    all = [...keys];
  for (let i = 0; i < all.length; i += 50) {
    const group = all.slice(i, i + 50);
    const values = await call([
      "MGET",
      ...group,
      ...group.map((k) => prefix + ":oauth:" + k.split(":").at(-1)),
    ]);
    for (const [j, value] of values.slice(0, group.length).entries()) {
      if (!value) continue;
      const row = sessionForReport(JSON.parse(value)),
        receipt = receiptForReport(
          JSON.parse(values[j + group.length] ?? "null"),
        );
      if (row.start >= since && row.start <= now && !receipt?.internal)
        rows.push({ ...row, receipt });
    }
  }
  return rows;
}
function example() {
  return [
    [
      "slider",
      "bench",
      "age",
      "import_click",
      "picker",
      "file",
      "imported",
      "sex",
      "google",
      "signed_in",
      "linked",
      "read",
    ],
    ["slider", "signin_click", "primer", "google", "signed_in"],
    ["slider", "save_seen", "import_click", "picker", "file", "import_error"],
    ["import_seen", "import_click", "picker", "file", "imported"],
    [
      "slider",
      "bench",
      "age",
      "circles_result_seen",
      "save_click",
      "typed_preview",
    ],
    [
      "rank_click",
      "typed_preview",
      "signin_click",
      "primer",
      "primer_dismissed",
    ],
    [
      "rank_seen",
      "rank_click",
      "typed_preview",
      "rank_result_seen",
      "signin_seen",
      "signin_click",
      "primer",
      "google",
      "signed_in",
    ],
  ].map((names, i) => ({
    source: "google",
    device: "mobile",
    start: now - 3600000,
    events: ["page", ...names].map((name, j) => ({
      name,
      ms: j * 1000,
      page: "/how-strong-am-i",
      detail: name === "imported" ? "hevy" : "",
    })),
    receipt: i === 0 ? { drive: true, newAccount: true } : null,
  }));
}

function storySummary(rows, challengeOnly) {
  const sessions = [];
  for (const { events } of rows) {
    const page = events.filter((e) => e.page === "/how-strong-am-i");
    const arrival = page.findIndex((e) => e.name === "challenge_open");
    if (!page.length || (challengeOnly && arrival < 0)) continue;
    sessions.push(
      page.slice(challengeOnly ? arrival + 1 : 0).map((e) => e.name),
    );
  }
  const count = (name) =>
    sessions.filter((names) => names.includes(name)).length;
  const firstEdit = (names) =>
    names.findIndex((name) => ["squat", "bench", "deadlift"].includes(name));
  return {
    cohort: challengeOnly ? "After challenge arrival" : "All calculator visits",
    sessions: sessions.length,
    liftEdits: sessions.filter((names) => firstEdit(names) >= 0).length,
    seen: count("story_seen"),
    opened: count("story_open"),
    nativeRequests: count("story_native"),
    nativeResolved: count("story_shared"),
    downloads: count("story_download"),
    challengesCopied: count("challenge_copy"),
    resultsCopied: count("copy"),
    shareActionsAfterEdit: sessions.filter((names) => {
      const edit = firstEdit(names);
      return (
        edit >= 0 &&
        names
          .slice(edit + 1)
          .some((name) =>
            [
              "story_shared",
              "story_download",
              "challenge_copy",
              "copy",
            ].includes(name),
          )
      );
    }).length,
  };
}

function describe({ events, source, device, receipt, start }) {
  const first = (name) => events.findIndex((e) => e.name === name);
  const has = (name) => first(name) >= 0;
  const imported = has("imported"),
    signed = Boolean(receipt) || has("signed_in");
  const end = events.findIndex((e) =>
    ["imported", "signed_in"].includes(e.name),
  );
  const pre = events.slice(0, end < 0 ? events.length : end);
  const activity = pre.filter(
    (e) =>
      !["page", "demo", "second_page", "second_tool", "third_tool"].includes(
        e.name,
      ) && !e.name.endsWith("_seen"),
  );
  const path = pre
    .filter((e) => e.name === "page")
    .map((e) => e.page)
    .join(" → ");
  const beforeImport = pre.findIndex(
    (e) =>
      ["import_click", "picker", "file"].includes(e.name) ||
      e.page.startsWith("/import"),
  );
  const last =
    beforeImport < 0
      ? null
      : pre
          .slice(0, beforeImport)
          .filter((e) => !e.name.endsWith("_seen"))
          .at(-1);
  const stages = [
    "read",
    "linked",
    "signed_in",
    "google",
    "primer",
    "signin_click",
    "rank_result_seen",
    "typed_preview",
    "save_click",
    "rank_invalid",
    "rank_click",
    "circles_result_seen",
    "club_result_seen",
    "imported",
    "import_error",
    "invalid_file",
    "file",
    "picker",
    "import_click",
    "quick_input",
    "slider",
  ];
  const stage =
    receipt && !has("signed_in")
      ? "callback without return"
      : (stages.find(has) ??
        (activity.length ? "other activity" : "no action"));
  const intent = activity.some((e) =>
    [
      "quick_input",
      "rank_click",
      "slider",
      "calculator",
      "stepper",
      "three_lifts",
      "age",
      "sex",
      "bodyweight",
      "copy",
    ].includes(e.name),
  );
  return {
    source,
    device,
    landing: events[0].page,
    day: day(start),
    events,
    has,
    pre,
    activity,
    imported,
    signed,
    direct: signed && !imported,
    read: has("read"),
    receipt,
    path,
    last: last && (last.name === "page" ? last.page : last.name),
    stage,
    intent,
    missed:
      intent && !pre.some((e) => /^(save|import)_(seen|click)$/.test(e.name)),
    sequence: pre
      .filter(
        (e) =>
          !e.name.endsWith("_seen") &&
          !["second_page", "second_tool", "third_tool"].includes(e.name),
      )
      .map((e) => (e.name === "page" ? e.page : eventLabel(e.name)))
      .join(" → "),
  };
}
const rate = (a, b) => (b ? ((100 * a) / b).toFixed(2) + "%" : "—");
function summary(group) {
  const n = group.length;
  const count = (key) => group.filter((r) => r[key]).length;
  return {
    sessions: n,
    engaged: count("intent"),
    noExposure: count("missed"),
    imports: count("imported"),
    importRate: rate(count("imported"), n),
    direct: count("direct"),
    directRate: rate(count("direct"), n),
    signIns: count("signed"),
    firstSignIns: group.filter((r) => r.receipt?.newAccount).length,
    signInRate: rate(count("signed"), n),
    reads: count("read"),
  };
}
function table(title, rows, keys, order = "sessions") {
  const groups = new Map();
  for (const row of rows) {
    for (const key of new Set([keys(row)].flat().filter(Boolean))) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
  }
  console.log("\n" + title);
  console.table(
    [...groups]
      .map(([group, list]) => ({ group, ...summary(list) }))
      .sort((a, b) => b[order] - a[order] || b.sessions - a.sessions)
      .slice(0, limit),
  );
}
// Start at the first observation of each milestone. A CTA near the top of
// the page can precede the result. Never credit it to the result below it.
function afterResults(rows) {
  const milestones = [
    "typed_preview",
    "rank_result_seen",
    "circles_result_seen",
    "club_result_seen",
  ];
  return milestones
    .map((name) => {
      const tails = [];
      for (const { events } of rows) {
        const i = events.findIndex((e) => e.name === name);
        if (i >= 0) tails.push(events.slice(i + 1));
      }
      const count = (...names) =>
        tails.filter((events) => events.some((e) => names.includes(e.name)))
          .length;
      return {
        milestone: eventLabel(name),
        sessions: tails.length,
        saveClicks: count("save_click"),
        signInVisible: count("signin_seen"),
        signInClicks: count("signin_click"),
        primer: count("primer"),
        primerDismissed: count("primer_dismissed"),
        googleStarted: count("google"),
        browserReturns: count("signed_in"),
        importClicks: count("import_click"),
        filePreviews: count("imported"),
        editOrClear: count("preview_edit", "preview_clear"),
      };
    })
    .filter((row) => row.sessions);
}
function duration(rows, name) {
  const times = rows
    .flatMap((r) =>
      r.events
        .filter((e) => e.name === name)
        .slice(0, 1)
        .map((e) => e.ms / 1000),
    )
    .sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  return {
    event: eventLabel(name),
    n: times.length,
    medianSeconds: times.length
      ? (times[mid] + times[Math.floor((times.length - 1) / 2)]) / 2
      : null,
  };
}

if (opts.daily) {
  if (opts.example || opts.source || opts.landing || opts.device)
    throw Error(
      "Daily counters are unfiltered. Use the session report for segments.",
    );
  const totals = [];
  for (let i = 0; i < days; i++) {
    const date = day(now - i * 86400000);
    const fields = await call(["HGETALL", prefix + ":daily:" + date]);
    totals.push({ date, ...dailyForReport(fields) });
  }
  console.log(
    "UTC landing dates, all sessions including internal. Each event counted once per session.",
  );
  console.log(
    "Historical save counters include Rank My Lifts. Daily hashes lack placement, so use session reports for a clean split.",
  );
  console.table(totals);
} else {
  const rows = (opts.example ? example() : await load())
    .map(describe)
    .filter((r) =>
      ["device", "landing", "source"].every(
        (k) => !opts[k] || r[k] === opts[k],
      ),
    );
  console.log(
    opts.example ? "SYNTHETIC EXAMPLE" : prefix,
    new Date(since).toISOString(),
    "through",
    new Date(now).toISOString(),
  );
  console.log(
    "Sessions, including unfinished visits. Direct means sign-in without a file import. Associations are observational.",
  );
  console.table([summary(rows)]);
  console.log(
    "Strength Stories by session. Downloads and native handoffs do not confirm a post.",
  );
  console.table([storySummary(rows, false), storySummary(rows, true)]);
  console.log(
    "Subsequent milestones per session after the first preview or visible result. Columns are independent and rows can overlap.",
  );
  console.table(afterResults(rows));
  table("Acquisition", rows, (r) => r.source);
  table("First page", rows, (r) => r.landing);
  table("Most imports by first page", rows, (r) => r.landing, "imports");
  table("Most direct sign-ins by first page", rows, (r) => r.landing, "direct");
  table("Screen width", rows, (r) => r.device);
  table("Landing day UTC", rows, (r) => r.day);
  const actions = new Set(rows.flatMap((r) => r.pre.map((e) => e.name)));
  console.log(
    "Pre-conversion comparisons within the chosen acquisition segment (percentage point difference, exposed minus unexposed)",
  );
  const comparisons = [];
  for (const action of actions) {
    const yes = rows.filter((r) => r.pre.some((e) => e.name === action));
    if (!yes.length || yes.length === rows.length) continue;
    function gap(key) {
      const n = yes.filter((r) => r[key]).length;
      return (
        100 *
        (n / yes.length -
          (rows.filter((r) => r[key]).length - n) / (rows.length - yes.length))
      ).toFixed(2);
    }
    comparisons.push({
      action: eventLabel(action),
      with: yes.length,
      without: rows.length - yes.length,
      importGap: gap("imported"),
      directGap: gap("direct"),
      signInGap: gap("signed"),
    });
  }
  console.table(comparisons.sort((a, b) => b.with - a.with).slice(0, limit));
  table("Milestones before first import or sign-in", rows, (r) =>
    r.pre.map((e) => eventLabel(e.name)),
  );
  table(
    "After file import, before sign-in",
    rows.filter((r) => r.imported),
    (r) => {
      const tail = r.events.slice(
        r.events.findIndex((e) => e.name === "imported") + 1,
      );
      const end = tail.findIndex((e) => e.name === "signed_in");
      return tail
        .slice(0, end < 0 ? tail.length : end)
        .map((e) => (e.name === "page" ? e.page : eventLabel(e.name)));
    },
  );
  table("CTA exposure and actions by page", rows, (r) =>
    r.events
      .filter((e) =>
        /^(rank|signin|save|import)_(seen|click)$|^primer(_dismissed)?$|^google$/.test(
          e.name,
        ),
      )
      .map((e) => [e.page, eventLabel(e.name), e.detail].join(" ")),
  );
  table("Last meaningful action before file selection", rows, (r) => {
    const i = r.activity.findIndex((e) => ["picker", "file"].includes(e.name));
    return i > 0
      ? eventLabel(
          r.activity.slice(0, i).findLast((e) => e.name !== "import_click")
            ?.name,
        )
      : null;
  });
  table(
    "Pages before import",
    rows.filter((r) => r.imported),
    (r) => r.path,
  );
  table(
    "Import journeys",
    rows.filter((r) => r.imported),
    (r) => r.sequence,
  );
  table(
    "Direct sign-in journeys",
    rows.filter((r) => r.direct),
    (r) => r.sequence,
  );
  table("Last action or page before import entry", rows, (r) =>
    eventLabel(r.last),
  );
  table(
    "Import intent by source guide (unknown otherwise)",
    rows.filter((r) =>
      r.events.some(
        (e) =>
          ["import_click", "file", "picker", "import_source"].includes(
            e.name,
          ) || e.page === "/import",
      ),
    ),
    (r) =>
      r.events.find((e) => e.name === "import_source")?.detail || "unknown",
  );
  table(
    "Successful file imports by detected format",
    rows.filter((r) => r.imported),
    (r) => r.events.find((e) => e.name === "imported").detail,
  );
  table("Import steps including retries (distinct sessions)", rows, (r) =>
    r.events
      .filter((e) =>
        [
          "import_click",
          "file",
          "picker",
          "invalid_file",
          "import_error",
          "imported",
        ].includes(e.name),
      )
      .map((e) => eventLabel(e.name)),
  );
  table(
    "Unconverted file attempts by guide",
    rows.filter((r) => r.has("file") && !r.imported),
    (r) =>
      r.events.find((e) => e.name === "import_source")?.detail || "unknown",
  );
  table("Drive explanation dismissed, grouped by placement", rows, (r) =>
    r.events
      .filter((e) => e.name === "primer_dismissed")
      .map((e) => e.detail || "untagged"),
  );
  table(
    "Furthest step without sign-in",
    rows.filter((r) => !r.signed),
    (r) => eventLabel(r.stage),
  );
  table(
    "Sign-in and activation",
    rows.filter((r) => r.signed),
    (r) => [
      r.receipt
        ? r.receipt.newAccount
          ? "first sign-in"
          : "existing account"
        : "browser return only",
      r.receipt?.drive == null
        ? "scope unknown"
        : r.receipt.drive
          ? "Drive granted"
          : "Drive missing",
      eventLabel(r.stage),
    ],
  );
  table(
    "Opportunities by landing page, ranked by engaged sessions without observed Save or Import exposure or click",
    rows,
    (r) => r.landing,
    "noExposure",
  );
  console.table(
    ["imported", "google", "signed_in", "read"].map((e) => duration(rows, e)),
  );
  console.log(
    "authenticated_browser_returned timing measures the browser return. Sign-in totals also include callbacks without a return.",
  );
}
