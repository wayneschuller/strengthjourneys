/**
 * Carry today's suggestions through the log and review. Only logged work
 * can establish that a target was reached. Advice never counts as a set.
 */
import { getDisplayWeight } from "@/lib/processing-utils";
import { isMissedSet } from "@/lib/missed-sets";

export function reachedCoachGoal(goal, sets) {
  const target = goal?.nextTopSet;
  return Boolean(
    target &&
    sets?.some(
      (set) =>
        !isMissedSet(set) &&
        set.reps >= target.reps &&
        getDisplayWeight(set, goal.unit === "kg").value >= target.weight,
    ),
  );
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
  const { reps, weight } = goal.nextTopSet;
  const progress = reachedCoachGoal(goal, sets) ? " (already reached)" : "";
  return `Earlier AI target: ${reps}@${weight}${goal.unit}${progress}.${goal.coachReason ? " " + goal.coachReason : ""}`;
}

// A target of this many reps or fewer is one heavy top set, not a weight to
// repeat for sets across.
const TOP_SET_MAX_REPS = 3;

/**
 * Says when a heavy top set target has been reached. The mark on the target
 * itself gets lost among the comparisons with last session, which can show
 * fewer sets today and read as work still owed.
 */
export function topSetDoneFact(goal, sets) {
  const target = goal?.nextTopSet;
  if (!target || target.reps > TOP_SET_MAX_REPS) return "";
  if (!reachedCoachGoal(goal, sets)) return "";
  return `Today's heavy top set is done: the target of ${target.reps}@${target.weight}${goal.unit} was reached, so no more sets of this lift are owed today, however many there were last session.`;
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
  return `Still building up to the target: ${last.reps}@${lastLoad}${goal.unit} is the heaviest set so far today and lighter than ${target.reps}@${target.weight}${goal.unit}. The next step up is heavier than ${lastLoad}${goal.unit}.`;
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
