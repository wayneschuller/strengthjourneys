// The one thing setup asks of an athlete: age, sex and bodyweight, and whether
// their training may be shared with AI.
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { AthleteBioSliderSettings } from "@/components/athlete-bio-quick-settings";
import { CoachSharingDialog } from "@/components/ai-assistant/coach-sharing-button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useCoachSharing } from "@/hooks/use-coach-lifting-summary";
import { trainingSelection } from "@/lib/ai/coach-sharing";

/**
 * @param {Object} props
 * @param {boolean} props.introduceAi Offer the AI choice, if not yet made.
 * @param {React.ReactNode} props.children
 *   The button that continues, inside the form so that it submits.
 * @param {() => void} props.onDone
 */
export function ProfileSetupForm({ introduceAi, onDone, children }) {
  const {
    age,
    setAge,
    sex,
    setSex,
    bodyWeight,
    setBodyWeight,
    bioDataIsDefault,
  } = useAthleteBio();
  const { startChoices, saveSharing } = useCoachSharing();

  return (
    <form
      className="space-y-6 text-left"
      onSubmit={(event) => {
        event.preventDefault();
        // Moving any control means the rest were seen and right as they stood.
        // Moving none is a skip, and the app goes on knowing it was never told.
        if (!bioDataIsDefault) {
          setAge(age);
          setSex(sex);
          setBodyWeight(bodyWeight);
        }
        // Still to be saved only if they left the box as it was.
        if (introduceAi && startChoices) saveSharing(startChoices);
        onDone();
      }}
    >
      <AthleteBioSliderSettings stacked />
      {introduceAi && <AiChoice />}
      {children}
    </form>
  );
}

/**
 * Ticked to begin with, and saved when they continue. Changing it saves at
 * once, so an "off" stands however they leave. Shown only to someone who has
 * not chosen before.
 */
function AiChoice() {
  const id = useId();
  const { sharing, startChoices, saveSharing } = useCoachSharing();
  // Kept after a first change, when there is no longer a choice to begin with.
  const [offered, setOffered] = useState(null);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  if (startChoices && startChoices !== offered) setOffered(startChoices);
  if (!offered) return null;

  const change = (isOn) =>
    saveSharing(
      isOn
        ? offered
        : {
            ...trainingSelection(false),
            all: false,
            bio: false,
            notes: true,
            coachSheet: null,
          },
    );

  return (
    <Collapsible className="flex items-start gap-3 rounded-lg border p-4">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={Boolean(startChoices) || sharing.any}
        onCheckedChange={(checked) => change(checked === true)}
      />
      <div className="min-w-0 flex-1 text-sm leading-relaxed">
        <Label htmlFor={id} className="cursor-pointer leading-snug">
          Share my training temporarily with AI
        </Label>
        <p className="text-muted-foreground mt-1">
          Shapes your sessions and tips around you.
        </p>
        <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground mt-1 inline-flex items-center gap-1 underline underline-offset-4">
          How it works
          <ChevronDown
            className="size-3.5 transition-transform group-data-[state=open]:rotate-180"
            aria-hidden
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="text-muted-foreground space-y-2 pt-2">
          <p>
            When the app writes a suggestion, it sends the AI the relevant parts
            of your log, notes and profile. The AI providers don’t keep them or
            train on them, and we don’t store them on our servers.
          </p>
          <p>
            Your log stays in your own Google Sheet. Change what you share
            anytime in{" "}
            <button
              type="button"
              className="text-foreground font-medium underline underline-offset-4"
              onClick={() => setIsPreferencesOpen(true)}
            >
              AI Preferences
            </button>
            .
          </p>
        </CollapsibleContent>
      </div>
      {isPreferencesOpen && (
        <CoachSharingDialog open onOpenChange={setIsPreferencesOpen} />
      )}
    </Collapsible>
  );
}
