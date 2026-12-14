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

export function previousAdvice(previous, isMetric) {
  const { text, nextSet } = previous;
  if (!text && !nextSet) return "";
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
