// Offline regression checks. No KV credentials or network calls.
import assert from "node:assert/strict";
import "./source-loader.mjs";
process.env.KV_REST_API_URL = "https://offline.invalid";
process.env.KV_REST_API_TOKEN = "offline";
const { default: handleJourney, cleanJourney } =
  await import("@/pages/api/journey");
const { visit, journey, flushJourney, pendingJourneyId } =
  await import("@/lib/analytics/journey");
const sent = [],
  storage = new Map();
let now = Date.now();
const origin = now;
globalThis.performance = { timeOrigin: origin, now: () => now - origin };
Date.now = () => now;
Object.assign(globalThis, {
  document: { referrer: "https://www.google.com.au/search?q=private" },
  location: new URL("https://www.strengthjourneys.xyz/how-strong-am-i?age=23"),
  innerWidth: 390,
  sessionStorage: {
    getItem: (key) => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  },
  fetch: async (url, opts) => {
    assert.equal(url, "/api/journey");
    sent.push(JSON.parse(opts.body));
  },
});
visit("authenticated", "/", false);
journey("linked");
flushJourney();
assert.equal(sent.length, 0);
visit("unauthenticated", "/how-strong-am-i", true);
for (const action of [
  "slider",
  "bench",
  "slider",
  "squat",
  "deadlift",
  "save_seen",
  "typed_preview",
]) {
  now += 50;
  journey(action);
}
visit("unauthenticated", "/import/hevy", false);
journey("import_source", "hevy");
journey("file");
journey("import_error");
journey("file");
journey("imported", "hevy");
journey("google", "preview_banner");
const id = pendingJourneyId();
assert.ok(id);
visit("authenticated", "/", false);
journey("linked");
journey("read");
journey("age");
flushJourney();
const row = sent.at(-1);
assert.equal(row.source, "google");
assert.equal(row.device, "mobile");
assert.ok(!JSON.stringify(row).includes("private"));
assert.ok(!JSON.stringify(row).includes("age=23"));
assert.equal(row.id, id);
assert.deepEqual(
  row.events.map((e) => e.name),
  [
    "page",
    "slider",
    "bench",
    "squat",
    "second_lift",
    "deadlift",
    "three_lifts",
    "save_seen",
    "typed_preview",
    "page",
    "second_page",
    "import_source",
    "file",
    "import_error",
    "file",
    "imported",
    "google",
    "signed_in",
    "linked",
    "read",
  ],
);
assert.deepEqual(cleanJourney({ ...row, email: "stripped" }), row);
const midnight = Date.parse("2026-12-12T00:00:00.100Z");
for (const skew of [-3600000, 121000, 3600000]) {
  const shifted = { ...row, start: midnight - row.events.at(-1).ms + skew };
  const corrected = cleanJourney(shifted, midnight);
  assert.equal(corrected.start, midnight - row.events.at(-1).ms);
  assert.deepEqual(corrected.events, row.events);
}
assert.equal(cleanJourney({ ...row, start: now - 3 * 86400000 }), null);
assert.equal(
  cleanJourney({
    ...row,
    events: [...row.events, { ...row.events.at(-1), ms: 86400001 }],
  }),
  null,
);

assert.equal(cleanJourney({ ...row, id: "invalid" }), null);
assert.equal(
  cleanJourney({
    ...row,
    events: [{ ...row.events[0], page: "/path?private" }],
  }),
  null,
);
assert.equal(
  cleanJourney({
    ...row,
    events: [...row.events, { ...row.events[0], name: "arbitrary" }],
  }),
  null,
);
visit("unauthenticated", "/log", true);
assert.notEqual(pendingJourneyId(), id);
const fresh = pendingJourneyId();
Date.now = () => now + 3600000;
now += 500;
journey("calculator");
flushJourney();
assert.equal(pendingJourneyId(), fresh);
assert.equal(sent.at(-1).events.at(-1).ms, 500);
Date.now = () => now;
now += 1800001;
sessionStorage.setItem = () => {
  throw Error("storage blocked");
};
journey("slider");
flushJourney();
assert.notEqual(pendingJourneyId(), fresh);
assert.equal(sent.at(-1).events[0].page, "/log");
assert.ok(cleanJourney(sent.at(-1)));
const {
  sessionForStorage,
  sessionForReport,
  receiptForReport,
  dailyForReport,
} = await import("@/lib/analytics/journey-storage");
const { storedEventNames } = await import("@/lib/analytics/journey-schema");
const stored = sessionForStorage(row);
assert.equal(stored.schemaVersion, 2);
assert.equal(stored.acquisitionChannel, "google");
assert.equal(stored.landingPath, "/how-strong-am-i");
assert.equal(
  stored.events.find((e) => e.name === "import_file_preview_created")
    .detectedImportSource,
  "hevy",
);
assert.equal(
  stored.events.find((e) => e.name === "google_sign_in_started").ctaPlacement,
  "preview_banner",
);
assert.deepEqual(sessionForReport(stored), row);
assert.deepEqual(sessionForReport(row), row);
assert.deepEqual(
  dailyForReport(["google", "2", "google_sign_in_started", "3"]),
  { google_sign_in_started: 5 },
);
assert.deepEqual(
  receiptForReport({
    schemaVersion: 2,
    isFirstRecordedSignIn: true,
    requiredDriveScopeGranted: null,
    isInternalAccount: false,
  }),
  { newAccount: true, drive: null, internal: false },
);
assert.throws(() => sessionForReport({ schemaVersion: 3 }));
// Historical Rank My Lifts impressions and taps were tagged as saves.
// Keep real saves and placement-free daily counts unchanged.
const oldRank = {
  ...row,
  events: [
    row.events[0],
    ...["save_seen", "save_click"].map((name) => ({
      ...row.events[0],
      name,
      detail: "quick_entry",
    })),
    { ...row.events[0], name: "save_click", detail: "how_strong" },
  ],
};
for (const decoded of [
  cleanJourney(oldRank),
  sessionForReport(oldRank),
  sessionForReport(sessionForStorage(oldRank)),
]) {
  assert.deepEqual(
    decoded.events.map((e) => e.name),
    ["page", "rank_seen", "rank_click", "save_click"],
  );
}
assert.deepEqual(
  dailyForReport(["save_cta_clicked", "3", "rank_lifts_cta_clicked", "2"]),
  { save_cta_clicked: 3, rank_lifts_cta_clicked: 2 },
);
const steps = [
  "rank_seen",
  "rank_click",
  "rank_invalid",
  "rank_result_seen",
  "circles_result_seen",
  "club_result_seen",
  "preview_edit",
  "preview_clear",
  "primer_dismissed",
];
const instrumented = cleanJourney({
  ...row,
  events: [
    row.events[0],
    ...steps.map((name) => ({
      ...row.events[0],
      name,
      detail:
        name === "primer_dismissed" ? "quick_lifts_ranked" : "quick_entry",
    })),
  ],
});
assert.deepEqual(
  sessionForReport(sessionForStorage(instrumented)),
  instrumented,
);
assert.deepEqual(
  instrumented.events.slice(1).map((e) => e.detail),
  ["quick_entry", "quick_entry", "", "", "", "", "", "", "quick_lifts_ranked"],
);
const storySteps = [
  "challenge_open",
  "story_seen",
  "story_click",
  "story_open",
  "story_group",
  "story_native",
  "story_shared",
  "story_cancel",
  "story_failed",
  "story_error",
  "story_download",
  "challenge_copy",
];
const story = cleanJourney({
  ...row,
  events: [
    row.events[0],
    ...storySteps.map((name) => ({
      ...row.events[0],
      name,
      detail: name === "story_group" ? "gym" : "",
    })),
    { ...row.events[0], name: "story_group", detail: "untrusted" },
  ],
});
const storedStory = sessionForStorage(story);
assert.deepEqual(
  story.events.slice(1, -1).map((e) => e.name),
  storySteps,
);
assert.equal(
  storedStory.events.find(
    (e) => e.name === "strength_story_comparison_group_selected",
  ).comparisonGroup,
  "gym",
);
assert.equal(storedStory.events.at(-1).comparisonGroup, undefined);
assert.deepEqual(sessionForReport(storedStory), story);
const names = Object.values(storedEventNames);
assert.equal(names.length, new Set(names).size);
assert.ok(names.every((name) => /^[a-z]+(_[a-z]+)+$/.test(name)));

// Exercise the actual SDK with a fake REST transport. The first reply is
// either the pinned start or a throttle rejection. Only accepted requests
// should proceed to the session and daily-counter write.
for (const pinned of [midnight - 500, 0]) {
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(options.body);
    const pipeline = Array.isArray(payload[0]);
    requests.push(pipeline ? payload[0] : payload);
    const reply = { result: requests.length === 1 ? pinned : 1 };
    return Response.json(pipeline ? [reply] : reply);
  };
  let status;
  await handleJourney(
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      socket: { remoteAddress: "127.0.0.1" },
      body: row,
    },
    {
      status(code) {
        status = code;
        return { end() {} };
      },
    },
  );
  assert.equal(status, pinned ? 204 : 429);
  assert.equal(requests.length, pinned ? 2 : 1);
  assert.match(requests[0][5], /:limit:[a-f0-9]{64}$/);
  if (pinned) {
    assert.ok(requests[1][3].endsWith(`:session:2026-12-11:${row.id}`));
    assert.ok(requests[1][4].endsWith(":daily:2026-12-11"));
    assert.deepEqual(
      JSON.parse(requests[1][5]),
      sessionForStorage({ ...row, start: pinned }),
    );
  }
}
console.log("Session journey checks passed.");
