/**
 * The SJ AI Coach's review of the day's session on /log, for accounts with
 * the logCoach entitlement (see src/lib/user-entitlements.js). The button
 * that asks for it sits in the session footer; this panel opens under that
 * row and is loaded by log.js only once a review is asked for.
 *
 * The review is plain text (it is saved into a sheet cell), so it shows as
 * plain paragraphs: through a Markdown renderer, a set like 1@112.5kg reads
 * as an email address and turns into a link.
 *
 * "Save to session note" puts the review at the end of the day's note after
 * the coach's heading line (see withCoachReview in src/lib/session-notes.js),
 * replacing any earlier review, and closes this panel: the note card right
 * under it now shows the same words. The lifter can edit them there.
 *
 * While the coach is tried on one account, the panel names the model that
 * wrote the review, with the chat page's notes on it, and offers the other
 * chat models to try the same review with.
 */
import { Loader2, NotebookPen, RotateCcw, Sparkles, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  CHAT_MODELS,
  PROVIDER_NAMES,
  findChatModel,
} from "@/lib/ai/chat-model-catalog";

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
  const { state, text, error, modelId, ask, close } = review;
  const model = modelId ? findChatModel(modelId) : null;
  const otherModels = CHAT_MODELS.filter((entry) => entry.id !== modelId);

  return (
    <section
      aria-label="AI review"
      aria-busy={state === "loading"}
      className="border-border/60 bg-card rounded-xl border px-4 py-3.5 shadow-sm sm:px-5"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-primary flex items-center gap-2 text-sm font-medium">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
          AI review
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
        <div className="space-y-3 text-[0.95rem] leading-relaxed">
          {text
            .split(/\n\s*\n/)
            .map((paragraph) => paragraph.trim())
            .filter(Boolean)
            .map((paragraph, index) => (
              <p key={index} className="whitespace-pre-line">
                {paragraph}
              </p>
            ))}
        </div>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Reading your session and recent training...
        </p>
      )}

      {model && (
        <p className="text-muted-foreground mt-3 text-xs">
          <span className="text-foreground font-medium">{model.label}</span>
          {" · "}
          {PROVIDER_NAMES[model.provider]} · {model.blurb} ·{" "}
          {model.openWeights ? "Open weights" : "Closed weights"} · {model.cost}
        </p>
      )}

      {(state === "done" || state === "error") && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {state === "done" && canSave && (
            <Button
              type="button"
              size="sm"
              className="gap-2"
              onClick={() => {
                onSaveToNote(text.trim());
                close();
              }}
            >
              <NotebookPen className="h-4 w-4" aria-hidden />
              {hasSavedReview
                ? "Replace the review in the note"
                : "Save to session note"}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-2"
            onClick={() => ask(modelId ?? undefined)}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            Try again
          </Button>
        </div>
      )}

      {(state === "done" || state === "error") && otherModels.length > 0 && (
        <div className="border-border/60 mt-3 border-t pt-3">
          <p className="text-muted-foreground mb-2 text-xs">
            Try this review with another model
          </p>
          <div className="flex flex-wrap gap-2">
            {otherModels.map((entry) => (
              <Button
                key={entry.id}
                type="button"
                variant="outline"
                size="sm"
                className="h-auto max-w-full flex-col items-start gap-0 px-2.5 py-1.5 text-left whitespace-normal"
                title={`${PROVIDER_NAMES[entry.provider]} · ${entry.blurb} · ${
                  entry.openWeights ? "Open weights" : "Closed weights"
                }`}
                onClick={() => ask(entry.id)}
              >
                <span className="text-xs font-medium">{entry.label}</span>
                <span className="text-muted-foreground text-[11px] font-normal">
                  {entry.blurb} · {entry.cost}
                </span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
