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
 * and delete at the far end so the two never crowd each other. Delete turns red
 * on hover or keyboard focus.
 * Its confirm step sits on its own line underneath so the destructive
 * question never sits a thumb-width from the AI button.
 */

import { LogCoachAvatar } from "@/components/log/log-coach-avatar";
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
  notes = null,
}) {
  const { toast } = useToast();
  const canDelete = !previewMode;
  const reviewLabel = isToday
    ? "Review today with AI"
    : "Review this session with AI";
  const copyLabel = isToday ? "Copy today" : "Copy session";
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
  // Phones stack everything in reading order: the review, its answer, the
  // day's note, then the way back to the dashboard. From sm up the review and
  // the dashboard share the first row (beside "Add a lift" when embedded),
  // and the answer and the note span the rows under it.
  const mainActionClass = cn(
    logFatActionClass,
    embedded
      ? "sm:col-start-2 sm:row-start-1"
      : "sm:col-start-1 sm:row-start-1",
  );
  const review = onCoachReview ? (
    <Button
      variant="outline"
      className={mainActionClass}
      onClick={onCoachReview}
    >
      <LogCoachAvatar />
      <span>
        {isToday ? "AI review of today" : "AI review of this session"}
      </span>
    </Button>
  ) : aiReviewLink ? (
    <Button asChild variant="outline" className={mainActionClass}>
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
        "sm:row-start-1",
        embedded
          ? hasMainAction
            ? "sm:col-start-3"
            : "sm:col-start-2"
          : hasMainAction
            ? "sm:col-start-2"
            : "sm:col-span-full",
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
        className="h-12 w-full gap-2 rounded-xl px-4 sm:w-auto sm:px-5"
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
        variant="ghost"
        className="text-muted-foreground focus-visible:text-destructive hover:bg-destructive/10 hover:text-destructive col-start-2 h-12 w-full gap-2 rounded-xl px-4 sm:ml-auto sm:w-auto sm:px-5"
        onClick={onRequestConfirm}
      >
        <Trash2 />
        <span>Delete session</span>
      </Button>
    ) : null;

  const secondaryRow =
    copyButton || deleteButton ? (
      // Two equal halves on a phone, copy left and delete right; from sm up
      // each hugs its label at either end of the row.
      <div className="grid grid-cols-2 items-center gap-3 sm:flex">
        {copyButton}
        {deleteButton}
      </div>
    ) : null;

  const confirm =
    canDelete && showConfirm ? (
      <div
        className={cn(
          "border-destructive/30 bg-destructive/5 flex flex-wrap items-center justify-center gap-3 rounded-xl border px-4 py-3",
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

  // From sm up, each full-width piece takes the next row that has
  // something in it, so a missing piece leaves no empty gap.
  const fullRows = [coachPanel, notes, secondaryRow, confirm];
  const rowOf = (index) => 2 + fullRows.slice(0, index).filter(Boolean).length;
  const fullRow = (node, index) =>
    node ? (
      <div
        className="sm:col-span-full sm:[grid-row-start:var(--sj-row)]"
        style={{ "--sj-row": rowOf(index) }}
      >
        {node}
      </div>
    ) : null;

  const items = (
    <>
      {review}
      {fullRow(coachPanel, 0)}
      {fullRow(notes, 1)}
      {dashboard}
      {fullRow(secondaryRow, 2)}
      {fullRow(confirm, 3)}
    </>
  );

  if (embedded) return items;

  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{items}</div>;
}
