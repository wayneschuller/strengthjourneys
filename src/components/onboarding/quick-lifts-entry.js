/**
 * Best lifts from memory, ranked before any sign-in.
 *
 * A visitor on a strength standards page types their best few lifts and sees
 * them on the standards slider straight away. The lifts load as an import
 * preview (formatId "quick-entry"), so every page then reads them as the
 * athlete's own data, and saving them uses the same path as an imported file:
 * sign in once, with Drive, when there is something worth keeping.
 *
 * The lifts stay in this browser tab (sessionStorage) until saved. Nothing is
 * sent anywhere until the athlete signs in and chooses to save.
 */

import { useState } from "react";
import { useSession } from "next-auth/react";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { getLocalYmdDaysAgo } from "@/lib/date-utils";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import { PENDING_SHEET_ACTIONS } from "@/lib/sheet/pending-sheet-action";
import { cn } from "@/lib/utils";

export const QUICK_ENTRY_FORMAT_ID = "quick-entry";
const QUICK_ENTRY_FORMAT_NAME = "Lifts entered from memory";
const QUICK_ENTRY_NOTE = "Best entered from memory";
const DRAFT_KEY = "sj_quickLiftsDraft";

const BIG_LIFTS = ["Back Squat", "Bench Press", "Deadlift", "Strict Press"];

// How long ago the best was lifted. The date only places it on the timeline;
// the note on each row says it came from memory.
const WHEN_OPTIONS = [
  { id: "month", label: "This month", daysAgo: 7 },
  { id: "year", label: "This year", daysAgo: 120 },
  { id: "older", label: "Longer ago", daysAgo: 730 },
];

function readDraft() {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
  } catch {
    return null;
  }
}

function writeDraft(draft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // The form still works without a remembered draft.
  }
}

function parseWeight(value) {
  const n = Number(String(value).replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 2000 ? n : null;
}

function parseReps(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : null;
}

/**
 * The entry form. `liftType` is the page's own lift, always shown first; the
 * other big lifts are offered as optional rows.
 */
export function QuickLiftsEntry({ liftType, onRanked }) {
  const { isMetric } = useAthleteBio();
  const { loadImportedEntries } = useUserLiftingData();
  const unitType = isMetric ? "kg" : "lb";

  const lifts = [liftType, ...BIG_LIFTS.filter((lift) => lift !== liftType)];
  const [draft] = useState(() => readDraft());
  const [values, setValues] = useState(() => {
    const initial = {};
    for (const lift of lifts) {
      initial[lift] = {
        weight: draft?.values?.[lift]?.weight ?? "",
        reps: draft?.values?.[lift]?.reps ?? "1",
      };
    }
    return initial;
  });
  const [when, setWhen] = useState(draft?.when || "month");
  const [showMore, setShowMore] = useState(
    () => !!lifts.slice(1).some((lift) => draft?.values?.[lift]?.weight),
  );
  const [error, setError] = useState(null);

  const visibleLifts = showMore ? lifts : [liftType];

  const setField = (lift, field, value) => {
    setValues((current) => ({
      ...current,
      [lift]: { ...current[lift], [field]: value },
    }));
    setError(null);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const daysAgo = WHEN_OPTIONS.find((o) => o.id === when)?.daysAgo ?? 7;
    const date = getLocalYmdDaysAgo(daysAgo);

    const entries = [];
    for (const lift of visibleLifts) {
      const { weight, reps } = values[lift];
      if (!String(weight).trim()) continue;
      const w = parseWeight(weight);
      const r = parseReps(reps);
      if (!w || !r) {
        setError(`Check your ${lift}: a weight, and 1 to 20 reps.`);
        return;
      }
      entries.push({
        date,
        liftType: lift,
        reps: r,
        weight: w,
        unitType,
        notes: QUICK_ENTRY_NOTE,
      });
    }

    if (!entries.length) {
      setError(`Enter your best ${liftType} to see where it ranks.`);
      return;
    }

    writeDraft({ values, when });
    loadImportedEntries(entries, {
      formatId: QUICK_ENTRY_FORMAT_ID,
      formatName: QUICK_ENTRY_FORMAT_NAME,
    });
    onRanked?.();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="border-primary/20 bg-primary/5 space-y-4 rounded-lg border p-4"
    >
      <div className="space-y-1">
        <h3 className="text-base font-semibold">
          See Your Actual Lifts Ranked
        </h3>
        <p className="text-muted-foreground text-sm">
          Enter your best from memory and see where you stand. No sign-in
          needed.
        </p>
      </div>

      <div className="space-y-3">
        {visibleLifts.map((lift) => (
          <div
            key={lift}
            className="grid grid-cols-[minmax(0,1fr)_6.5rem_4.5rem] items-end gap-2 sm:grid-cols-[minmax(0,12rem)_8rem_5rem]"
          >
            <span className="pb-2 text-sm font-medium">{lift}</span>
            <label className="text-muted-foreground space-y-1 text-xs">
              <span>Weight ({unitType})</span>
              <Input
                inputMode="decimal"
                autoComplete="off"
                value={values[lift].weight}
                onChange={(e) => setField(lift, "weight", e.target.value)}
                className="text-base"
                aria-label={`${lift} weight in ${unitType}`}
              />
            </label>
            <label className="text-muted-foreground space-y-1 text-xs">
              <span>Reps</span>
              <Input
                inputMode="numeric"
                autoComplete="off"
                value={values[lift].reps}
                onChange={(e) => setField(lift, "reps", e.target.value)}
                className="text-base"
                aria-label={`${lift} reps`}
              />
            </label>
          </div>
        ))}
      </div>

      {!showMore && (
        <button
          type="button"
          onClick={() => setShowMore(true)}
          className="text-primary text-sm underline underline-offset-2"
        >
          Add your other big lifts
        </button>
      )}

      <fieldset className="space-y-2">
        <legend className="text-muted-foreground text-xs">
          When did you lift it?
        </legend>
        <div className="flex flex-wrap gap-2">
          {WHEN_OPTIONS.map((option) => (
            <Button
              key={option.id}
              type="button"
              size="sm"
              variant={when === option.id ? "default" : "outline"}
              aria-pressed={when === option.id}
              onClick={() => setWhen(option.id)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </fieldset>

      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}

      <Button type="submit" className="w-full sm:w-auto">
        Rank My Lifts
      </Button>
    </form>
  );
}

/**
 * Shown once typed-in lifts are on the page: the ranking is above, and this is
 * the moment to offer keeping them. A signed-out athlete signs in once, with
 * Drive; a signed-in one without a sheet saves through the preview banner.
 */
export function QuickLiftsSavePrompt({
  className,
  cta = "quick_lifts_ranked",
}) {
  const { status: authStatus } = useSession();
  const { parsedData, clearImportedData } = useUserLiftingData();
  const count = parsedData?.length || 0;

  return (
    <div
      className={cn(
        "border-primary/20 bg-primary/5 space-y-3 rounded-lg border p-4",
        className,
      )}
    >
      <div className="space-y-1">
        <h3 className="text-base font-semibold">Keep Your Lifts</h3>
        <p className="text-muted-foreground text-sm">
          Your {count === 1 ? "lift is" : `${count} lifts are`} ranked above.
          Save {count === 1 ? "it" : "them"} to your own free training log, a
          Google Sheet you own, and start tracking every session from here.
        </p>
        <p className="text-muted-foreground text-xs">
          Google will ask to let Strength Journeys create one spreadsheet in
          your Drive. Tick that box so your lifts can be saved.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {authStatus === "unauthenticated" && (
          <GoogleSignInButton
            cta={cta}
            className="flex items-center gap-2"
            iconSize={16}
          >
            Save My Lifts
          </GoogleSignInButton>
        )}
        {authStatus === "authenticated" && (
          <Button
            onClick={() =>
              openSheetSetupDialog("bootstrap", {
                action: PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT,
              })
            }
          >
            Save My Lifts
          </Button>
        )}
        <button
          type="button"
          onClick={clearImportedData}
          className="text-muted-foreground hover:text-foreground text-sm underline underline-offset-2"
        >
          Edit my lifts
        </button>
      </div>
    </div>
  );
}
