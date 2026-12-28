/**
 * Warmup generation utilities following progressive warmup methodology
 * and plate breakdown calculations for barbell loading
 */

// Each jump up the ramp is this fraction of the one before, so the big jumps
// come while the bar is light.
const JUMP_TAPER = 0.65;
// How far a warm-up may sit from its ideal weight, as a share of the top set.
const SEARCH_WINDOW = 0.14;
// How quickly drifting from the ideal weight outweighs an easier plate change.
const DRIFT_TOLERANCE = 24;
// Two 10s where a 20 would do reads as clutter on the sleeve.
const REPEATED_SMALL_PLATE_COST = 1.5;
// A bar carrying only big plates is the one everybody recognises: one plate,
// two plates, three plates.
const BIG_PLATES_ONLY_BONUS = 2.5;
// A lifter who picked reds expects to see them, so each red that would fit but
// is left off costs extra. Otherwise 20s cost the same as 25s, and the round
// 100, 140, 180 ramp hides the reds altogether.
const SKIPPED_RED_COST = 3;

/**
 * How many warm-ups, empty bar included, a top set deserves. It follows how
 * many times heavier than the bar the top set is.
 *
 * @param {number} topWeight
 * @param {number} barWeight
 * @returns {number}
 */
export function getRecommendedWarmupCount(topWeight, barWeight) {
  const ratio = topWeight / barWeight;
  if (ratio <= 2.2) return 2;
  if (ratio <= 5.2) return 3;
  if (ratio <= 8.5) return 4;
  if (ratio <= 12.5) return 5;
  return 6;
}

/**
 * Generate all sets (warmups + top set) the way a powerlifter ramps: big jumps
 * that shrink towards the top, reps that fall as the bar gets heavier, and one
 * light set of heavy practice before the set that counts.
 *
 * The whole ramp is chosen at once. Every warm-up has an ideal weight, and the
 * search trades small drifts from it against how many plates have to go on and
 * come off between sets, all the way through to the top set's own loading.
 * That is what lands a ramp on 60, 100, 140 or 135, 225, 315 without a list of
 * landmark weights.
 *
 * @param {number} topWeight - Target weight for the top set
 * @param {number} topReps - Number of reps for the top set
 * @param {number} barWeight - Weight of the barbell
 * @param {boolean} isMetric - Whether using kg (true) or lb (false)
 * @param {string|null} platePreference - "red" or "blue" plate preference; null picks the usual one for the unit
 * @param {number|null} targetWarmupCount - Warmups before the top set, including the bar; null picks a sensible number. Fewer come back when that many would crowd a light top set
 * @returns {Array<{weight: number, reps: number, percentage: number, plateBreakdown: {platesPerSide: Array, remainder: number, closestWeight: number}, isBarOnly?: boolean, isTopSet?: boolean}>} Array of all sets (warmups + top set) with plate breakdowns
 */
export function generateSessionSets(
  topWeight,
  topReps,
  barWeight,
  isMetric,
  platePreference = null,
  targetWarmupCount = null,
) {
  const cleanTop = calculatePlateBreakdown(
    topWeight,
    barWeight,
    isMetric,
    platePreference,
  );
  const topSet = {
    weight: topWeight,
    reps: topReps,
    percentage: 100,
    plateBreakdown: cleanTop,
    isTopSet: true,
  };
  // Nothing to build up to when the top set is the bar itself, or lighter.
  if (!(topWeight > barWeight) || !(topReps > 0)) return [topSet];

  const barSet = {
    weight: barWeight,
    reps: 10,
    percentage: 0,
    isBarOnly: true,
    plateBreakdown: {
      platesPerSide: [],
      remainder: 0,
      closestWeight: barWeight,
    },
  };

  const requestedCount =
    targetWarmupCount ?? getRecommendedWarmupCount(topWeight, barWeight);
  const warmupCount = Math.min(Math.max(Math.round(requestedCount), 2), 6);

  const allowedPlates = getAllowedPlates(
    isMetric ? PLATE_SETS.kg : PLATE_SETS.lb,
    isMetric,
    platePreference,
  );
  const topLoadings = getEasyLoadings(
    (cleanTop.closestWeight - barWeight) / 2,
    allowedPlates,
  );

  // Ask for as many as wanted, then settle for fewer when they would sit on
  // top of one another.
  for (let loadedCount = warmupCount - 1; loadedCount > 0; loadedCount -= 1) {
    const ramp = findBestRamp({
      idealWeights: getIdealWarmupWeights(
        topWeight,
        topReps,
        barWeight,
        loadedCount,
      ),
      topWeight,
      topLoadings,
      barWeight,
      allowedPlates,
      isMetric,
    });
    if (!ramp) continue;

    const toBreakdown = (loading, weight) => ({
      platesPerSide: groupPlates(loading),
      remainder: 0,
      closestWeight: weight,
    });
    return [
      barSet,
      ...ramp.warmups.map(({ weight, loading }) => ({
        weight,
        reps: getWarmupReps(weight / topWeight, topReps),
        percentage: Math.round((weight / topWeight) * 100),
        plateBreakdown: toBreakdown(loading, weight),
      })),
      {
        ...topSet,
        plateBreakdown: {
          ...cleanTop,
          platesPerSide: groupPlates(ramp.topLoading),
        },
      },
    ];
  }

  return [barSet, topSet];
}

/**
 * Where the loaded warm-ups would sit if plates came in any size.
 */
function getIdealWarmupWeights(topWeight, topReps, barWeight, loadedCount) {
  // The last warm-up sits close to the top set, so there is no shock left in
  // it. Only long sets ease off, where practice near the top costs more.
  const lastShare = 0.94 - 0.005 * (Math.min(topReps, 12) - 1);
  // With only one or two stops on the way, spread them out instead.
  const spread = { 1: 0.7, 2: 0.95 }[loadedCount] ?? 1;
  const lastWeight = barWeight + (topWeight * lastShare - barWeight) * spread;

  let jump = 1;
  let climbed = 0;
  const climbs = Array.from({ length: loadedCount }, () => {
    climbed += jump;
    jump *= JUMP_TAPER;
    return climbed;
  });
  return climbs.map(
    (climb) => barWeight + ((lastWeight - barWeight) * climb) / climbed,
  );
}

/** Fives while it is light, triples once it has weight, then one or two. */
function getWarmupReps(share, topReps) {
  if (share <= 0.66) return 5;
  if (share < 0.87 && topReps > 2) return 3;
  if (share < 0.9 && topReps > 1) return 2;
  return share < 0.8 ? 3 : 1;
}

/**
 * Find the cheapest path from the empty bar to the top set, one weight and
 * plate loading per warm-up.
 *
 * @returns {{warmups: Array<{weight: number, loading: Array}>, topLoading: Array}|null} Null when that many warm-ups do not fit
 */
function findBestRamp({
  idealWeights,
  topWeight,
  topLoadings,
  barWeight,
  allowedPlates,
  isMetric,
}) {
  const isLight = topWeight < (isMetric ? 60 : 135);
  const step = (isMetric ? 5 : 10) / (isLight ? 2 : 1);
  const smallestJump = isMetric ? 5 : 10;
  const minJump = Math.max(smallestJump, topWeight * 0.07);
  const minFinalJump = Math.max(smallestJump, topWeight * 0.05);

  let paths = [{ weight: barWeight, loading: [], cost: 0, previous: null }];
  for (const [index, ideal] of idealWeights.entries()) {
    // The last warm-up matters most: too light and the top set is a shock.
    const isLast = index === idealWeights.length - 1;
    const next = [];
    const window = Math.max(topWeight * SEARCH_WINDOW, step);
    const from = Math.max(1, Math.ceil((ideal - window - barWeight) / step));
    const to = Math.floor(
      (Math.min(ideal + window, topWeight - minFinalJump) - barWeight) / step,
    );
    for (let steps = from; steps <= to; steps += 1) {
      const weight = barWeight + steps * step;
      const drift = ((weight - ideal) / topWeight) * 100;
      // Nor should the first plates be a big leap from the empty bar.
      const strictness = isLast || (index === 0 && drift > 0) ? 2 : 1;
      for (const loading of getEasyLoadings(
        (weight - barWeight) / 2,
        allowedPlates,
      )) {
        const arrival = cheapestArrival(
          paths,
          weight,
          loading,
          minJump,
          topWeight,
        );
        if (!arrival) continue;
        next.push({
          ...arrival,
          cost:
            arrival.cost +
            (drift * drift * strictness) / DRIFT_TOLERANCE +
            skippedRedCost(loading, allowedPlates),
        });
      }
    }
    if (next.length === 0) return null;
    paths = next;
  }

  let best = null;
  for (const loading of topLoadings) {
    const arrival = cheapestArrival(
      paths,
      topWeight,
      loading,
      minFinalJump,
      topWeight,
    );
    if (!arrival) continue;
    arrival.cost += skippedRedCost(loading, allowedPlates);
    if (!best || arrival.cost < best.cost) best = arrival;
  }
  if (!best) return null;

  const warmups = [];
  for (let node = best.previous; node?.previous; node = node.previous) {
    warmups.unshift({ weight: node.weight, loading: node.loading });
  }
  return { warmups, topLoading: best.loading };
}

function cheapestArrival(paths, weight, loading, minJump, topWeight) {
  let best = null;
  for (const path of paths) {
    if (weight - path.weight < minJump) continue;
    // A jump bigger than the one before it is a surprise near the top.
    const surprise = path.previous
      ? Math.max(0, weight - path.weight - (path.weight - path.previous.weight))
      : 0;
    const cost =
      path.cost +
      handlingCost(path.loading, loading) +
      ((surprise / topWeight) * 100) ** 2 / (2 * DRIFT_TOLERANCE);
    if (!best || cost < best.cost) {
      best = { weight, loading, cost, previous: path };
    }
  }
  return best;
}

/**
 * Work to turn one loaded sleeve into another. Plates come off from the
 * outside in, so everything outboard of the first difference has to move.
 * Taking a plate off costs more than sliding one on.
 */
function handlingCost(fromLoading, toLoading) {
  const kept = countKeptPlates(fromLoading, toLoading);
  let cost = 0;
  for (let i = kept; i < fromLoading.length; i += 1) cost += 1.5;
  for (let i = kept; i < toLoading.length; i += 1) {
    cost += plateCost(toLoading[i]);
    cost += toLoading[i].reluctance ?? 0;
    if (
      !toLoading[i].isBig &&
      toLoading[i].weight === toLoading[i - 1]?.weight
    ) {
      cost += REPEATED_SMALL_PLATE_COST;
    }
  }
  if (toLoading.every((plate) => plate.isBig)) cost -= BIG_PLATES_ONLY_BONUS;
  return cost;
}

/**
 * The price of each red a sleeve has room for but does without. Only applies
 * when reds are allowed: with blues heaviest there is no rival big plate.
 */
function skippedRedCost(loading, allowedPlates) {
  if (!allowedPlates[1].isBig) return 0;
  const heaviest = allowedPlates[0].weight;
  const perSide = loading.reduce((total, plate) => total + plate.weight, 0);
  const used = loading.filter((plate) => plate.weight === heaviest).length;
  const skipped = Math.floor(perSide / heaviest) - used;
  return skipped * SKIPPED_RED_COST;
}

function countKeptPlates(fromLoading, toLoading) {
  let kept = 0;
  while (
    kept < fromLoading.length &&
    fromLoading[kept].weight === toLoading[kept]?.weight
  ) {
    kept += 1;
  }
  return kept;
}

/** One entry per disc, inside to outside, from {weight, count} groups. */
function listPlates(platesPerSide = []) {
  return [...platesPerSide]
    .sort((a, b) => b.weight - a.weight)
    .flatMap(({ count, ...plate }) =>
      Array.from({ length: count }, () => plate),
    );
}

function groupPlates(loading) {
  const groups = [];
  for (const plate of loading) {
    const last = groups.at(-1);
    if (last?.weight === plate.weight) last.count += 1;
    else groups.push({ ...plate, count: 1 });
  }
  return groups;
}

/**
 * What to do to one side of the bar between two sets, in the order plates
 * really come off and go on.
 *
 * @param {Array} previousPlatesPerSide - {weight, count} groups on the bar now
 * @param {Array} platesPerSide - {weight, count} groups wanted
 * @returns {{remove: Array, add: Array}} {weight, color, count} groups for one side
 */
export function getPlateChange(previousPlatesPerSide, platesPerSide) {
  const from = listPlates(previousPlatesPerSide);
  const to = listPlates(platesPerSide);
  const kept = countKeptPlates(from, to);
  return {
    remove: groupPlates(from.slice(kept)),
    add: groupPlates(to.slice(kept)),
  };
}

/**
 * The simplest ways to load a sleeve to exactly this weight, heaviest plate
 * inside: the cheapest one and any only slightly fiddlier, since a runner-up
 * is often the one that keeps the last set's plates on.
 *
 * @returns {Array<Array>} Loadings, each a list of plates inside to outside
 */
function getEasyLoadings(weightPerSide, allowedPlates) {
  const cheapest = cheapestLoading(weightPerSide, allowedPlates);
  if (!cheapest) return [];
  const budget =
    1 +
    cheapest.reduce((cost, plate) => cost + plate.count * plateCost(plate), 0);
  const loadings = [];
  const place = (index, remaining, cost, loading) => {
    if (remaining < 0.01) {
      loadings.push(loading);
      return;
    }
    for (let i = index; i < allowedPlates.length; i += 1) {
      const plate = allowedPlates[i];
      if (cost + Math.ceil(remaining / plate.weight - 0.001) > budget) return;
      const nextCost = cost + plateCost(plate);
      if (plate.weight > remaining + 0.01 || nextCost > budget) continue;
      place(i, remaining - plate.weight, nextCost, [...loading, plate]);
    }
  };
  place(0, weightPerSide, 0, []);
  return loadings;
}

/**
 * The plates a gym most likely has: 25kg reds are common on metric bars, while
 * 55lb reds are rare and lb lifters think in 45s.
 */
export function getDefaultPlatePreference(isMetric) {
  return isMetric ? "red" : "blue";
}

/**
 * Standard plate sets for kg and lb.
 *
 * Colours follow the IPF/IWF competition code that Rogue and Eliko use on their
 * competition bumpers and calibrated steel, rather than generic Tailwind hues.
 * The code repeats down the ladder (25kg and 2.5kg are both red), which is
 * unambiguous in a real rack because the discs are obviously different objects -
 * so the physical dimensions carry that second signal into the plate diagram.
 *
 * The four coded main plates all share the full 450mm diameter; what separates
 * them on the sleeve is thickness. Only the change plates step down in
 * diameter.
 *
 * @property {number} diameter - Plate diameter in millimetres.
 * @property {number} thickness - Plate thickness in millimetres.
 * @property {boolean} [isBig] - One of the plates a loaded bar is counted in.
 * @property {number} [reluctance] - Extra cost of using it in a ramp. Pound
 *   lifters reach for 45s, 25s and 10s well before a 35.
 */
const ROGUE = {
  red: "#C8102E",
  blue: "#0057B8",
  yellow: "#FFD100",
  green: "#00843D",
  white: "#FFFFFF",
  chrome: "#B6B8BA",
};

export const PLATE_SETS = {
  kg: [
    {
      weight: 25,
      color: ROGUE.red,
      diameter: 450,
      thickness: 87,
      isBig: true,
      name: "25kg",
    },
    {
      weight: 20,
      color: ROGUE.blue,
      diameter: 450,
      thickness: 72,
      isBig: true,
      name: "20kg",
    },
    {
      weight: 15,
      color: ROGUE.yellow,
      diameter: 450,
      thickness: 56,
      reluctance: 1.5,
      name: "15kg",
    },
    {
      weight: 10,
      color: ROGUE.green,
      diameter: 450,
      thickness: 43,
      name: "10kg",
    },
    {
      weight: 5,
      color: ROGUE.white,
      diameter: 228,
      thickness: 26,
      name: "5kg",
    },
    {
      weight: 2.5,
      color: ROGUE.red,
      diameter: 190,
      thickness: 20,
      name: "2.5kg",
    },
    {
      weight: 1.25,
      color: ROGUE.chrome,
      diameter: 160,
      thickness: 16,
      name: "1.25kg",
    },
  ],
  lb: [
    {
      weight: 55,
      color: ROGUE.red,
      diameter: 450,
      thickness: 87,
      isBig: true,
      name: "55lb",
    },
    {
      weight: 45,
      color: ROGUE.blue,
      diameter: 450,
      thickness: 72,
      isBig: true,
      name: "45lb",
    },
    {
      weight: 35,
      color: ROGUE.yellow,
      diameter: 450,
      thickness: 56,
      reluctance: 4,
      name: "35lb",
    },
    {
      weight: 25,
      color: ROGUE.green,
      diameter: 450,
      thickness: 43,
      name: "25lb",
    },
    {
      weight: 10,
      color: ROGUE.white,
      diameter: 228,
      thickness: 26,
      name: "10lb",
    },
    { weight: 5, color: ROGUE.red, diameter: 190, thickness: 20, name: "5lb" },
    {
      weight: 2.5,
      color: ROGUE.chrome,
      diameter: 160,
      thickness: 16,
      name: "2.5lb",
    },
  ],
};

/**
 * Diameter of a full-size disc, used as the reference when the diagram scales
 * plates relative to one another. Both dimensions share this scale, so a plate
 * drawn from the diagram keeps its real width-to-height ratio.
 */
export const FULL_PLATE_DIAMETER = 450;

/**
 * Look up the physical dimensions for a plate weight so callers that build
 * plate objects by hand (the onboarding demo bar) still get sensible
 * proportions.
 *
 * @param {number} weight - Plate weight in the current unit
 * @param {boolean} isMetric - Whether the weight is kg (true) or lb (false)
 * @returns {{diameter: number, thickness: number}} Dimensions in millimetres
 */
export function getPlateDimensions(weight, isMetric) {
  const plate = (isMetric ? PLATE_SETS.kg : PLATE_SETS.lb).find(
    (p) => p.weight === weight,
  );
  return {
    diameter: plate?.diameter ?? FULL_PLATE_DIAMETER,
    thickness: plate?.thickness ?? 72,
  };
}

/**
 * Get allowed plate set based on preference.
 * Blue preferred: never show red (25kg/55lb) - only blue and smaller.
 * Red preferred: allow all plates - the ramp starts on a red wherever that is sensible,
 * and blue fills in behind it.
 * @param {Array} allPlates - Full plate set (kg or lb)
 * @param {boolean} isMetric - Whether using kg (true) or lb (false)
 * @param {string|null} platePreference - "red" or "blue"; null picks the usual one for the unit
 * @returns {Array} Filtered plate set
 */
function getAllowedPlates(allPlates, isMetric, platePreference) {
  const preference = platePreference ?? getDefaultPlatePreference(isMetric);
  if (preference === "blue") {
    const redWeight = isMetric ? 25 : 55;
    return allPlates.filter((p) => p.weight !== redWeight);
  }
  return allPlates;
}

/**
 * How awkward a loading is to actually put on a bar. Every disc costs one, and
 * a change plate costs an extra one on top: a sleeve carrying three pairs of
 * fractionals is far fiddlier than the disc count alone suggests, and it buries
 * the big coded plates that tell a lifter at a glance what is on the bar.
 *
 * @param {Object} plate - One of PLATE_SETS
 * @returns {number} Cost, where lower is a nicer bar to load
 */
function plateCost(plate) {
  const isChangePlate =
    (plate?.diameter ?? FULL_PLATE_DIAMETER) < FULL_PLATE_DIAMETER;
  return isChangePlate ? 2 : 1;
}

/**
 * Cheapest way to make a given weight on one sleeve.
 *
 * Loading largest-plate-first is not actually the simplest bar: 180lb a side
 * greedily becomes 55+55+55+10+5, where four 45s do the same job with no change
 * plates at all. This walks every reachable weight once and keeps the cheapest
 * way to reach each, which finds those even splits. Plates are considered
 * heaviest first and ties keep the incumbent, so an even split lands on the
 * biggest plates that produce it.
 *
 * @param {number} weightPerSide - Target weight for one side
 * @param {Array} allowedPlates - Permitted plates, heaviest first
 * @returns {Array|null} {weight, count} objects, or null if it cannot be searched
 */
function cheapestLoading(weightPerSide, allowedPlates) {
  const smallest = allowedPlates[allowedPlates.length - 1]?.weight;
  if (!smallest || weightPerSide <= 0) return [];

  // Work in whole units of the smallest plate so the walk is over integers.
  const steps = Math.floor(weightPerSide / smallest + 1e-9);
  if (steps > 20000) return null; // absurd input; let the caller fall back

  const cost = new Array(steps + 1).fill(Infinity);
  const via = new Array(steps + 1).fill(null);
  cost[0] = 0;
  for (let step = 1; step <= steps; step += 1) {
    for (const plate of allowedPlates) {
      const plateSteps = Math.round(plate.weight / smallest);
      if (plateSteps > step) continue;
      const previous = cost[step - plateSteps];
      if (previous === Infinity) continue;
      const candidate = previous + plateCost(plate);
      if (candidate < cost[step]) {
        cost[step] = candidate;
        via[step] = plate;
      }
    }
  }
  if (cost[steps] === Infinity) return null;

  const counts = new Map();
  for (let step = steps; step > 0;) {
    const plate = via[step];
    counts.set(plate.weight, (counts.get(plate.weight) ?? 0) + 1);
    step -= Math.round(plate.weight / smallest);
  }
  return allowedPlates
    .filter((plate) => counts.has(plate.weight))
    .map((plate) => ({ ...plate, count: counts.get(plate.weight) }));
}

/**
 * Calculate plate breakdown for a given total weight.
 * Minimizes plate count. Blue preferred: never show red. Red preferred: allow blue when it helps.
 * @param {number} totalWeight - Total weight including bar
 * @param {number} barWeight - Weight of the barbell
 * @param {boolean} isMetric - Whether using kg (true) or lb (false)
 * @param {string} platePreference - "red" or "blue" to prefer red or blue plates
 * @returns {Object} { platesPerSide, remainder, closestWeight }
 */
export function calculatePlateBreakdown(
  totalWeight,
  barWeight,
  isMetric,
  platePreference = null,
) {
  if (totalWeight < barWeight) {
    return {
      platesPerSide: [],
      remainder: totalWeight - barWeight,
      closestWeight: barWeight,
    };
  }

  const allPlates = isMetric ? PLATE_SETS.kg : PLATE_SETS.lb;
  const allowedPlates = getAllowedPlates(allPlates, isMetric, platePreference);
  const weightPerSide = (totalWeight - barWeight) / 2;

  if (weightPerSide < 0) {
    return {
      platesPerSide: [],
      remainder: weightPerSide,
      closestWeight: barWeight,
    };
  }

  // Prefer the cheapest bar to load. Greedy stays as the fallback for inputs too
  // large to search, where largest-plates-first is the sane answer anyway.
  let result = cheapestLoading(weightPerSide, allowedPlates);
  if (result === null) {
    result = [];
    let remaining = weightPerSide;
    for (const plate of allowedPlates) {
      const count = Math.floor(remaining / plate.weight);
      if (count > 0) {
        result.push({ ...plate, count });
        remaining -= count * plate.weight;
      }
    }
  }

  result.sort((a, b) => b.weight - a.weight);
  const totalPlatesWeight = result.reduce(
    (sum, p) => sum + p.weight * p.count,
    0,
  );
  const actualWeight = barWeight + totalPlatesWeight * 2;
  const remainder = totalWeight - actualWeight;

  return {
    platesPerSide: result,
    remainder: Math.abs(remainder) < 0.01 ? 0 : remainder,
    closestWeight: actualWeight,
  };
}
