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
 * Every try adds its own marked-off review, so answers can be compared: each
 * names the model that wrote it, with the chat page's notes on it, and has
 * its own save, try again and dismiss. The chat models are offered once,
 * under the last review.
 *
 * "Save to session note" puts that review at the end of the day's note after
 * the coach's heading line (see withCoachReview in src/lib/session-notes.js),
 * replacing any earlier review, and closes this panel: the note card right
 * under it now shows the same words. The lifter can edit them there.
 *
 * "Ask a follow-up" takes that review and its session into the AI Coach chat
 * (see lib/ai/chat-session.js). The saved note offers the same.
 */
import {
  Loader2,
  MessageCircle,
  NotebookPen,
  RotateCcw,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { CHAT_MODELS, PROVIDER_NAMES } from "@/lib/ai/chat-model-catalog";
import { CoachVote } from "@/components/log/coach-vote";
import {
  LOG_COACH_PRIMARY_MODEL,
  findLogCoachModel,
} from "@/lib/ai/log-coach-models";

// Sonnet is left out: many times the price (see lib/ai/log-coach-models.js).
const REVIEW_MODELS = [
  LOG_COACH_PRIMARY_MODEL,
  ...CHAT_MODELS.filter(({ id }) => !id.startsWith("claude-sonnet")),
];

/**
 * @param {Object} props
 * @param {ReturnType<import("@/hooks/use-coach-review").useCoachReview>} props.review
 * @param {boolean} props.canSave False while the sheet cannot be written.
 * @param {(review: string) => void} props.onSaveToNote
 * @param {(review: string) => void} props.onFollowUp
 * @param {boolean} props.hasSavedReview The day's note already holds a review.
 */
export function CoachReviewPanel({
  review,
  canSave,
  onSaveToNote,
  onFollowUp,
  hasSavedReview,
}) {
  const { reviews, ask, dismiss, close } = review;
  const anyLoading = reviews.some((entry) => entry.state === "loading");

  return (
    <section
      aria-label="Session review"
      aria-busy={anyLoading}
      className="border-border/60 bg-card rounded-xl border px-4 py-3.5 shadow-sm sm:px-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-primary text-sm font-medium">
          {reviews.length > 1
            ? `Session reviews (${reviews.length})`
            : "Session review"}
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground h-7 w-7"
          aria-label={
            reviews.length > 1 ? "Close the reviews" : "Close the review"
          }
          onClick={close}
        >
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>

      <div className="space-y-3">
        {reviews.map((entry, index) => (
          <ReviewEntry
            key={entry.id}
            entry={entry}
            number={reviews.length > 1 ? index + 1 : null}
            canSave={canSave}
            hasSavedReview={hasSavedReview}
            onSave={() => {
              onSaveToNote(entry.text.trim());
              close();
            }}
            onFollowUp={() => onFollowUp(entry.text)}
            onTryAgain={() =>
              ask(entry.modelId ?? entry.requestedModelId ?? undefined)
            }
            onDismiss={() => dismiss(entry.id)}
          />
        ))}
      </div>

      <div className="border-border/60 mt-3 border-t pt-3">
        <p className="text-muted-foreground mb-2 text-xs">
          Add a review from another model
        </p>
        <div className="flex flex-wrap gap-2">
          {REVIEW_MODELS.map((entry) => (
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
    </section>
  );
}

/**
 * One review in its own box: the model line, the text, and its own actions.
 */
function ReviewEntry({
  entry,
  number,
  canSave,
  hasSavedReview,
  onSave,
  onFollowUp,
  onTryAgain,
  onDismiss,
}) {
  const { state, text, error } = entry;
  const model = findLogCoachModel(
    entry.modelId ?? entry.requestedModelId ?? "",
  );
  const isSettled = state === "done" || state === "error";

  return (
    <article
      aria-busy={state === "loading"}
      className="border-border/70 bg-background/40 rounded-lg border px-3.5 py-3"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          {number && (
            <span className="text-foreground font-medium">{number}. </span>
          )}
          {model ? (
            <>
              <span className="text-foreground font-medium">{model.label}</span>
              {" · "}
              {PROVIDER_NAMES[model.provider]} · {model.blurb} ·{" "}
              {model.openWeights ? "Open weights" : "Closed weights"} ·{" "}
              {model.cost}
            </>
          ) : (
            "Default model"
          )}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground -mt-1 -mr-1 h-6 w-6 shrink-0"
          aria-label="Dismiss this review"
          onClick={onDismiss}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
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

      {state === "done" && (
        <p className="text-muted-foreground mt-3 text-xs">Written by AI</p>
      )}

      {isSettled && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {state === "done" && canSave && (
            <Button type="button" size="sm" className="gap-2" onClick={onSave}>
              <NotebookPen className="h-4 w-4" aria-hidden />
              {hasSavedReview
                ? "Replace the review in the note"
                : "Save to session note"}
            </Button>
          )}
          {state === "done" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={onFollowUp}
            >
              <MessageCircle className="h-4 w-4" aria-hidden />
              Ask a follow-up
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-2"
            onClick={onTryAgain}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            Try again
          </Button>
          {state === "done" && model && (
            <CoachVote
              feature="review"
              model={model.id}
              text={text}
              transcript={{ asked: entry.asked, answer: text }}
              className="ml-auto"
            />
          )}
        </div>
      )}
    </article>
  );
}
