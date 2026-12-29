// Offline checks of the guided start: which lifts, which weights, and
// how they go up. No KV credentials or network calls.
import assert from "node:assert/strict";
import "./source-loader.mjs";

const { getNextLiftPlan } =
  await import("@/components/log/big-four-next-up-utils");
const { getDashboardStage } =
  await import("@/lib/home-dashboard/dashboard-stage");
const { describeGuidedPlan, getBigFourRanks } =
  await import("@/lib/guided-start");
const { REMEMBERED_BEST_NOTE } = await import("@/lib/remembered-bests");
const { interpolateStandardKG, LiftingStandardsKG } =
  await import("@/lib/lifting-standards-kg");
const { BIG_FOUR_LIFT_TYPES } = await import("@/lib/lifts/lift-registry");

const standards = Object.fromEntries(
  BIG_FOUR_LIFT_TYPES.map((lift) => [
    lift,
    Object.fromEntries(
      Object.entries(
        interpolateStandardKG(20, 79.4, "male", lift, LiftingStandardsKG),
      ).map(([level, kg]) => [level, Math.round(kg * 2.2046)]),
    ),
  ]),
);
const set = (date, liftType, reps, weight, notes = "") => ({
  date,
  liftType,
  reps,
  weight,
  unitType: "lb",
  notes,
});
const work = (date, lift, weight, notes) =>
  [1, 2, 3].map(() => set(date, lift, 5, weight, notes));
const best = (lift, weight, date = "2026-12-22") =>
  set(date, lift, 1, weight, REMEMBERED_BEST_NOTE);
const plan = (parsedData, referenceDate = "2026-12-29") => {
  const { dashboardStage } = getDashboardStage({
    parsedData,
    rawRows: parsedData.length,
  });
  const result = getNextLiftPlan({
    parsedData,
    referenceDate,
    isMetric: false,
    dashboardStage,
    barWeight: 45,
  });
  if (process.argv.includes("--show")) {
    console.log(
      dashboardStage,
      result.phase,
      result.lifts
        .map(
          (l) =>
            `${l.liftType} ${JSON.stringify(l.nextTopSet ?? l.firstTimeTarget)}`,
        )
        .join(" | "),
      "\n  ",
      Object.values(describeGuidedPlan(result)).join(" / "),
    );
  }
  return result;
};
const names = ({ lifts }) => lifts.map(({ liftType }) => liftType);
const target = ({ lifts }, name) => {
  const lift = lifts.find(({ liftType }) => liftType === name);
  return (lift.nextTopSet ?? lift.firstTimeTarget).weight;
};

// A saved best is a record, not a session, and sets the starting weight.
const bencher = [best("Bench Press", 185)];
assert.equal(
  getDashboardStage({ parsedData: bencher, rawRows: 1 }).dataMaturityStage,
  "no_sessions",
);
const first = plan(bencher);
assert.equal(first.phase, "first");
assert.deepEqual(names(first), ["Bench Press", "Back Squat"]);
assert.equal(target(first, "Bench Press"), 135);
assert.equal(first.nextNewLift, "Deadlift");
// Longer ago starts lighter.
assert.equal(
  target(plan([best("Bench Press", 185, "2024-12-29")]), "Bench Press"),
  120,
);
// Nothing typed: two lifts, neither assumed known.
assert.deepEqual(names(plan([])), ["Back Squat", "Bench Press"]);
// All four typed: still two lifts, from their own numbers.
assert.deepEqual(
  names(plan(BIG_FOUR_LIFT_TYPES.map((lift) => best(lift, 200)))),
  ["Bench Press", "Back Squat"],
);
// A squatter keeps the squat and meets the bench.
assert.deepEqual(names(plan([best("Back Squat", 225)])), [
  "Back Squat",
  "Bench Press",
]);

// One new lift a session, then the rotation.
const day1 = [
  ...bencher,
  ...work("2026-12-29", "Bench Press", 135),
  ...work("2026-12-29", "Back Squat", 95),
];
const second = plan(day1, "2026-12-31");
assert.deepEqual(names(second), ["Back Squat", "Bench Press", "Deadlift"]);
assert.equal(target(second, "Bench Press"), 140);
assert.equal(second.newLift, "Deadlift");
const day2 = [
  ...day1,
  ...work("2026-12-31", "Back Squat", 100),
  ...work("2026-12-31", "Bench Press", 140),
  set("2026-12-31", "Deadlift", 5, 135),
];
const third = plan(day2, "2027-01-02");
assert.deepEqual(names(third), ["Back Squat", "Strict Press", "Deadlift"]);
assert.equal(third.nextNewLift, null);
const day3 = [...day2, ...work("2027-01-02", "Strict Press", 65)];
const fourth = plan(day3, "2027-01-04");
assert.equal(fourth.phase, "program");
assert.deepEqual(names(fourth), ["Back Squat", "Bench Press", "Deadlift"]);

// A pain note rests the lift, and only that lift. "No pain" does not.
const sore = (note) =>
  plan(
    [
      ...bencher,
      ...work("2026-12-29", "Bench Press", 135),
      ...work("2026-12-29", "Back Squat", 95, note),
    ],
    "2026-12-31",
  );
assert.deepEqual(names(sore("knees felt weird, stopped")), [
  "Bench Press",
  "Deadlift",
]);
assert.deepEqual(sore("knee pain").restingLifts, ["Back Squat"]);
assert.equal(names(sore("no knee pain today")).length, 3);
assert.equal(names(sore("easy, painted the gym")).length, 3);

// Ranks fill in as lifts are trained.
const options = { standards, isMetric: false };
const ranks = getBigFourRanks({ parsedData: bencher, ...options });
assert.equal(ranks.filter(({ rating }) => rating).length, 1);
assert.equal(ranks[0].isRemembered, true);
assert.ok(ranks[0].level >= 1 && ranks[0].level <= 5);

// Linear progression: up a step once every set of five is done, the same
// weight until then, and room for fives after a day of triples.
const { getNoviceStep } =
  await import("@/components/log/big-four-next-up-utils");
const step = (liftType, entries, referenceDate = "2026-12-31") =>
  getNoviceStep({
    parsedData: entries,
    liftType,
    referenceDate,
    isMetric: false,
  })?.next.weight;
const fives = work("2026-12-29", "Back Squat", 95);
assert.equal(step("Back Squat", fives), 100);
assert.equal(step("Back Squat", fives.slice(0, 2)), 95);
assert.equal(step("Back Squat", fives, "2027-01-20"), 95);
assert.equal(step("Back Squat", [{ ...fives[0], reps: 3 }]), 85);
assert.equal(step("Deadlift", work("2026-12-29", "Deadlift", 135)), 145);
assert.equal(step("Back Squat", []), undefined);

const warmupThenTriple = [
  { ...fives[0], weight: 45 },
  { ...fives[0], reps: 3 },
];
assert.equal(step("Back Squat", warmupThenTriple), 85);

// The guided month ends 30 days after the first real session.
const { isGuidedStart } = await import("@/lib/guided-start");
const guidedOn = (today, dashboardStage = "first_month") =>
  isGuidedStart({ parsedData: fives, dashboardStage, today });
assert.equal(guidedOn("2027-01-27"), true);
assert.equal(guidedOn("2027-01-28"), false);
assert.equal(guidedOn("2026-12-30", "established"), false);

// The log's own set buttons build to the same weight as the card.
const { getLiftBlockCoachingState } =
  await import("@/components/log/lift-block-coaching-state");
const block = getLiftBlockCoachingState({
  dashboardStage: "starter_sample",
  isMetric: false,
  liftType: "Bench Press",
  parsedData: bencher,
  realSets: [],
  sessionDate: "2026-12-29",
  sex: "male",
  standards,
  storedBarType: null,
  storedPlatePreference: "blue",
});
assert.equal(block.mode, "firstLiftEmpty");
assert.equal(block.telemetryContext.anchorWeight, 135);

// With no best typed in there is no target: they work up from the empty bar,
// and the log follows until the weight is found.
assert.equal(target(first, "Back Squat"), null);
const onTheLog = (liftType, done, dashboardStage = "starter_sample") => {
  const realSets = done.map(([reps, weight]) =>
    set("2026-12-29", liftType, reps, weight),
  );
  const { buttons, inSessionCoaching } = getLiftBlockCoachingState({
    dashboardStage,
    isMetric: false,
    liftType,
    parsedData: realSets,
    realSets,
    lastRealSet: realSets.at(-1),
    sessionDate: "2026-12-29",
    sex: "male",
    standards,
    storedBarType: null,
    storedPlatePreference: "blue",
  });
  return {
    offers: buttons.map(({ reps, weight }) => `${reps}@${weight}`),
    says: inSessionCoaching?.body ?? "",
  };
};
const squat = (...done) => onTheLog("Back Squat", done);
assert.equal(squat().offers[0], "5@45");
assert.match(squat().says, /empty bar/);
assert.deepEqual(squat([5, 45]).offers, ["5@55", "5@50", "5@45"]);
// Two empty-bar sets are a warmup, three are the work.
assert.equal(squat([5, 45], [5, 45]).offers[0], "5@55");
assert.match(squat([5, 45], [5, 45], [5, 45]).says, /could be it/);
// Staying at a weight says it was found, and so does a set that fell short.
const ramp = [
  [5, 45],
  [5, 65],
  [5, 85],
];
assert.equal(squat(...ramp).offers[0], "5@95");
assert.match(squat(...ramp, [5, 85]).says, /^85lb looks .* 1 more set of 5/);
assert.equal(squat(...ramp, [5, 85]).offers[0], "5@85");
assert.match(squat(...ramp, [5, 85], [5, 85]).says, /could be it/);
assert.match(squat(...ramp, [3, 95]).says, /^85lb looks .* 2 more sets of 5/);
assert.equal(squat([3, 95]).offers[0], "5@85");
// The deadlift climbs faster and needs one work set.
assert.equal(onTheLog("Deadlift", [[5, 45]]).offers[0], "5@65");
assert.match(
  onTheLog("Deadlift", [
    [5, 135],
    [3, 155],
  ]).says,
  /could be it/,
);
// A regular trying a new lift keeps the suggestions they had.
assert.doesNotMatch(
  onTheLog("Strict Press", [[5, 45]], "established").says,
  /bar moved fast/,
);
// The next session starts from the weight that was found.
const found = (n) => [
  ...ramp.slice(0, 2).map(([r, w]) => set("2026-12-29", "Back Squat", r, w)),
  ...work("2026-12-29", "Back Squat", 85).slice(0, n),
];
assert.equal(step("Back Squat", found(1)), 85);
assert.equal(step("Back Squat", found(3)), 90);

// Three sets of five are done after the third, a top set after one.
const { reachedCoachGoal, standingFact } =
  await import("@/lib/ai/coach-session");
// A lift with no target today has nothing to say about reaching it.
assert.equal(
  standingFact(undefined, fives, "Back Squat", {
    standards,
    age: 20,
    sex: "male",
    bodyWeight: 175,
    isMetric: false,
  }),
  "",
);
const goal = { nextTopSet: { sets: 3, reps: 5, weight: 135 }, unit: "lb" };
const sets = work("2026-12-29", "Bench Press", 135);
assert.equal(reachedCoachGoal(goal, sets.slice(0, 2)), false);
assert.equal(reachedCoachGoal(goal, sets), true);
const topSet = { nextTopSet: { reps: 5, weight: 135 }, unit: "lb" };
assert.equal(reachedCoachGoal(topSet, sets.slice(0, 1)), true);

// AI words may only use the session's own numbers.
const { checkGuidedWords } = await import("@/lib/ai/guided-words");
const words = checkGuidedWords(
  {
    headline: "Bench first",
    note: "Three sets at 135lb.",
    lines: [
      { liftType: "Bench Press", line: "Try 225lb." },
      { liftType: "Back Squat", line: "Feet flat." },
    ],
  },
  first,
  "Bench Press: 3x5@135lb",
);
assert.deepEqual(words.lines, { "Back Squat": "Feet flat." });

console.log("Guided start checks passed");
