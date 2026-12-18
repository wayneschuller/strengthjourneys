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
