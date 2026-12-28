/**
 * Checks the warm-up ramps: a few well known ones exactly, then the rules every
 * ramp must keep across the whole range of weights the calculator allows.
 *
 * Run with: node scripts/validate-warmups.mjs
 */
import assert from "node:assert/strict";

import "./source-loader.mjs";

const { generateSessionSets, getPlateChange } =
  await import("../src/lib/warmups.js");

const ramp = (weight, reps, isMetric, ...options) =>
  generateSessionSets(weight, reps, isMetric ? 20 : 45, isMetric, ...options)
    .map((set) => `${set.reps}@${set.weight}`)
    .join(" ");

assert.equal(ramp(225, 5, false), "10@45 5@135 3@185 5@225");
assert.equal(ramp(315, 3, false), "10@45 5@135 3@225 2@275 3@315");
assert.equal(ramp(130, 5, true), "10@20 5@70 3@110 1@120 5@130");
assert.equal(ramp(160, 1, true), "10@20 5@70 3@120 1@150 1@160");
assert.equal(
  ramp(200, 1, true, "red", 5),
  "10@20 5@70 5@120 1@170 1@190 1@200",
);
// Choosing red has to put reds on the bar, not just allow them.
const topPlates = (weight, preference) =>
  generateSessionSets(weight, 1, 20, true, preference)
    .at(-1)
    .plateBreakdown.platesPerSide.map((p) => `${p.count}x${p.weight}`)
    .join(" ");
assert.equal(topPlates(200, "red"), "3x25 1x15");
assert.equal(topPlates(220, "red"), "4x25");
assert.equal(topPlates(200, "blue"), "4x20 1x10");
// The bar alone needs no ramp, and a light top set has no room for six.
assert.equal(ramp(20, 5, true), "5@20");
assert.equal(ramp(40, 5, true, null, 6), "10@20 5@25 3@30 2@35 5@40");
console.log("Known ramps passed");

// Plates come off from the outside in.
const plates = (...weights) => weights.map((weight) => ({ weight, count: 1 }));
const change = getPlateChange(plates(20, 10), plates(20, 15));
assert.deepEqual(
  [change.remove, change.add].map((side) => side.map((p) => p.weight)),
  [[10], [15]],
);
console.log("Plate change checks passed");

let count = 0;
for (const isMetric of [true, false]) {
  const step = isMetric ? 2.5 : 5;
  for (const bar of isMetric ? [15, 20] : [35, 45]) {
    for (const preference of ["red", "blue"]) {
      for (let weight = bar; weight <= (isMetric ? 300 : 700); weight += step) {
        for (const [reps, wanted] of [
          [1, null],
          [5, null],
          [12, 4],
          [3, 6],
        ]) {
          const sets = generateSessionSets(
            weight,
            reps,
            bar,
            isMetric,
            preference,
            wanted,
          );
          const label = `${reps}@${weight} on ${bar}, ${preference}, ${wanted}`;
          assert.ok(
            sets.length - 1 <= (wanted ?? 6),
            `too many sets: ${label}`,
          );
          assert.equal(sets.at(-1).weight, weight, label);
          sets.forEach((set, i) => {
            const { platesPerSide, closestWeight } = set.plateBreakdown;
            const loaded = platesPerSide.reduce(
              (total, plate) => total + 2 * plate.weight * plate.count,
              bar,
            );
            assert.equal(loaded, closestWeight, `plates: ${label}`);
            if (preference === "blue") {
              const red = isMetric ? 25 : 55;
              assert.ok(
                platesPerSide.every((plate) => plate.weight !== red),
                `red plate: ${label}`,
              );
            }
            if (i === 0) return;
            const before = sets[i - 1];
            assert.ok(set.weight > before.weight, `not climbing: ${label}`);
            if (!set.isTopSet) {
              assert.equal(loaded, set.weight, `weight: ${label}`);
              assert.ok(set.reps <= before.reps, `reps rising: ${label}`);
            }
          });
          count += 1;
        }
      }
    }
  }
}
console.log(`Ramp rules passed on ${count} ramps`);
