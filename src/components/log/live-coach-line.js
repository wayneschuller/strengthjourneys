/**
 * The SJ AI Coach's live line under a lift's sets on /log (see
 * use-live-lift-coach.js): one sentence in small muted text, faded while a
 * fresh one is on its way. It can be folded to a small "AI suggestion" row
 * and opened again; new lines keep coming while it is folded. It sits above the suggestion tiles and never marks one of them.
 *
 * The lift's goal for the day (CoachGoalLine) sits at the top of the block,
 * apart from this line, which is told the goal and coaches toward it.
 */
import { ChevronDown, ChevronUp, Sparkles } from "lucide-react";

import { reachedCoachGoal } from "@/lib/ai/coach-session";
import { cn } from "@/lib/utils";
import { formatNextUpSet } from "@/components/log/big-four-next-up-utils";

/**
 * Today's AI goal for a lift, at the top of its block under the header: the
 * top set to work up to, asked as a question, and its reason. It stays all
 * session; the live line under the sets coaches toward it.
 */
export function CoachGoalLine({ goal, sets }) {
  const target = goal ? formatNextUpSet(goal.nextTopSet, goal.unit) : null;
  if (!target) return null;
  const reached = reachedCoachGoal(goal, sets);
  return (
    <p className="bg-muted/50 mx-3 mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm sm:mx-4 md:mx-5">
      <Sparkles
        className="text-primary mt-0.5 h-3.5 w-3.5 shrink-0"
        aria-hidden
      />
      <span className="flex-1">
        <span className="font-medium">
          {reached
            ? `AI target reached · ${target}`
            : `AI suggestion: maybe work up to ${target} today?`}
        </span>
        {!reached && goal.coachReason && (
          <span className="text-muted-foreground"> {goal.coachReason}</span>
        )}
      </span>
    </p>
  );
}

export function LiveCoachLine({ line, onToggle }) {
  if (!line) return null;
  if (line.hidden) {
    return (
      <button
        type="button"
        onClick={() => onToggle(false)}
        aria-expanded={false}
        className="text-muted-foreground hover:text-foreground mx-3 mt-3 flex items-center gap-1.5 rounded text-xs transition-colors sm:mx-4 md:mx-5"
      >
        <Sparkles
          className={cn(
            "h-3.5 w-3.5 shrink-0",
            line.loading && "ai-thinking-icon",
          )}
          aria-hidden
        />
        <span className={cn(line.loading && "ai-thinking-text")}>
          AI suggestion
        </span>
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
    );
  }
  return <LiveLine line={line} onToggle={onToggle} />;
}

function LiveLine({ line, onToggle }) {
  const { text, loading } = line;
  if (!text) {
    return (
      <p
        className="text-muted-foreground mx-3 mt-3 flex items-center gap-2 text-sm sm:mx-4 md:mx-5"
        aria-live="polite"
      >
        <Sparkles
          className="ai-thinking-icon h-3.5 w-3.5 shrink-0"
          aria-hidden
        />
        <span className="ai-thinking-text">Thinking about your next set…</span>
      </p>
    );
  }
  return (
    <div
      className="text-muted-foreground mx-3 mt-3 flex items-start gap-2 text-sm sm:mx-4 md:mx-5"
      aria-live="polite"
    >
      <Sparkles
        className={cn(
          "mt-0.5 h-3.5 w-3.5 shrink-0",
          loading && "ai-thinking-icon",
        )}
        aria-hidden
      />
      <p className={cn("flex-1", loading && "ai-thinking-text")}>
        <span className="sr-only">AI suggestion: </span>
        {text}
      </p>
      <button
        type="button"
        onClick={() => onToggle(true)}
        aria-expanded={true}
        aria-label="Hide the AI suggestion"
        className="hover:text-foreground -m-1 shrink-0 rounded p-1 opacity-60 transition-opacity hover:opacity-100"
      >
        <ChevronUp className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}
