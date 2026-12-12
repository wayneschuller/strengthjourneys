/**
 * The athlete's details on a strength standards page, kept small on a phone.
 *
 * Open, it is one tight block of three inputs (sex, age, bodyweight) in place
 * of the full sliders, so the standards slider stays in view. Closed, it is a
 * single line with an Edit link. It closes at once on Done, or by itself once
 * the athlete has entered both age and bodyweight and moved on from the inputs;
 * never while one is still in use, so a pause between fields does not count.
 */

import { journey } from "@/lib/analytics/journey";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { cn } from "@/lib/utils";

// The same bounds the nav's bio menu uses.
const AGE_RANGE = [13, 100];
const BODYWEIGHT_RANGE = { kg: [40, 180], lb: [90, 400] };
// How long after the athlete leaves the filled-in details they tidy away.
const AUTO_CLOSE_MS = 2500;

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

export function CompactAthleteBio({ onDone, onUnitChange, className }) {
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

  // Auto-close needs both numbers entered (sex may well be right already) and
  // focus gone from this block. Typing age and pausing before bodyweight, or
  // tapping from one input to the next, never closes it.
  const blockRef = useRef(null);
  const timerRef = useRef(null);
  const enteredRef = useRef({ age: false, bodyWeight: false });
  const armAutoClose = () => {
    clearTimeout(timerRef.current);
    const { age: hasAge, bodyWeight: hasWeight } = enteredRef.current;
    if (!hasAge || !hasWeight) return;
    if (blockRef.current?.contains(document.activeElement)) return;
    timerRef.current = setTimeout(() => onDone?.(), AUTO_CLOSE_MS);
  };
  const noteChange = (field) => {
    if (field) enteredRef.current[field] = true;
    armAutoClose();
  };
  useEffect(() => () => clearTimeout(timerRef.current), []);

  return (
    <div
      ref={blockRef}
      className={cn("flex flex-wrap items-end gap-x-4 gap-y-3", className)}
      // Back inside holds it open; leaving the block is what starts the wait.
      onFocusCapture={() => clearTimeout(timerRef.current)}
      onBlurCapture={(event) => {
        if (blockRef.current?.contains(event.relatedTarget)) return;
        // Focus has not moved on yet during blur; check once it has.
        setTimeout(armAutoClose, 0);
      }}
    >
      <div className="space-y-1">
        <span className="text-muted-foreground block text-xs">Sex</span>
        <SegmentedChoice
          label="Sex"
          value={sex}
          onChange={(value) => {
            journey("sex");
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
              journey("age");
              setAge(value);
              noteChange("age");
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
                journey("bodyweight");
                setBodyWeight(value);
                noteChange("bodyWeight");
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
              // A page whose own numbers depend on the unit passes its handler.
              if (value !== unit) {
                journey("units");
                (onUnitChange ?? toggleIsMetric)(value === "kg");
              }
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
