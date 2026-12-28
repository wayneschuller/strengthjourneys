// Verify live record comparisons and sharing boundaries on synthetic sessions.
import assert from "node:assert/strict";
import "./source-loader.mjs";

const { buildLiftCoachContext } =
  await import("../src/lib/ai/lift-coach-context.js");

const liftType = "Deadlift";
const sessionDate = "2026-12-18";
const double = {
  liftType,
  date: sessionDate,
  reps: 2,
  weight: 162.5,
  unitType: "kg",
};
const previous = { ...double, date: "2024-07-14", weight: 170, reps: 3 };
const year = { ...double, date: "2026-12-01", weight: 155 };
const lifetime = { ...double, date: "2023-01-01", weight: 180 };
function context(todaySets, history = [lifetime, previous, year]) {
  return buildLiftCoachContext({
    liftType,
    sessionDate,
    todaySets,
    parsedData: history,
    isMetric: true,
    topLiftsByTypeAndReps: { [liftType]: [[], [lifetime]] },
    topLiftsByTypeAndRepsLast12Months: { [liftType]: [[], [year]] },
  }).context;
}
const actual = context([double]);
assert.match(actual, /Best in nearly 2½ years/);
assert.match(actual, /Last matched by 3@170kg/);
assert.doesNotMatch(actual, /beats the 12-month best/);
assert.equal(context([{ ...double, _pending: true }]), actual);
assert.doesNotMatch(context([double, double]), /Log badge/);
assert.match(context([{ ...double, weight: 185 }]), /beats the lifetime best/);
assert.match(context([double], [year]), /beats the 12-month best/);
console.log("Live coach record checks passed");

const {
  coachSharing,
  defaultCoachChoices,
  liveGoalsOnly,
  nextCoachSheet,
  planTargetsOnly,
  sharesLess,
  startingChoices,
  trainingSelection,
} = await import("../src/lib/ai/coach-sharing.js");
const { sheetKey } = await import("../src/lib/sheet/sheet-key.js");
const { buildLogSessionPromptSummaries } =
  await import("../src/lib/ai/review-prompts.js");
const { buildCoachLiftingSummary } =
  await import("../src/lib/ai/coach-lifting-summary.js");
const full = trainingSelection(true);
const saved = { ...full, coachSheet: "test" };
assert.equal(coachSharing(null, null, "test").any, false);
// Everything on, for one sheet only.
const starting = defaultCoachChoices("test", null);
assert.equal(coachSharing(starting, null, "test").automatic, true);
assert.equal(coachSharing(starting, null, "test").bio, true);
assert.equal(coachSharing(starting, null, "other").automatic, false);
assert.equal(defaultCoachChoices("test", false).bio, false);
// What being told about AI switches on: the default for someone who never
// chose, their own choices for someone sharing everything, nothing otherwise.
const start = (choices, args) =>
  startingChoices({
    canCoach: true,
    sheetId: "test",
    hasNeverChosen: false,
    sharing: coachSharing(choices, null, "test"),
    legacyBio: null,
    ...args,
  });
const first = start(null, { hasNeverChosen: true });
assert.equal(coachSharing(first, null, "test").automatic, true);
assert.equal(start(null, { hasNeverChosen: true, canCoach: false }), null);
assert.equal(start(null, { hasNeverChosen: true, sheetId: null }), null);
assert.equal(start(null), null);
assert.equal(start(trainingSelection(false)), null);
assert.equal(start({ ...full, records: false }), null);
assert.equal(start(starting), null);
const moved = start({ ...full, bio: false, notes: false, coachSheet: "old" });
assert.equal(coachSharing(moved, null, "test").automatic, true);
assert.equal(moved.bio, false);
assert.equal(moved.notes, false);
assert.equal(coachSharing(full, true, "test").bio, true);
assert.equal(coachSharing(full, true, "test").automatic, false);
// Notes go along unless switched off, but never on their own.
assert.equal(coachSharing(full, false, "test").notes, true);
assert.equal(
  coachSharing({ ...full, notes: false }, false, "test").notes,
  false,
);
assert.equal(coachSharing(null, false, "test").notes, false);
// A save that can't offer coaching must not withdraw an earlier yes.
const save = { full: true, canCoach: false, sheetId: null, previous: "test" };
assert.equal(nextCoachSheet(save), "test");
assert.equal(nextCoachSheet({ ...save, previous: null }), null);
assert.equal(nextCoachSheet({ ...save, full: false }), null);
assert.equal(
  nextCoachSheet({ ...save, canCoach: true, sheetId: "new" }),
  sheetKey("new"),
);
// Sharing less keeps the numbers and drops the wording.
assert.equal(sharesLess("[true,true]", "[true,false]"), true);
assert.equal(sharesLess("[false,true]", "[true,true]"), false);
assert.equal(sharesLess(undefined, "[true,true]"), true);
const secret = "private wording";
const bare = JSON.stringify([
  planTargetsOnly({
    note: secret,
    lifts: [{ liftType, reps: 5, weight: 100, reason: secret }],
  }),
  liveGoalsOnly({
    [liftType]: {
      text: secret,
      goal: { nextTopSet: { reps: 5, weight: 100 }, coachReason: secret },
      compare: { text: secret },
      compareGoal: { coachReason: secret },
    },
  }),
]);
assert.ok(!bare.includes(secret) && bare.includes("100"));
assert.equal(coachSharing(saved, false, "other").automatic, false);
assert.equal(coachSharing(saved, false, "test").automatic, true);
for (const key of Object.keys(full)) {
  const partial = coachSharing(
    { ...saved, all: true, [key]: false },
    false,
    "test",
  );
  assert.equal(partial.any, true);
  assert.equal(partial.automatic, false);
}

const todaySets = [{ ...double, notes: "private today" }];
const parsedData = [{ ...year, notes: "private history" }, ...todaySets];
for (const includeNotes of [false, true]) {
  const sharing = coachSharing(
    { ...saved, notes: includeNotes },
    false,
    "test",
  );
  const live = buildLiftCoachContext({
    liftType,
    sessionDate,
    todaySets,
    parsedData,
    isMetric: true,
    sessionNote: "private session",
    includeNotes,
  }).context;
  for (const note of ["private today", "private history", "private session"])
    assert.equal(live.includes(note), includeNotes);
  const review = buildLogSessionPromptSummaries({
    sessionLiftsWithPending: { [liftType]: todaySets },
    isMetric: true,
    includeNotes,
  });
  assert.equal(review.join("").includes("private today"), includeNotes);
  const summary = buildCoachLiftingSummary(
    { sharing, parsedData, isMetric: true, today: sessionDate },
    sessionDate,
  );
  assert.equal(summary.includes("private today"), includeNotes);
  assert.equal(summary.includes("private history"), includeNotes);
}
console.log("Coach sharing checks passed");

const profile = {
  parsedData: [double],
  today: sessionDate,
  isMetric: true,
  age: 40,
  sex: "male",
  bodyWeight: 83,
  athleteHeightCm: 175,
  bodyweightSeries: [{ date: sessionDate, kg: 83, notes: "private weigh-in" }],
};
for (const bio of [true, false]) {
  for (const notes of [true, false]) {
    const sharing = coachSharing({ bio, notes }, null, "test");
    const summary = buildCoachLiftingSummary({ ...profile, sharing });
    assert.equal(summary.includes("Age 40"), bio);
    assert.equal(summary.includes("private weigh-in"), bio && notes);
    assert.ok(!summary.includes(liftType));
  }
}
console.log("Profile and weigh-in checks passed");

// Building up to a target, and when an earlier suggestion is spent.
const { buildUpFact, previousAdvice, standingFact, targetReachedFact } =
  await import("../src/lib/ai/coach-session.js");
const goal = { nextTopSet: { reps: 2, weight: 165 }, unit: "kg" };
const at = (reps, weight) => ({ ...double, reps, weight });
const ramp = [at(4, 110), at(1, 140)];
assert.match(buildUpFact(goal, ramp), /heavier than 140kg/);
assert.match(buildUpFact(goal, ramp), /85% of the target.*92% is 152.5kg/);
assert.equal(buildUpFact(null, ramp), "");
for (const next of [at(2, 165), at(1, 165), at(3, 130), at(1, 140), at(0, 150)])
  assert.equal(buildUpFact(goal, [...ramp, next]), "");
assert.equal(targetReachedFact(goal, ramp), "");
const reached = [...ramp, at(2, 165)];
assert.match(
  targetReachedFact(goal, reached),
  /1 set at it so far and 0 lighter/,
);
assert.match(targetReachedFact(goal, reached), /132.5 to 147.5kg/);
assert.match(
  targetReachedFact(goal, [...reached, at(2, 165), at(5, 140)]),
  /2 sets at it so far and 1 lighter set since/,
);
const lifter = {
  age: 52,
  sex: "male",
  bodyWeight: 104,
  isMetric: true,
  e1rmFormula: "Brzycki",
  standards: {
    [liftType]: { beginner: 115, intermediate: 143, advanced: 191, elite: 224 },
  },
};
const topped = [...ramp, at(2, 165)];
const standing = standingFact(goal, topped, liftType, lifter);
assert.match(standing, /170kg .* rates Intermediate for a 52-year-old man/);
assert.doesNotMatch(standing, /25-year-old/);
const big = { nextTopSet: { reps: 1, weight: 190 }, unit: "kg" };
assert.match(
  standingFact(big, [at(1, 190)], liftType, lifter),
  /Intermediate for a 25-year-old man/,
);
// Not shared, not there yet, or already said on an earlier set.
assert.equal(standingFact(goal, topped, liftType, null), "");
assert.equal(standingFact(goal, ramp, liftType, lifter), "");
assert.equal(standingFact(goal, [...topped, at(2, 170)], liftType, lifter), "");
const advice = { text: "Take 3@130kg", nextSet: { reps: 3, weight: 130 } };
assert.equal(previousAdvice(advice, true, ramp), "");
assert.match(previousAdvice(advice, true, [at(3, 130)]), /3@130kg/);
assert.match(previousAdvice(advice, true, [at(0, 140)]), /3@130kg/);
assert.ok(
  !JSON.stringify([
    planTargetsOnly({ asked: secret, lifts: [] }),
    liveGoalsOnly({ [liftType]: { asked: secret, goal: { asked: secret } } }),
  ]).includes(secret),
);
console.log("Build-up and earlier advice checks passed");
