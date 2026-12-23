/**
 * Shared one-rep-max estimate helpers.
 *
 * Most lifts use the logged weight as the full load. Bodyweight-loaded movements
 * use logged weight as external load, so the share of current bodyweight the
 * movement lifts (all of it for a pull up, about two thirds for a push up) is
 * added for formula math and subtracted again before displaying external-load
 * projections.
 */
import {
  getBodyweightShare,
  isBodyweightLoadLiftName,
} from "@/lib/import/parsers/parser-utilities";
import { convertWeight } from "@/lib/weight-units";

// FIXME: add more formulae from the Wikipedia article?
export const e1rmFormulae = [
  "Brzycki",
  "Epley",
  "McGlothin",
  "Lombardi",
  "Mayhew",
  "OConner",
  "Wathan",
];

// Bodyweight can arrive as a string from a form field, so guard before converting.
function convertWeightUnit(weight, fromUnitType, toUnitType) {
  const numericWeight = Number(weight);
  if (!Number.isFinite(numericWeight)) return null;
  return convertWeight(numericWeight, fromUnitType, toUnitType);
}

export function isBodyweightLoadLift(liftType) {
  return isBodyweightLoadLiftName(liftType);
}

// The part of the athlete's bodyweight this lift moves, in the lift's unit.
export function getBodyWeightForLiftUnit({
  bodyWeight,
  bodyWeightUnitType = "lb",
  liftUnitType = "lb",
  liftType,
}) {
  if (!bodyWeight) return null;
  const converted = convertWeightUnit(
    bodyWeight,
    bodyWeightUnitType,
    liftUnitType,
  );
  if (converted == null) return null;
  return liftType ? converted * getBodyweightShare(liftType) : converted;
}

export function estimateLiftE1RM({
  reps,
  weight,
  equation,
  liftType,
  bodyWeight,
  bodyWeightUnitType = "lb",
  liftUnitType = "lb",
}) {
  const numericWeight = Number(weight);
  if (!Number.isFinite(numericWeight)) return 0;

  if (!isBodyweightLoadLift(liftType)) {
    return estimateE1RM(reps, numericWeight, equation);
  }

  const bodyWeightForLift = getBodyWeightForLiftUnit({
    bodyWeight,
    bodyWeightUnitType,
    liftUnitType,
    liftType,
  });

  if (!bodyWeightForLift || bodyWeightForLift <= 0) {
    return estimateE1RM(reps, numericWeight, equation);
  }

  const addedWeight = readAddedWeight(numericWeight, {
    bodyWeight,
    bodyWeightUnitType,
    liftUnitType,
  });
  // As on a barbell, a single is what they lifted and needs no estimate. The
  // rounding only clears what subtracting a converted bodyweight leaves.
  if (reps === 1) return Math.round(addedWeight * 100) / 100;
  return Math.round(
    estimateE1RM(reps, addedWeight + bodyWeightForLift, equation) -
      bodyWeightForLift,
  );
}

// Apps log a bodyweight lift as the load added to it. Some hand-kept sheets
// log the whole load instead, the athlete's own bodyweight typed in ("Chin Ups,
// 106kg"). A load of at least 80% of their bodyweight is read that way, as
// only a handful of elite lifters add that much, and what was added is
// whatever sits above their bodyweight.
function readAddedWeight(
  weight,
  { bodyWeight, bodyWeightUnitType, liftUnitType },
) {
  const wholeBodyWeight = getBodyWeightForLiftUnit({
    bodyWeight,
    bodyWeightUnitType,
    liftUnitType,
  });
  if (!wholeBodyWeight || weight < wholeBodyWeight * 0.8) return weight;
  return Math.max(0, weight - wholeBodyWeight);
}

export function estimateLiftWeightForReps({
  e1rm,
  reps,
  equation,
  liftType,
  bodyWeight,
  bodyWeightUnitType = "lb",
  liftUnitType = "lb",
}) {
  const numericE1RM = Number(e1rm);
  if (!Number.isFinite(numericE1RM)) return 0;

  if (!isBodyweightLoadLift(liftType)) {
    return estimateWeightForReps(numericE1RM, reps, equation);
  }

  const bodyWeightForLift = getBodyWeightForLiftUnit({
    bodyWeight,
    bodyWeightUnitType,
    liftUnitType,
    liftType,
  });

  if (!bodyWeightForLift || bodyWeightForLift <= 0) {
    return estimateWeightForReps(numericE1RM, reps, equation);
  }

  return Math.round(
    estimateWeightForReps(numericE1RM + bodyWeightForLift, reps, equation) -
      bodyWeightForLift,
  );
}

/**
 * The estimated 1RM of a logged set, in the unit asked for.
 *
 * A log can hold kg and lb sets side by side, so an estimate made from the raw
 * weight is only comparable with others in that same unit. Use this whenever
 * estimates from different sets are compared with each other ("kg" is the
 * neutral choice) or with a strength standard (the standard's unit).
 *
 * The estimate is made in the unit the set was logged in and then converted,
 * without rounding again. A set asked for in its own unit is therefore exactly
 * estimateE1RM's answer, and a log in one unit ranks its sets just as it would
 * on raw estimates: rounding to whole kilograms would tie two pound sets a
 * pound or two apart.
 *
 * @param {{ reps: number, weight: number, unitType: string }} entry
 * @param {string} equation
 * @param {"kg"|"lb"} unitType
 */
export function estimateEntryE1RM(entry, equation, unitType) {
  const native = estimateE1RM(entry?.reps ?? 0, entry?.weight ?? 0, equation);
  return convertWeight(native, entry?.unitType, unitType);
}

// Return a rounded 1 rep max
// For theory see: https://en.wikipedia.org/wiki/One-repetition_maximum
export function estimateE1RM(reps, weight, equation) {
  if (reps === 0) return 0; // A failure predicts nothing. :(
  if (reps === 1) return weight; // Heavy single requires no estimate!

  // Cap the repetitions at 20 for calculating estimated 1RM
  reps = Math.min(reps, 20);

  switch (equation) {
    case "Epley":
      return Math.round(weight * (1 + reps / 30));
    case "McGlothin":
      return Math.round((100 * weight) / (101.3 - 2.67123 * reps));
    case "Lombardi":
      return Math.round(weight * Math.pow(reps, 0.1));
    case "Mayhew":
      return Math.round(
        (100 * weight) / (52.2 + 41.9 * Math.pow(Math.E, -0.055 * reps)),
      );
    case "OConner":
      return Math.round(weight * (1 + reps / 40));
    // The formula list, saved preferences and URLs spell it "Wathan", so
    // accept both or every Wathan estimate silently falls through to Brzycki.
    case "Wathan":
    case "Wathen":
      return Math.round(
        (100 * weight) / (48.8 + 53.8 * Math.pow(Math.E, -0.075 * reps)),
      );
    case "Brzycki":
      return Math.round(weight / (1.0278 - 0.0278 * reps));
    default: // Repeat Brzycki formula as a default here
      return Math.round(weight / (1.0278 - 0.0278 * reps));
  }
}

// Reverse e1RM to estimate weight for a given rep count based on a known 1RM
export function estimateWeightForReps(e1rm, reps, equation) {
  if (reps === 0) return 0; // No reps, no weight
  if (reps === 1) return e1rm; // 1RM is the e1rm itself
  reps = Math.min(reps, 20); // Cap at 20, consistent with estimateE1RM

  switch (equation) {
    case "Epley":
      return Math.round(e1rm / (1 + reps / 30));
    case "McGlothin":
      return Math.round((e1rm * (101.3 - 2.67123 * reps)) / 100);
    case "Lombardi":
      return Math.round(e1rm / Math.pow(reps, 0.1));
    case "Mayhew":
      return Math.round(
        (e1rm * (52.2 + 41.9 * Math.pow(Math.E, -0.055 * reps))) / 100,
      );
    case "OConner":
      return Math.round(e1rm / (1 + reps / 40));
    // The formula list, saved preferences and URLs spell it "Wathan", so
    // accept both or every Wathan estimate silently falls through to Brzycki.
    case "Wathan":
    case "Wathen":
      return Math.round(
        (e1rm * (48.8 + 53.8 * Math.pow(Math.E, -0.075 * reps))) / 100,
      );
    case "Brzycki":
      return Math.round(e1rm * (1.0278 - 0.0278 * reps));
    default: // Default to Brzycki
      return Math.round(e1rm * (1.0278 - 0.0278 * reps));
  }
}
