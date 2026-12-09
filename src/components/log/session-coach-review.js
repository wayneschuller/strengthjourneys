/**
 * The /log coach's review of the day's session, for accounts with the
 * logCoach entitlement (see src/lib/user-entitlements.js). Loaded by log.js
 * only for those accounts, so nobody else downloads it or its renderer.
 *
 * One tap asks for the review, which streams in here; "Save to session note"
 * puts it at the end of the day's note under a "Coach review:" line (see
 * withCoachReview in src/lib/session-notes.js), replacing any earlier review.
 * The lifter can edit or trim it there like any note.
 */
import { useRef, useState } from "react";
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
 * @param {() => { liftingContext: string, request: string } | null} props.buildRequest
 *   Builds what the coach reads, at the moment the lifter asks.
 * @param {boolean} props.canSave False while the sheet cannot be written.
 * @param {(review: string) => void} props.onSaveToNote
 * @param {boolean} props.hasSavedReview The day's note already holds a review.
 */
export function SessionCoachReview({
  buildRequest,
  canSave,
  onSaveToNote,
  hasSavedReview,
}) {
  const [state, setState] = useState("idle"); // idle | loading | done | error
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const abortRef = useRef(null);

  const askForReview = async () => {
    const payload = buildRequest();
    if (!payload) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState("loading");
    setText("");
    setError("");
    setSaved(false);

    try {
      const response = await fetch("/api/log-coach/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          today: new Intl.DateTimeFormat("en-CA").format(new Date()),
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "The coach couldn't answer just now.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let received = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += decoder.decode(value, { stream: true });
        setText(received);
      }
      received += decoder.decode();
      if (!received.trim())
        throw new Error("The coach came back empty. Try again.");
      setText(received);
      setState("done");
    } catch (caught) {
      if (caught?.name === "AbortError") return;
      setError(caught?.message || "The coach couldn't answer just now.");
      setState("error");
    }
  };

  const close = () => {
    abortRef.current?.abort();
    setState("idle");
    setText("");
    setSaved(false);
  };

  if (state === "idle") {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground h-9 gap-2"
        onClick={askForReview}
      >
        <Sparkles className="h-4 w-4" aria-hidden />
        {hasSavedReview
          ? "Review this session again"
          : "Coach review of this session"}
      </Button>
    );
  }

  return (
    <section
      aria-label="Coach review"
      aria-busy={state === "loading"}
      className="border-border/60 bg-card rounded-xl border px-4 py-3.5 sm:px-5"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-primary flex items-center gap-2 text-sm font-medium">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
          Coach Review
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground h-7 w-7"
          aria-label="Close the coach review"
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
                  setSaved(true);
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
            onClick={askForReview}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            Try again
          </Button>
        </div>
      )}
    </section>
  );
}
