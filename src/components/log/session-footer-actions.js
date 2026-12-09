/**
 * The row of actions that closes out a log session: ask the AI coach about it,
 * head back to the dashboard, copy the session as text, or delete the day.
 *
 * An account with the SJ AI Coach (see src/lib/user-entitlements.js) gets the
 * coach's button in place of the link to the chat, so there is one AI action,
 * and its review opens straight under this row (coachPanel).
 *
 * The main actions are tall and share the row. Copy and delete sit on a
 * quieter line underneath, each only as wide as its label, copy at the start
 * and delete at the far end so the two never crowd each other. Delete is red
 * text on an outline: easy to find, never the loudest thing under a session.
 * Its confirm step sits on its own line underneath so the destructive
 * question never sits a thumb-width from the AI button.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AnimatePresence,
  motion,
  useAnimate,
  useReducedMotion,
} from "motion/react";
import {
  Bot,
  Check,
  Copy,
  LayoutDashboard,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import { getLongReadableDateString } from "@/lib/date-utils";
import { stashAiAssistantPrompt } from "@/lib/ai/review-prompts";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

// Shared with the collapsed "Add a lift" control so the row under a session
// reads as one set of actions: tall, card-like, and the same height.
export const logFatActionClass =
  "h-14 w-full justify-center gap-2.5 rounded-xl bg-card px-5 shadow-sm";

export function SessionFooterActions({
  aiReviewLink,
  isToday,
  isDeleting,
  isBlocked,
  onCancel,
  onConfirm,
  onRequestConfirm,
  previewMode,
  sessionDate,
  showConfirm,
  sessionCopyText,
  embedded = false,
  onCoachReview = null,
  coachPanel = null,
}) {
  const { toast } = useToast();
  const canDelete = !previewMode;
  const reviewLabel = isToday
    ? "Review today with AI"
    : "Review this session with AI";
  const copyLabel = isToday ? "Copy today's session" : "Copy this session";
  const prefersReducedMotion = useReducedMotion();
  // A copy that landed: the icon spins into a tick and the button gives a
  // small bounce, then settles back. The toast alone sat in a corner, away
  // from the thumb that tapped.
  const [bounceScope, animateBounce] = useAnimate();
  const [justCopied, setJustCopied] = useState(false);
  const copiedTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(copiedTimerRef.current), []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sessionCopyText);
      setJustCopied(true);
      if (!prefersReducedMotion && bounceScope.current) {
        animateBounce(
          bounceScope.current,
          { scale: [1, 0.93, 1.05, 1] },
          { duration: 0.45, ease: "easeOut" },
        );
      }
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setJustCopied(false), 1800);
      toast({
        title: "Session copied",
        description: "Paste it anywhere: a message, a note, or a chat.",
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Your browser held back the clipboard",
        description: "Give it another tap, or try from a different browser.",
      });
    }
  };

  const hasMainAction = Boolean(onCoachReview || aiReviewLink);
  const mainActionClass = cn(
    logFatActionClass,
    !embedded && "sm:flex-1",
    embedded && "sm:col-start-2 sm:row-start-1",
  );
  const review = onCoachReview ? (
    <Button
      variant="outline"
      className={mainActionClass}
      onClick={onCoachReview}
    >
      <Sparkles />
      <span>{isToday ? "Review today" : "Review this session"}</span>
    </Button>
  ) : aiReviewLink ? (
    <Button
      asChild
      variant="outline"
      className={cn(
        logFatActionClass,
        !embedded && "sm:flex-1",
        embedded && "sm:col-start-2 sm:row-start-1",
      )}
    >
      <Link
        href={aiReviewLink.href}
        onClick={() => stashAiAssistantPrompt(aiReviewLink)}
      >
        <Bot />
        <span>{reviewLabel}</span>
      </Link>
    </Button>
  ) : null;

  const dashboard = (
    <Button
      asChild
      variant="outline"
      className={cn(
        logFatActionClass,
        !embedded && "sm:flex-1",
        embedded &&
          (hasMainAction
            ? "sm:col-start-3 sm:row-start-1"
            : "sm:col-start-2 sm:row-start-1"),
      )}
    >
      <Link href="/">
        <LayoutDashboard />
        <span>Back to your dashboard</span>
      </Link>
    </Button>
  );

  // Hug the labels. The main actions fill the row above; these stay quieter.
  // Copy is a plain outline at the start, delete a red one at the far end, so
  // deleting a day is available without dominating it.
  const copyButton = sessionCopyText ? (
    <div ref={bounceScope}>
      <Button
        variant="outline"
        className="h-12 gap-2 rounded-xl px-5"
        onClick={handleCopy}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={justCopied ? "copied" : "copy"}
            className="inline-flex"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.3, rotate: -90 }
            }
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.3 }
            }
            transition={{ type: "spring", stiffness: 520, damping: 20 }}
          >
            {justCopied ? (
              <Check className="text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy />
            )}
          </motion.span>
        </AnimatePresence>
        <span>{justCopied ? "Copied" : copyLabel}</span>
      </Button>
    </div>
  ) : null;

  const deleteButton =
    canDelete && !showConfirm ? (
      <Button
        variant="outline"
        className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive ml-auto h-12 gap-2 rounded-xl px-5"
        onClick={onRequestConfirm}
      >
        <Trash2 />
        <span>Delete this session</span>
      </Button>
    ) : null;

  const secondaryRow =
    copyButton || deleteButton ? (
      <div
        className={cn(
          "flex flex-wrap items-center gap-3",
          embedded && "sm:col-span-full",
        )}
      >
        {copyButton}
        {deleteButton}
      </div>
    ) : null;

  const confirm =
    canDelete && showConfirm ? (
      <div
        className={cn(
          "border-destructive/30 bg-destructive/5 flex flex-wrap items-center justify-center gap-3 rounded-xl border px-4 py-3",
          embedded && "sm:col-span-full",
        )}
      >
        <p className="text-muted-foreground text-sm">
          {isDeleting
            ? "Removing this session from your sheet."
            : isBlocked
              ? "Deleting is ready as soon as your sheet is answering."
              : `Delete all rows for ${getLongReadableDateString(sessionDate) ?? sessionDate}?`}
        </p>
        <Button
          size="sm"
          variant="destructive"
          onClick={onConfirm}
          disabled={isDeleting || isBlocked}
        >
          {isDeleting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Deleting...
            </>
          ) : (
            "Delete"
          )}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onCancel}
          aria-label="Keep this session"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    ) : null;

  if (embedded) {
    return (
      <>
        {review}
        {dashboard}
        {coachPanel && <div className="sm:col-span-full">{coachPanel}</div>}
        {secondaryRow}
        {confirm}
      </>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        {review}
        {dashboard}
      </div>
      {coachPanel}
      {secondaryRow}
      {confirm}
    </div>
  );
}
