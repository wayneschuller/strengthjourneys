// Keep the summary preview and profile editor out of the regular dashboard bundle.
import { useState } from "react";
import dynamic from "next/dynamic";
import { useCoachLiftingSummaryInputs } from "@/hooks/use-coach-lifting-summary";
import { useCoachingNotice } from "@/hooks/use-coaching-notice";
import { formatDateToYmdLocal } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

const SharingDialog = dynamic(() =>
  import("@/components/ai-assistant/personalization-dialog").then(
    (m) => m.PersonalizationDialog,
  ),
);

/** The AI preferences, opened by the caller. */
export function CoachSharingDialog({ open, onOpenChange }) {
  const inputs = useCoachLiftingSummaryInputs({
    today: formatDateToYmdLocal(new Date()),
  });
  return (
    <SharingDialog inputs={inputs} open={open} onOpenChange={onOpenChange} />
  );
}

/**
 * Tells a new athlete once that the app uses AI, with the way to change it
 * (see use-coaching-notice.js for when it comes on). Renders nothing once
 * there is a choice. Athletes with a log get coaching-notices.js instead.
 */
export function AiIntroNotice({ className }) {
  const [isOpen, setIsOpen] = useState(false);
  const { ref, isDue } = useCoachingNotice();

  if (!isDue) return null;

  return (
    <p
      ref={ref}
      className={cn(
        "text-muted-foreground text-center text-sm leading-relaxed",
        className,
      )}
      data-copy-exclude
    >
      Strength Journeys uses AI to shape your sessions around your own log and
      profile. Your data stays yours.{" "}
      <button
        type="button"
        className="text-foreground hover:text-primary font-medium underline underline-offset-4"
        onClick={() => setIsOpen(true)}
      >
        AI Preferences
      </button>
      {isOpen && <CoachSharingDialog open onOpenChange={setIsOpen} />}
    </p>
  );
}
