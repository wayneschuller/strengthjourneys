/**
 * Thumbs up and down on one of the SJ AI Coach's answers on /log, counted
 * against the feature and model that wrote it (see /api/log-coach/vote).
 * The vote stays highlighted in this tab; a new answer starts unvoted.
 */
import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { hashSeed } from "@/lib/copy-variants";

/**
 * @param {Object} props
 * @param {"line"|"goal"|"plan"|"next"|"review"} props.feature
 * @param {string} props.model Catalog ID of the model that answered.
 * @param {string} props.text The answer, so a new one gets a fresh vote.
 * @param {string} [props.className]
 */
export function CoachVote({ feature, model, text, className = "" }) {
  const storageKey = `sj_log_coach_vote_${feature}_${model}_${hashSeed(String(text ?? ""))}`;
  const [vote, setVote] = useState(() => readVote(storageKey));
  if (!model || !text) return null;

  function handleVote(sentiment) {
    if (sentiment === vote) return;
    const previous = vote;
    setVote(sentiment);
    try {
      sessionStorage.setItem(storageKey, sentiment);
    } catch {}
    // Best effort: a lost vote is not worth interrupting a set over.
    fetch("/api/log-coach/vote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feature, model, sentiment, previous }),
    }).catch(() => {});
  }

  const button =
    "text-muted-foreground hover:text-foreground inline-flex size-6 items-center justify-center rounded-md transition-colors";
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`}>
      <button
        type="button"
        aria-label="Good advice"
        title="Good advice"
        aria-pressed={vote === "up"}
        onClick={() => handleVote("up")}
        className={`${button} ${vote === "up" ? "text-green-600 hover:text-green-600" : ""}`}
      >
        <ThumbsUp
          className={`size-3.5 ${vote === "up" ? "fill-current/20" : ""}`}
        />
      </button>
      <button
        type="button"
        aria-label="Could be better"
        title="Could be better"
        aria-pressed={vote === "down"}
        onClick={() => handleVote("down")}
        className={`${button} ${vote === "down" ? "text-foreground" : ""}`}
      >
        <ThumbsDown
          className={`size-3.5 ${vote === "down" ? "fill-current" : ""}`}
        />
      </button>
    </span>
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
