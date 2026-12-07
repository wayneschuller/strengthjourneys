/**
 * The athlete's details on a strength standards page, kept small on a phone.
 *
 * Open, it is one tight block of three inputs (sex, age, bodyweight) in place
 * of the full sliders, so the standards slider stays in view. Closed, it is a
 * single line with an Edit link. The page closes it a few seconds after the
 * athlete stops changing values, or at once on Done; see onDone.
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { cn } from "@/lib/utils";

// The same bounds the nav's bio menu uses.
const AGE_RANGE = [13, 100];
const BODYWEIGHT_RANGE = { kg: [40, 180], lb: [90, 400] };
// How long after the last change the details tidy themselves away.
const AUTO_CLOSE_MS = 3500;

function inRange(value, [min, max]) {
  return Number.isFinite(value) && value >= min && value <= max;
}

function SegmentedChoice({ options, value, onChange, label }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="bg-muted inline-flex rounded-md p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-9 rounded px-3 text-sm font-medium transition-colors",
            value === option.value
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** One line: "Your details: Male, 35, 200 lb · Edit". */
export function AthleteBioSummary({ onEdit, className }) {
  const { age, sex, bodyWeight, isMetric } = useAthleteBio();
  return (
    <p className={cn("text-muted-foreground text-sm", className)}>
      Your details: {sex === "female" ? "Female" : "Male"}, {age}, {bodyWeight}{" "}
      {isMetric ? "kg" : "lb"}
      <span aria-hidden> · </span>
      <button
        type="button"
        onClick={onEdit}
        className="text-primary underline underline-offset-2"
      >
        Edit
      </button>
    </p>
  );
}

export function CompactAthleteBio({ onDone, className }) {
  const {
    age,
    setAge,
    sex,
    setSex,
    bodyWeight,
    setBodyWeight,
    isMetric,
    toggleIsMetric,
  } = useAthleteBio();
  const unit = isMetric ? "kg" : "lb";

  // Text as typed, held only while an input is being edited, so a half-typed
  // "1" on the way to "180" is not rejected and a unit switch still shows.
  const [ageDraft, setAgeDraft] = useState(null);
  const [weightDraft, setWeightDraft] = useState(null);

  // Close a few seconds after the athlete's last change, never before one.
  const timerRef = useRef(null);
  const noteChange = () => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => onDone?.(), AUTO_CLOSE_MS);
  };
  useEffect(() => () => clearTimeout(timerRef.current), []);

  return (
    <div
      className={cn("flex flex-wrap items-end gap-x-4 gap-y-3", className)}
      // Typing or tapping inside holds the timer off until they pause again.
      onFocusCapture={() => clearTimeout(timerRef.current)}
    >
      <div className="space-y-1">
        <span className="text-muted-foreground block text-xs">Sex</span>
        <SegmentedChoice
          label="Sex"
          value={sex}
          onChange={(value) => {
            setSex(value);
            noteChange();
          }}
          options={[
            { value: "male", label: "Male" },
            { value: "female", label: "Female" },
          ]}
        />
      </div>

      <label className="space-y-1">
        <span className="text-muted-foreground block text-xs">Age</span>
        <Input
          inputMode="numeric"
          autoComplete="off"
          value={ageDraft ?? String(age)}
          onChange={(event) => {
            setAgeDraft(event.target.value);
            const value = parseInt(event.target.value, 10);
            if (inRange(value, AGE_RANGE)) {
              setAge(value);
              noteChange();
            }
          }}
          onBlur={() => setAgeDraft(null)}
          className="h-9 w-16 text-base"
          aria-label="Age"
        />
      </label>

      <div className="space-y-1">
        <span className="text-muted-foreground block text-xs">Bodyweight</span>
        <div className="flex items-center gap-2">
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={weightDraft ?? String(bodyWeight)}
            onChange={(event) => {
              setWeightDraft(event.target.value);
              const value = Math.round(Number(event.target.value));
              if (inRange(value, BODYWEIGHT_RANGE[unit])) {
                setBodyWeight(value);
                noteChange();
              }
            }}
            onBlur={() => setWeightDraft(null)}
            className="h-9 w-20 text-base"
            aria-label={`Bodyweight in ${unit}`}
          />
          <SegmentedChoice
            label="Unit"
            value={unit}
            onChange={(value) => {
              if (value !== unit) toggleIsMetric(value === "kg");
              noteChange();
            }}
            options={[
              { value: "lb", label: "lb" },
              { value: "kg", label: "kg" },
            ]}
          />
        </div>
      </div>

      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-9"
        onClick={() => {
          clearTimeout(timerRef.current);
          onDone?.();
        }}
      >
        Done
      </Button>
    </div>
  );
}
