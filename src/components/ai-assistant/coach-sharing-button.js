// Keep the summary preview and profile editor out of the regular dashboard bundle.
import dynamic from "next/dynamic";
import { useLogCoachAccess } from "@/hooks/use-log-coach-access";
import { useCoachLiftingSummaryInputs } from "@/hooks/use-coach-lifting-summary";
import { formatDateToYmdLocal } from "@/lib/date-utils";

const SharingDialog = dynamic(() =>
  import("@/components/ai-assistant/personalization-dialog").then(
    (m) => m.PersonalizationDialog,
  ),
);

export function CoachSharingButton({ onboarding = false }) {
  const access = useLogCoachAccess();
  const inputs = useCoachLiftingSummaryInputs({
    today: formatDateToYmdLocal(new Date()),
  });
  if (!inputs.sheetId || (!onboarding && !access)) return null;
  if (onboarding && inputs.hasSavedSharing) return null;
  return (
    <SharingDialog
      inputs={inputs}
      surface={onboarding ? "onboarding" : "coach"}
    />
  );
}
