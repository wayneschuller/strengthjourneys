// Keep the summary preview and profile editor out of the regular dashboard bundle.
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  useEventCallback,
  useIntersectionObserver,
  useIsClient,
} from "usehooks-ts";
import {
  useCoachLiftingSummaryInputs,
  useCoachSharing,
} from "@/hooks/use-coach-lifting-summary";
import { formatDateToYmdLocal } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

const SharingDialog = dynamic(() =>
  import("@/components/ai-assistant/personalization-dialog").then(
    (m) => m.PersonalizationDialog,
  ),
);

// Long enough on screen to have been read, not just scrolled past.
const SEEN_AFTER_MS = 1000;

/** The AI preferences, opened by the caller. */
export function CoachSharingDialog({ open, onOpenChange }) {
  const inputs = useCoachLiftingSummaryInputs({
    today: formatDateToYmdLocal(new Date()),
  });
  return (
    <SharingDialog
      inputs={inputs}
      surface="coach"
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

/**
 * Tells an athlete once that the app uses AI, with the way to change it. AI is
 * on by default: when they have seen this and move on without changing
 * anything, the default is saved, for every device. Until then it stays off
 * and nothing is sent. Renders nothing once there is a choice.
 */
export function AiIntroNotice({ className }) {
  const [isOpen, setIsOpen] = useState(false);
  // The saved choice is read after mount. Wait for it, so an athlete who is
  // already set up never sees the line flash past.
  const isClient = useIsClient();
  const { sheetId, saveSharing, startChoices } = useCoachSharing();
  const { ref, isIntersecting } = useIntersectionObserver({ threshold: 1 });

  const seenSheet = useRef(null);
  useEffect(() => {
    if (!isIntersecting) return;
    const timer = setTimeout(() => {
      seenSheet.current = sheetId;
    }, SEEN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [isIntersecting, sheetId]);

  const startIfSeen = useEventCallback(() => {
    // Null once they have saved choices of their own, so those always stand.
    if (startChoices && seenSheet.current === sheetId) {
      saveSharing(startChoices);
    }
  });
  useEffect(() => startIfSeen, [startIfSeen]);

  if (!isClient || !startChoices) return null;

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
