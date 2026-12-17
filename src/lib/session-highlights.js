/**
 * A session's top sets: the ones The Week in Iron prints. What is worth
 * calling out about a day lives in best-since.js, as the log's badges do.
 */
import { estimateEntryE1RM } from "@/lib/estimate-e1rm";

// The same sets The Week in Iron prints, including repeated work sets and
// ties. Compare estimated singles in kg so mixed-unit sessions work too.
export function getSessionTopSets(sets) {
  const estimates = sets.map((set) => estimateEntryE1RM(set, "Brzycki", "kg"));
  const best = Math.max(...estimates);
  return sets.filter((set, i) => set.reps > 0 && estimates[i] >= best - 1e-6);
}
