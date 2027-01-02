// Everyday things to compare a weight with on the Strength Unwrapped cards.
//
// The cards get shared with people who do not lift, and a comparison only helps
// them when they can picture it. So one bar is compared with one object of
// about the same weight, and a big total with a countable number of things: a
// few elephants, never a quarter of a million chickens.
//
// Weights are typical figures in pounds, rounded; both units use the same list.

import { pickRecapPhrase } from "@/components/year-recap/phrases";
import { toLb } from "@/lib/weight-units";

// Close enough for "about as heavy as".
const MAX_SINGLE_ERROR = 0.13;

const MIN_COUNT = 3;
const MAX_COUNT = 40;

const SINGLE_OBJECTS = [
  { name: "a packed suitcase", weight: 50, emoji: "🧳" },
  { name: "a Labrador", weight: 70, emoji: "🐕" },
  { name: "a bag of cement", weight: 94, emoji: "🧱" },
  { name: "a cheetah", weight: 120, emoji: "🐆" },
  { name: "a St Bernard", weight: 140, emoji: "🐕" },
  { name: "a full beer keg", weight: 160, emoji: "🍺" },
  { name: "a washing machine", weight: 190, emoji: "🧺" },
  { name: "a newborn elephant", weight: 230, emoji: "🐘" },
  { name: "a full-size fridge", weight: 270, emoji: "🧊" },
  { name: "an NFL lineman", weight: 315, emoji: "🏈" },
  { name: "a silverback gorilla", weight: 360, emoji: "🦍" },
  { name: "a male lion", weight: 415, emoji: "🦁" },
  { name: "an upright piano", weight: 480, emoji: "🎹" },
  { name: "a grizzly bear", weight: 560, emoji: "🐻" },
  { name: "a vending machine", weight: 650, emoji: "🥤" },
  { name: "a touring motorbike", weight: 800, emoji: "🏍️" },
];

const COUNTED_OBJECTS = [
  { name: "blue whales", weight: 300000, emoji: "🐋" },
  { name: "empty Boeing 737s", weight: 91000, emoji: "✈️" },
  { name: "school buses", weight: 25000, emoji: "🚌" },
  { name: "elephants", weight: 13000, emoji: "🐘" },
  { name: "cars", weight: 4000, emoji: "🚗" },
  { name: "cows", weight: 1500, emoji: "🐄" },
  { name: "vending machines", weight: 650, emoji: "🥤" },
  { name: "Labradors", weight: 70, emoji: "🐕" },
];

/**
 * One thing that weighs about as much as a loaded bar.
 * @param {number} weight
 * @param {string} unitType - "kg" or "lb".
 * @returns {{name: string, emoji: string}|null} Null when nothing is close.
 */
export function compareOneLift(weight, unitType) {
  const lb = toLb(weight, unitType);
  if (!(lb > 0)) return null;
  const errorOf = (object) => Math.abs(object.weight / lb - 1);
  const closest = SINGLE_OBJECTS.reduce((best, object) =>
    errorOf(object) < errorOf(best) ? object : best,
  );
  return errorOf(closest) <= MAX_SINGLE_ERROR ? closest : null;
}

/**
 * A large total as a number of things you could count. Hashed rather than
 * random, so the saved image names the same animal as the card on screen.
 * @param {number} total
 * @param {string} unitType - "kg" or "lb".
 * @param {...(string|number)} seedParts
 * @returns {{count: number, name: string, emoji: string}|null}
 */
export function compareTotal(total, unitType, ...seedParts) {
  const lb = toLb(total, unitType);
  const options = COUNTED_OBJECTS.map((object) => ({
    ...object,
    count: Math.round(lb / object.weight),
  })).filter(({ count }) => count >= MIN_COUNT && count <= MAX_COUNT);
  return options.length > 0
    ? pickRecapPhrase(options, ...seedParts, Math.round(total))
    : null;
}
