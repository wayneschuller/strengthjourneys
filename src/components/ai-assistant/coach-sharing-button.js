// Keep the summary preview and profile editor out of the regular dashboard bundle.
import dynamic from "next/dynamic";
import { useIsClient } from "usehooks-ts";
import { useLogCoachAccess } from "@/hooks/use-log-coach-access";
import {
  useCoachLiftingSummaryInputs,
  useCoachSharing,
} from "@/hooks/use-coach-lifting-summary";
import { formatDateToYmdLocal } from "@/lib/date-utils";

const SharingDialog = dynamic(() =>
  import("@/components/ai-assistant/personalization-dialog").then(
    (m) => m.PersonalizationDialog,
  ),
);

export function CoachSharingButton({ onboarding = false }) {
  const access = useLogCoachAccess();
  // The saved choice is read after mount. Wait for it, so an athlete who is
  // already set up never sees the set-up button flash past.
  const isClient = useIsClient();
  const inputs = useCoachLiftingSummaryInputs({
    today: formatDateToYmdLocal(new Date()),
  });
  if (!isClient || !inputs.sheetId || (!onboarding && !access)) return null;
  if (onboarding && inputs.hasSavedSharing) return null;
  return (
    <SharingDialog
      inputs={inputs}
      surface={onboarding ? "onboarding" : "coach"}
    />
  );
}

/** The same choices opened from the profile menu, with no button of its own. */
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
 * Asks a coach account to say yes again for a new sheet: coaching starts on,
 * but a choice already made covers only the sheet it was made for. Someone who
 * turned coaching off is left alone; the profile menu turns it back on.
 */
export function CoachSetupPrompt() {
  const access = useLogCoachAccess();
  const isClient = useIsClient();
  const { sheetId, sharing } = useCoachSharing();
  if (!isClient || !access || !sheetId) return null;
  if (!sharing.full || sharing.automatic) return null;
  return (
    <div
      className="border-primary/25 bg-primary/5 w-full space-y-3 rounded-xl border p-4"
      data-copy-exclude
    >
      <div className="space-y-1">
        <p className="text-foreground text-sm font-semibold">
          Add a Coach to Your Training
        </p>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Get sessions planned from your own log, live tips as you lift and a
          review when you finish.
        </p>
      </div>
      <CoachSharingButton />
    </div>
  );
}
