/**
 * The SJ AI Coach's review of the day's session on /log, for accounts with
 * the logCoach entitlement (see src/lib/user-entitlements.js). The button
 * that asks for it sits in the session footer; this panel opens under that
 * row and is loaded by log.js only once a review is asked for, so nobody
 * else downloads it or its markdown renderer.
 *
 * "Save to session note" puts the review at the end of the day's note after
 * the coach's heading line (see withCoachReview in src/lib/session-notes.js),
 * replacing any earlier review. The lifter can edit it there like any note.
 */
import { useState } from "react";
import {
  Check,
  Loader2,
  NotebookPen,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { MessageResponse } from "@/components/ai-elements/message";

/**
 * @param {Object} props
 * @param {ReturnType<import("@/hooks/use-coach-review").useCoachReview>} props.review
 * @param {boolean} props.canSave False while the sheet cannot be written.
 * @param {(review: string) => void} props.onSaveToNote
 * @param {boolean} props.hasSavedReview The day's note already holds a review.
 */
export function CoachReviewPanel({
  review,
  canSave,
  onSaveToNote,
  hasSavedReview,
}) {
  const { state, text, error, ask, close } = review;
  const [savedText, setSavedText] = useState(null);
  const saved = savedText !== null && savedText === text;

  return (
    <section
      aria-label="SJ AI Coach review"
      aria-busy={state === "loading"}
      className="border-border/60 bg-card rounded-xl border px-4 py-3.5 shadow-sm sm:px-5"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-primary flex items-center gap-2 text-sm font-medium">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
          SJ AI Coach
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground h-7 w-7"
          aria-label="Close the review"
          onClick={close}
        >
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>

      {state === "error" ? (
        <p className="text-muted-foreground text-sm">{error}</p>
      ) : text ? (
        <MessageResponse className="text-[0.95rem] leading-relaxed">
          {text}
        </MessageResponse>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Reading your session and recent training...
        </p>
      )}

      {(state === "done" || state === "error") && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {state === "done" &&
            canSave &&
            (saved ? (
              <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
                <Check className="h-4 w-4" aria-hidden />
                Saved to the session note
              </span>
            ) : (
              <Button
                type="button"
                size="sm"
                className="gap-2"
                onClick={() => {
                  onSaveToNote(text.trim());
                  setSavedText(text);
                }}
              >
                <NotebookPen className="h-4 w-4" aria-hidden />
                {hasSavedReview
                  ? "Replace the review in the note"
                  : "Save to session note"}
              </Button>
            ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-2"
            onClick={ask}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            Try again
          </Button>
        </div>
      )}
    </section>
  );
}
