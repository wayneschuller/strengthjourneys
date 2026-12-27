/**
 * Thumbs up and down on one of the SJ AI Coach's answers on /log, counted
 * against the feature and model that wrote it (see /api/log-coach/vote).
 * The vote stays highlighted in this tab; a new answer starts unvoted.
 *
 * A press moves the thumb and shows a short thank-you in its tooltip, which
 * also gives touch screens, where nothing hovers, a sign that it landed.
 */
import { useEffect, useRef, useState } from "react";
import { TooltipPortal } from "@radix-ui/react-tooltip";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { motion, useAnimationControls, useReducedMotion } from "motion/react";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { hashSeed } from "@/lib/copy-variants";

const THANKS_MS = 1600;

/**
 * @param {Object} props
 * @param {"line"|"goal"|"plan"|"next"|"review"} props.feature
 * @param {string} props.model Catalog ID of the model that answered.
 * @param {string} props.text The answer, so a new one gets a fresh vote.
 * @param {{ lift?: string, asked?: string, answer?: string }} [props.transcript]
 *   What the coach was sent and what it said, passed along with the vote. The
 *   server keeps it only for a thumbs down on an account set up for that.
 * @param {string} [props.className]
 */
export function CoachVote({
  feature,
  model,
  text,
  transcript,
  className = "",
}) {
  const storageKey = `sj_log_coach_vote_${feature}_${model}_${hashSeed(String(text ?? ""))}`;
  const [vote, setVote] = useState(() => readVote(storageKey));
  // The thumb just pressed, while its thank-you shows.
  const [thanked, setThanked] = useState(null);
  const thanksTimer = useRef(null);
  useEffect(() => () => clearTimeout(thanksTimer.current), []);
  if (!model || !text) return null;

  function handleVote(sentiment) {
    if (sentiment === vote) return;
    const previous = vote;
    setVote(sentiment);
    setThanked(sentiment);
    clearTimeout(thanksTimer.current);
    thanksTimer.current = setTimeout(() => setThanked(null), THANKS_MS);
    try {
      sessionStorage.setItem(storageKey, sentiment);
    } catch {}
    // Best effort: a lost vote is not worth interrupting a set over.
    fetch("/api/log-coach/vote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        feature,
        model,
        sentiment,
        previous,
        transcript,
      }),
    }).catch(() => {});
  }

  return (
    <TooltipProvider delayDuration={300}>
      <span className={`inline-flex items-center gap-0.5 ${className}`}>
        <VoteButton
          Icon={ThumbsUp}
          label="Good advice"
          thanks="Thanks, glad it helped"
          thanked={thanked === "up"}
          pressed={vote === "up"}
          pressedClassName="text-green-600 hover:text-green-600"
          move={{ scale: [1, 1.4, 0.9, 1.15, 1], rotate: [0, -12, 8, -4, 0] }}
          onVote={() => handleVote("up")}
        />
        <VoteButton
          Icon={ThumbsDown}
          label="Could be better"
          thanks="Thanks, noted"
          thanked={thanked === "down"}
          pressed={vote === "down"}
          pressedClassName="text-foreground"
          move={{ y: [0, 4, -1, 1, 0], rotate: [0, 10, -5, 2, 0] }}
          onVote={() => handleVote("down")}
        />
      </span>
    </TooltipProvider>
  );
}

function VoteButton({
  Icon,
  label,
  thanks,
  thanked,
  pressed,
  pressedClassName,
  move,
  onVote,
}) {
  const [hovered, setHovered] = useState(false);
  const controls = useAnimationControls();
  const reducedMotion = useReducedMotion();

  function handleClick() {
    if (!pressed && !reducedMotion) {
      controls.start({
        ...move,
        transition: { duration: 0.5, ease: "easeInOut" },
      });
    }
    onVote();
  }

  return (
    <Tooltip open={thanked || hovered} onOpenChange={setHovered}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={pressed}
          onClick={handleClick}
          className={`inline-flex size-6 items-center justify-center rounded-md transition-colors ${
            pressed
              ? pressedClassName
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <motion.span animate={controls} className="inline-flex">
            <Icon className={`size-3.5 ${pressed ? "fill-current/20" : ""}`} />
          </motion.span>
        </button>
      </TooltipTrigger>
      {/* In a portal: these sit inside paragraphs and clipped cards. */}
      <TooltipPortal>
        <TooltipContent>{thanked ? thanks : label}</TooltipContent>
      </TooltipPortal>
    </Tooltip>
  );
}

function readVote(key) {
  try {
    const value = sessionStorage.getItem(key);
    return value === "up" || value === "down" ? value : null;
  } catch {
    return null;
  }
}
