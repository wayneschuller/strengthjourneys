// Offline regression checks. No KV credentials or network calls.
import assert from "node:assert/strict";
import "./source-loader.mjs";
process.env.KV_REST_API_URL = "https://offline.invalid";
process.env.KV_REST_API_TOKEN = "offline";
const { cleanJourney } = await import("@/pages/api/journey");
const { visit, journey, flushJourney, pendingJourneyId } =
  await import("@/lib/analytics/journey");
const sent = [],
  storage = new Map();
let now = Date.now();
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
now += 1800001;
sessionStorage.setItem = () => {
  throw Error("storage blocked");
};
journey("slider");
flushJourney();
assert.notEqual(pendingJourneyId(), fresh);
assert.equal(sent.at(-1).events[0].page, "/log");
assert.ok(cleanJourney(sent.at(-1)));
console.log("Session journey checks passed.");
