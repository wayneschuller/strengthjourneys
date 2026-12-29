// The one thing setup asks of an athlete: age, sex and bodyweight, and whether
// their training may be shared with AI. Fields they have never answered start
// empty, so the app's stand-in values are never taken for theirs, and any of
// them can be left for later.
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { CoachSharingDialog } from "@/components/ai-assistant/coach-sharing-button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useCoachSharing } from "@/hooks/use-coach-lifting-summary";
import { trainingSelection } from "@/lib/ai/coach-sharing";
import { LB_PER_KG } from "@/lib/weight-units";

const AGE_RANGE = [13, 100];
const BODYWEIGHT_RANGE = { kg: [40, 180], lb: [90, 400] };

const isWithin = (value, [min, max]) => value >= min && value <= max;

/**
 * @param {Object} props
 * @param {boolean} props.introduceAi Offer the AI choice, if not yet made.
 * @param {React.ReactNode} props.children
 *   The button that continues, inside the form so that Enter works.
 * @param {() => void} props.onDone
 */
export function ProfileSetupForm({ introduceAi, onDone, children }) {
  const {
    age,
    setAge,
    ageIsDefault,
    sex,
    setSex,
    sexIsDefault,
    bodyWeight,
    setBodyWeight,
    bodyWeightIsDefault,
    isMetric,
    toggleIsMetric,
  } = useAthleteBio();
  const { startChoices, saveSharing } = useCoachSharing();
  const id = useId();
  // What is being typed. Null shows the saved answer.
  const [ageDraft, setAgeDraft] = useState(null);
  const [weightDraft, setWeightDraft] = useState(null);

  const unit = isMetric ? "kg" : "lb";
  const weightRange = BODYWEIGHT_RANGE[unit];
  const ageText = ageDraft ?? (ageIsDefault ? "" : String(age));
  const weightText =
    weightDraft ?? (bodyWeightIsDefault ? "" : String(bodyWeight));

  const changeAge = (text) => {
    setAgeDraft(text);
    const value = Number(text);
    if (Number.isInteger(value) && isWithin(value, AGE_RANGE)) setAge(value);
  };
  const changeWeight = (text) => {
    setWeightDraft(text);
    const value = Math.round(Number(text));
    if (isWithin(value, weightRange)) setBodyWeight(value);
  };
  const changeUnit = (nextIsMetric) => {
    if (nextIsMetric === isMetric) return;
    const value = Number(weightText);
    setWeightDraft(
      value
        ? String(
            Math.round(nextIsMetric ? value / LB_PER_KG : value * LB_PER_KG),
          )
        : null,
    );
    toggleIsMetric(nextIsMetric);
  };

  return (
    <form
      className="space-y-6 text-left"
      onSubmit={(event) => {
        event.preventDefault();
        // Still to be saved only if they left the box as it was.
        if (introduceAi && startChoices) saveSharing(startChoices);
        onDone();
      }}
    >
      <div className="grid grid-cols-2 gap-x-4 gap-y-5">
        <div className="space-y-2">
          <Label className="block" htmlFor={`${id}-age`}>
            Age
          </Label>
          <Input
            id={`${id}-age`}
            type="number"
            inputMode="numeric"
            min={AGE_RANGE[0]}
            max={AGE_RANGE[1]}
            value={ageText}
            onChange={(event) => changeAge(event.target.value)}
            className="h-11"
          />
        </div>
        <Segments
          legend="Sex"
          name={`${id}-sex`}
          value={sexIsDefault ? null : sex}
          onChange={setSex}
          options={[
            ["male", "Male"],
            ["female", "Female"],
          ]}
        />
        <div className="space-y-2">
          <Label className="block" htmlFor={`${id}-weight`}>
            Bodyweight
          </Label>
          <Input
            id={`${id}-weight`}
            type="number"
            inputMode="decimal"
            step="any"
            min={weightRange[0]}
            max={weightRange[1]}
            value={weightText}
            onChange={(event) => changeWeight(event.target.value)}
            className="h-11"
          />
        </div>
        <Segments
          legend="Units"
          name={`${id}-unit`}
          value={unit}
          onChange={(next) => changeUnit(next === "kg")}
          options={[
            ["lb", "lb"],
            ["kg", "kg"],
          ]}
        />
      </div>
      {introduceAi && <AiChoice id={`${id}-ai`} />}
      {children}
    </form>
  );
}

function Segments({ legend, name, value, onChange, options }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm leading-none font-medium">
        {legend}
      </legend>
      <div className="bg-muted flex h-11 gap-1 rounded-md p-1">
        {options.map(([option, label]) => (
          <label key={option} className="flex-1 cursor-pointer">
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="peer sr-only"
            />
            <span className="text-muted-foreground peer-checked:bg-background peer-checked:text-foreground peer-focus-visible:ring-ring flex h-full items-center justify-center rounded text-sm font-medium transition-colors peer-checked:shadow-sm peer-focus-visible:ring-2">
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Ticked to begin with, and saved when they continue. Changing it saves at
 * once, so an "off" stands however they leave. Shown only to someone who has
 * not chosen before.
 */
function AiChoice({ id }) {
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
