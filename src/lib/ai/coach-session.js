/**
 * Carry today's suggestions through the log and review. Only logged work
 * can establish that a target was reached. Advice never counts as a set.
 */
import { getDisplayWeight } from "@/lib/processing-utils";
import { estimateEntryE1RM } from "@/lib/estimate-e1rm";
import {
  LiftingStandardsKG,
  getStrengthRatingForE1RM,
  interpolateStandardKG,
} from "@/lib/lifting-standards-kg";
import { isMissedSet } from "@/lib/missed-sets";

/**
 * Whether the day's target is done. A top set is one set; a new athlete's
 * target can be several, such as 3x5.
 */
export function reachedCoachGoal(goal, sets) {
  const target = goal?.nextTopSet;
  if (!target || !sets) return false;
  const done = sets.filter((set) => meetsTarget(goal, set)).length;
  return done >= (target.sets ?? 1);
}

function meetsTarget(goal, set) {
  const { reps, weight } = goal.nextTopSet;
  return (
    !isMissedSet(set) &&
    set.reps >= reps &&
    getDisplayWeight(set, goal.unit === "kg").value >= weight
  );
}

function formatTarget({ sets, reps, weight }, unit) {
  return `${sets > 1 ? `${sets}x` : ""}${reps}@${weight}${unit}`;
}

// Keep the original session facts intact when the endpoint has little room.
export function withCoachContext(base, facts, limit) {
  let result = base;
  for (const fact of facts) {
    if (fact && result.length + fact.length + 2 <= limit)
      result += "\n\n" + fact;
  }
  return result;
}

export function goalFact(goal, sets) {
  if (!goal) return "";
  const progress = reachedCoachGoal(goal, sets) ? " (already reached)" : "";
  return `${goal.isAppTarget ? "Today's target" : "Earlier AI target"}: ${formatTarget(goal.nextTopSet, goal.unit)}${progress}.${goal.coachReason ? " " + goal.coachReason : ""}`;
}

/**
 * What has happened since today's target was reached: how many sets at it and
 * how many lighter ones after. What comes next is the lifter's call, from
 * their notes or from what they do, so this only counts. The lighter weights
 * are worked out here because the model is unreliable at percentages.
 */
export function targetReachedFact(goal, sets) {
  const target = goal?.nextTopSet;
  if (!target || !reachedCoachGoal(goal, sets)) return "";
  const first = sets.findIndex((set) => meetsTarget(goal, set));
  const after = sets.slice(first);
  const atTarget = after.filter((set) => meetsTarget(goal, set)).length;
  const load = (set) => getDisplayWeight(set, goal.unit === "kg").value;
  const lighter = after.filter(
    (set) => !isMissedSet(set) && load(set) < target.weight,
  ).length;
  const chose = !lighter
    ? "another set at the same weight"
    : load(sets.at(-1)) < target.weight
      ? "a lighter set"
      : "a set back at the target weight";
  const since = after.length > 1 ? ` Their latest choice since: ${chose}.` : "";
  const share = (part) => nearestPlates(target.weight * part, goal.unit);
  return `Today's target of ${formatTarget(target, goal.unit)} is reached: ${atTarget} ${atTarget === 1 ? "set" : "sets"} at it so far and ${lighter} lighter ${lighter === 1 ? "set" : "sets"} since. Nothing more is owed today.${since} A drop set at 80 to 90% of it would be ${share(0.8)} to ${share(0.9)}${goal.unit}.`;
}

// To the nearest pair of the smallest common plates.
function nearestPlates(weight, unit) {
  const step = unit === "kg" ? 2.5 : 5;
  return Math.round(weight / step) * step;
}

const RATINGS = ["Intermediate", "Advanced", "Elite"];
const YOUNG_AGE = 25;
// From here the standards ease enough for the younger number to mean something.
const COMPARE_FROM_AGE = 40;
const LB_PER_KG = 2.2046;

/**
 * How the set that reached today's target rates for the lifter's age, sex and
 * bodyweight, from the app's own standards, so praise rests on a real number.
 * Given on that one set only, which keeps it occasional, and only good news:
 * silent below Intermediate. From 40 it adds how the set would rate for a
 * 25-year-old, when that is still Intermediate or better.
 *
 * Pass the profile only when the lifter shares it with the coach.
 *
 * @param {Object|null} goal
 * @param {Object[]} sets This lift's sets today, in order.
 * @param {string} liftType
 * @param {{ age: number, sex: string, bodyWeight: number, standards: Object,
 *   e1rmFormula: string, isMetric: boolean }|null} profile
 */
export function standingFact(goal, sets, liftType, profile) {
  const last = sets?.at(-1);
  const levels = profile?.standards?.[liftType];
  const { age, sex, bodyWeight, isMetric } = profile ?? {};
  if (!levels || !last || !(age >= 18) || !(bodyWeight > 0)) return "";
  // A first day on a lift has no target to reach.
  if (!goal?.nextTopSet) return "";
  // Only the set that got there, and few enough reps to estimate from.
  if (last.reps > 10 || !meetsTarget(goal, last)) return "";
  if (sets.slice(0, -1).some((set) => meetsTarget(goal, set))) return "";
  const unit = isMetric ? "kg" : "lb";
  const e1rm = Math.round(estimateEntryE1RM(last, profile.e1rmFormula, unit));
  const rating = getStrengthRatingForE1RM(e1rm, levels);
  if (!RATINGS.includes(rating)) return "";
  const person = sex === "female" ? "woman" : "man";
  let fact = `Strength standards: an estimated max of ${e1rm}${unit} from this set rates ${rating} for a ${age}-year-old ${person} of this lifter's size.`;
  if (age >= COMPARE_FROM_AGE) {
    const young = interpolateStandardKG(
      YOUNG_AGE,
      isMetric ? bodyWeight : bodyWeight / LB_PER_KG,
      sex,
      liftType,
      LiftingStandardsKG,
    );
    const youngRating =
      young &&
      getStrengthRatingForE1RM(isMetric ? e1rm : e1rm / LB_PER_KG, young);
    if (RATINGS.includes(youngRating)) {
      fact += ` It would rate ${youngRating} for a ${YOUNG_AGE}-year-old ${person} of the same size too.`;
    }
  }
  return fact;
}

/**
 * Says when the lifter is still building up to the target: the last set is
 * the heaviest today and lighter than the target. Without it the model reads
 * a warm-up below last session's top set as a cue to go lighter. Silent after
 * a miss, a repeat or a back-off, where lighter can be the right call.
 */
export function buildUpFact(goal, sets) {
  const target = goal?.nextTopSet;
  const last = sets?.at(-1);
  if (!target || !last || isMissedSet(last) || reachedCoachGoal(goal, sets))
    return "";
  const load = (set) => getDisplayWeight(set, goal.unit === "kg").value;
  const lastLoad = load(last);
  if (!(lastLoad > 0) || lastLoad >= target.weight) return "";
  if (sets.slice(0, -1).some((set) => load(set) >= lastLoad)) return "";
  // Worked out here: the model is unreliable at percentages.
  const plates = (share) => nearestPlates(target.weight * share, goal.unit);
  return `Still building up to the target: ${last.reps}@${lastLoad}${goal.unit} is the heaviest set so far today and lighter than ${target.reps}@${target.weight}${goal.unit}. The next step up is heavier than ${lastLoad}${goal.unit}. The last set was ${Math.round((lastLoad / target.weight) * 100)}% of the target weight; 80% of it is ${plates(0.8)}${goal.unit} and 92% is ${plates(0.92)}${goal.unit}.`;
}

/**
 * The last comment, so the next one doesn't repeat it. Dropped once the
 * lifter has gone heavier than the set it suggested: left in, the model
 * tends to offer the same lighter set again.
 */
export function previousAdvice(previous, isMetric, sets = []) {
  const { text, nextSet } = previous;
  if (!text && !nextSet) return "";
  const last = sets.at(-1);
  if (
    nextSet &&
    last &&
    !isMissedSet(last) &&
    getDisplayWeight(last, isMetric).value > nextSet.weight
  )
    return "";
  const tile = nextSet
    ? ` Suggested next set: ${nextSet.reps}@${nextSet.weight}${isMetric ? "kg" : "lb"}.`
    : "";
  return `Earlier AI advice before the new sets: ${text ?? ""}${tile} Respond to what changed without repeating it. The logged sets take precedence.`;
}

export function reviewWithCoachContext(request, { plan, note, live, lifts }) {
  const targets = [];
  const comments = [];
  for (const [lift, sets] of Object.entries(lifts)) {
    const logged = sets.filter((set) => !set._pending);
    if (!logged.length) continue;
    const goal = plan.get(lift) ?? live.goals[lift];
    if (goal) targets.push(`${lift} — ${goalFact(goal, logged)}`);
    const line = live.lines[lift];
    // A faded line describes an earlier set list. Never pass it off as current.
    if (line?.text && !line.loading && logged.length === sets.length)
      comments.push(`${lift} — last AI comment: ${line.text}`);
  }
  if (!targets.length && !comments.length && !note) return request;
  const intro =
    "Earlier AI suggestions only. Review what I actually logged. Where useful, compare it with the plan and explain any change in advice. Don't assume I followed a suggestion or skipped a lift deliberately.";
  if (request.length + intro.length + 2 > 6000) return request;
  return withCoachContext(
    request,
    [
      intro,
      ...targets,
      note && `Earlier AI session plan: ${note}`,
      ...comments,
    ],
    6000,
  );
}
