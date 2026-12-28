// Keep the summary preview and profile editor out of the regular dashboard bundle.
import { useState } from "react";
import dynamic from "next/dynamic";
import { useIsClient } from "usehooks-ts";
import { useLogCoachAccess } from "@/hooks/use-log-coach-access";
import {
  useCoachLiftingSummaryInputs,
  useCoachSharing,
} from "@/hooks/use-coach-lifting-summary";
import { Button } from "@/components/ui/button";
import { defaultCoachChoices, trainingSelection } from "@/lib/ai/coach-sharing";
import { formatDateToYmdLocal } from "@/lib/date-utils";

const SharingDialog = dynamic(() =>
  import("@/components/ai-assistant/personalization-dialog").then(
    (m) => m.PersonalizationDialog,
  ),
);

const LazyCoachDataDialog = dynamic(() =>
  import("@/components/ai-assistant/personalization-dialog").then(
    (m) => m.CoachDataDialog,
  ),
);

function CoachDataDialog(props) {
  const inputs = useCoachLiftingSummaryInputs({
    today: formatDateToYmdLocal(new Date()),
  });
  return <LazyCoachDataDialog inputs={inputs} {...props} />;
}

function CoachSharingButton() {
  const inputs = useCoachLiftingSummaryInputs({
    today: formatDateToYmdLocal(new Date()),
  });
  return <SharingDialog inputs={inputs} surface="coach" />;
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
 * Asks a coach account about coaching: a plain yes or no on a sheet it has just
 * set up, or a yes again when its earlier one was for another sheet. Someone
 * who turned coaching off is left alone; the profile menu turns it back on.
 */
export function CoachSetupPrompt() {
  const [isDataOpen, setIsDataOpen] = useState(false);
  const access = useLogCoachAccess();
  // The saved choice is read after mount. Wait for it, so an athlete who is
  // already set up never sees the question flash past.
  const isClient = useIsClient();
  const { sheetId, sharing, saveSharing, isCoachQuestionOpen } =
    useCoachSharing();
  if (!isClient || !access || !sheetId) return null;
  const needsNewYes = sharing.full && !sharing.automatic;
  if (!isCoachQuestionOpen && !needsNewYes) return null;

  const answer = (wantsCoach) => {
    saveSharing(
      wantsCoach
        ? { ...defaultCoachChoices(sheetId), all: true }
        : {
            ...trainingSelection(false),
            all: false,
            bio: sharing.bio,
            notes: sharing.notesWanted,
            coachSheet: null,
          },
    );
  };

  return (
    <div
      className="border-primary/25 bg-primary/5 w-full space-y-3 rounded-xl border p-4 text-left"
      data-copy-exclude
    >
      <div className="space-y-1">
        <p className="text-foreground text-sm font-semibold">
          {isCoachQuestionOpen
            ? "Would You Like AI Coaching?"
            : "Add a Coach to Your Training"}
        </p>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Get sessions planned from your own log, live tips as you lift and a
          review when you finish.
        </p>
        {isCoachQuestionOpen && (
          <p className="text-muted-foreground text-sm leading-relaxed">
            This sends your training data (lifts, notes and profile) to our
            server, which passes it to an AI model.{" "}
            <button
              type="button"
              className="text-foreground hover:text-primary font-medium underline underline-offset-4"
              onClick={() => setIsDataOpen(true)}
            >
              See exactly what is sent
            </button>
            . Change your mind anytime under AI Preferences in your profile
            menu.
          </p>
        )}
      </div>
      {isCoachQuestionOpen ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => answer(true)}>
            Yes, Coach Me
          </Button>
          <Button size="sm" variant="outline" onClick={() => answer(false)}>
            Not Now
          </Button>
        </div>
      ) : (
        <CoachSharingButton />
      )}
      {isDataOpen && <CoachDataDialog open onOpenChange={setIsDataOpen} />}
    </div>
  );
}
