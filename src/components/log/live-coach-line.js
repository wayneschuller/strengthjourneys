/**
 * The SJ AI Coach's live line under a lift's sets on /log (see
 * use-live-lift-coach.js): one sentence in small muted text, faded while a
 * fresh one is on its way. It can be folded to a small "Coaching tip" row
 * and opened again; new lines keep coming while it is folded. It sits above the suggestion tiles and never marks one of them.
 *
 * When a compare model is set, its line for the same sets sits under the
 * coach's and each carries a small label naming its model (see
 * lib/ai/log-coach-models.js).
 *
 * Nothing here is labelled as AI, on purpose: it reads as part of the app.
 * The opt-in dialog and the chat say it plainly.
 *
 * The lift's goal for the day (CoachGoalLine) sits at the top of the block,
 * apart from this line, which is told the goal and coaches toward it.
 */
import { ChevronDown, ChevronUp } from "lucide-react";

import { reachedCoachGoal } from "@/lib/ai/coach-session";
import { cn } from "@/lib/utils";
import {
  LOG_COACH_COMPARE_MODEL_ID,
  LOG_COACH_PRIMARY_MODEL_ID,
  SHOW_LOG_COACH_MODEL_NAMES,
  getLogCoachModelShortLabel,
} from "@/lib/ai/log-coach-models";
import { formatNextUpSet } from "@/components/log/big-four-next-up-utils";
import { CoachVote } from "@/components/log/coach-vote";

/**
 * Today's goal for a lift, at the top of its block under the header: the
 * top set to work up to, asked as a question, and its reason. It stays all
 * session; the live line under the sets coaches toward it. A compare
 * model's goal, when one is set, sits under the coach's, each labeled.
 *
 * `pending` holds the row's place while a lift outside today's plan waits
 * for its first answer, so the goal doesn't push the sets down as it lands.
 * `firstTime` is a lift the log has never held before today: there is nothing
 * to base a target on, so a fixed line stands in its place.
 */
export function CoachGoalLine({
  liftType,
  goal,
  compareGoal,
  sets,
  pending = false,
  firstTime = false,
}) {
  if (!goal && !compareGoal && firstTime) {
    return (
      <p className="bg-muted/50 mx-3 mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm sm:mx-4 md:mx-5">
        <span className="flex-1">
          <span className="font-medium">First time logging this lift.</span>
          <span className="text-muted-foreground">
            {" "}
            Build up until it feels like work.
          </span>
        </span>
      </p>
    );
  }
  if (!goal && !compareGoal) {
    return pending ? (
      <p
        role="status"
        className="bg-muted/50 text-muted-foreground mx-3 mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm sm:mx-4 md:mx-5"
      >
        <span className="ai-thinking-text flex-1">
          Choosing a target for today…
        </span>
      </p>
    ) : null;
  }
  return (
    <>
      <GoalRow
        liftType={liftType}
        goal={goal}
        sets={sets}
        defaultModel={LOG_COACH_PRIMARY_MODEL_ID}
      />
      <GoalRow
        liftType={liftType}
        goal={compareGoal}
        sets={sets}
        defaultModel={LOG_COACH_COMPARE_MODEL_ID}
        compact={Boolean(goal)}
      />
    </>
  );
}

function GoalRow({ liftType, goal, sets, defaultModel, compact = false }) {
  const target = goal ? formatNextUpSet(goal.nextTopSet, goal.unit) : null;
  if (!target) return null;
  const reached = reachedCoachGoal(goal, sets);
  return (
    <p
      className={cn(
        "bg-muted/50 mx-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm sm:mx-4 md:mx-5",
        compact ? "mt-1.5" : "mt-3",
      )}
    >
      <span className="flex-1">
        <ModelLabel model={goal.model ?? defaultModel} />
        <span className="font-medium">
          {reached
            ? `Target reached · ${target}`
            : `Maybe work up to ${target} today?`}
        </span>
        {!reached && goal.coachReason && (
          <span className="text-muted-foreground"> {goal.coachReason}</span>
        )}
      </span>
      {/* The app set this one, so there is no AI answer to judge. */}
      {!goal.isAppTarget && (
        <CoachVote
          feature="goal"
          model={goal.model ?? defaultModel}
          text={`${target} ${goal.coachReason ?? ""}`}
          transcript={{
            lift: liftType,
            asked: goal.asked,
            answer: `Target ${target}. ${goal.coachReason ?? ""}`,
          }}
          className="-my-0.5 shrink-0"
        />
      )}
    </p>
  );
}

export function LiveCoachLine({ liftType, line, onToggle }) {
  if (!line) return null;
  if (line.hidden) {
    return (
      <button
        type="button"
        onClick={() => onToggle(false)}
        aria-expanded={false}
        className="text-muted-foreground hover:text-foreground mx-3 mt-3 flex items-center gap-1.5 rounded text-xs transition-colors sm:mx-4 md:mx-5"
      >
        <span className={cn(line.loading && "ai-thinking-text")}>
          Coaching tip
        </span>
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
    );
  }
  return (
    <>
      <LiveLine liftType={liftType} line={line} onToggle={onToggle} />
      {line.compare && <CompareLine line={line.compare} />}
    </>
  );
}

// The model's short name, ahead of its line, while two models are compared.
function ModelLabel({ model }) {
  if (!SHOW_LOG_COACH_MODEL_NAMES) return null;
  return (
    <span className="border-border/70 text-foreground/70 mr-1.5 inline-block rounded border px-1 py-px align-[1px] text-[10px] leading-none font-medium">
      {getLogCoachModelShortLabel(model)}
    </span>
  );
}

function CompareLine({ line }) {
  const { text, loading, model } = line;
  return (
    <div
      className="text-muted-foreground mx-3 mt-1.5 flex items-start gap-2 text-sm sm:mx-4 md:mx-5"
      aria-live="polite"
    >
      <p className={cn("flex-1", (loading || !text) && "ai-thinking-text")}>
        <ModelLabel model={model} />
        {text || "Thinking…"}
      </p>
      {!loading && (
        <CoachVote
          feature="line"
          model={model}
          text={text}
          className="-my-0.5 shrink-0"
        />
      )}
    </div>
  );
}

function LiveLine({ liftType, line, onToggle }) {
  const { text, loading, model, asked, nextSet } = line;
  // The coach had nothing to say while the compare model did.
  if (!text && !loading) return null;
  if (!text) {
    return (
      <p
        className="text-muted-foreground mx-3 mt-3 flex items-center gap-2 text-sm sm:mx-4 md:mx-5"
        aria-live="polite"
      >
        <span className="ai-thinking-text">
          <ModelLabel model={model} />
          Thinking about your next set…
        </span>
      </p>
    );
  }
  return (
    <div
      className="text-muted-foreground mx-3 mt-3 flex items-start gap-2 text-sm sm:mx-4 md:mx-5"
      aria-live="polite"
    >
      <p className={cn("flex-1", loading && "ai-thinking-text")}>
        <span className="sr-only">Coaching tip: </span>
        <ModelLabel model={model} />
        {text}
      </p>
      {!loading && (
        <CoachVote
          feature="line"
          model={model}
          text={text}
          transcript={{
            lift: liftType,
            asked,
            answer: `${text}\nNext set: ${nextSet ? `${nextSet.reps}@${nextSet.weight}` : "none"}`,
          }}
          className="-my-0.5 shrink-0"
        />
      )}
      <button
        type="button"
        onClick={() => onToggle(true)}
        aria-expanded={true}
        aria-label="Hide the coaching tip"
        className="hover:text-foreground -m-1 shrink-0 rounded p-1 opacity-60 transition-opacity hover:opacity-100"
      >
        <ChevronUp className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}
