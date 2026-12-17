/**
 * Pick one performance worth calling out per training day. This is separate
 * from the PR tables, which deliberately rank every set, including warm-ups.
 */
import { format, subMonths } from "date-fns";

import { estimateEntryE1RM } from "@/lib/estimate-e1rm";
import { toKg } from "@/lib/weight-units";

// The same sets The Week in Iron prints, including repeated work sets and
// ties. Compare estimated singles in kg so mixed-unit sessions work too.
export function getSessionTopSets(sets) {
  const estimates = sets.map((set) => estimateEntryE1RM(set, "Brzycki", "kg"));
  const best = Math.max(...estimates);
  return sets.filter((set, i) => set.reps > 0 && estimates[i] >= best - 1e-6);
}

export function processSessionHighlights(
  entries,
  lifetimeBests,
  today = new Date(),
) {
  const start = format(subMonths(today, 6), "yyyy-MM-dd");
  const end = format(today, "yyyy-MM-dd");
  const highlights = new Map();
  const histories = new Map();

  // Parsed entries are chronological. Group only one day at a time.
  const day = new Map();
  function finishDay() {
    for (const sets of day.values()) {
      const top = getSessionTopSets(sets);
      const byReps = new Map();
      for (const set of top) {
        if (
          set.reps > 10 ||
          !(set.weight > 0) ||
          /\bwarm[ -]?up\b/i.test(set.notes ?? "")
        )
          continue;
        const previous = byReps.get(set.reps);
        if (
          !previous ||
          toKg(set.weight, set.unitType) >
            toKg(previous.weight, previous.unitType)
        )
          byReps.set(set.reps, set);
      }
      for (const set of byReps.values()) {
        const key = `${set.liftType}|${set.reps}`;
        if (!histories.has(key)) histories.set(key, []);
        histories.get(key).push(set);
      }
    }
    day.clear();
  }

  let date;
  for (const set of entries) {
    if (set.date > end || !(set.reps > 0)) continue;
    if (set.date !== date) {
      finishDay();
      date = set.date;
    }
    if (!day.has(set.liftType)) day.set(set.liftType, []);
    day.get(set.liftType).push(set);
  }
  finishDay();

  for (const history of histories.values()) {
    // The first logged set for a rep count is flagged as a PR by the
    // parser. Wait for a previous comparable top set before celebrating it.
    const recent = [];
    for (const [index, set] of history.entries()) {
      if (set.date >= start) recent.push(set);
      if (!index || !set.isHistoricalPR) continue;
      const best = lifetimeBests[set.liftType]?.[set.reps - 1]?.[0];
      const allTime = best === set;
      if (allTime || !highlights.has(set.date)) {
        highlights.set(set.date, { set, allTime, historical: true });
      }
    }

    // Five out of five isn't a distinction. Each day gets one place even
    // if the lifter did five identical sets. Earlier dates win equal loads.
    if (recent.length <= 5) continue;
    recent.sort(
      (a, b) => toKg(b.weight, b.unitType) - toKg(a.weight, a.unitType),
    );
    for (const [index, set] of recent.slice(0, 5).entries()) {
      const current = highlights.get(set.date);
      const rank = index + 1;
      if (!current || (!current.historical && rank < current.rank))
        highlights.set(set.date, { set, rank });
    }
  }
  return highlights;
}
