/**
 * Best lifts from memory, ranked before any sign-in.
 *
 * A visitor on a strength standards page types their best few lifts and sees
 * them on the standards slider straight away. The lifts load as an import
 * preview (formatId "quick-entry"), so every page then reads them as the
 * athlete's own data, and saving them uses the same path as an imported file:
 * sign in once, with Drive, when there is something worth keeping.
 *
 * What they typed is also kept on this device (localStorage), so a visitor who
 * comes back days later finds their lifts already filled in and one tap from a
 * ranking. Nothing is sent anywhere until the athlete signs in and chooses to
 * save.
 */

import { journey } from "@/lib/analytics/journey";
import { useState } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { useLocalStorage } from "usehooks-ts";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import {
  AllowDriveButton,
  useFirstName,
} from "@/components/ui-shell/sheet-setup-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { REMEMBERED_BEST_NOTE } from "@/lib/remembered-bests";
import { getLocalYmdDaysAgo } from "@/lib/date-utils";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import { PENDING_SHEET_ACTIONS } from "@/lib/sheet/pending-sheet-action";
import { cn } from "@/lib/utils";

export const QUICK_ENTRY_FORMAT_ID = "quick-entry";
const QUICK_ENTRY_FORMAT_NAME = "Lifts entered from memory";
const WELCOME_BACK_AFTER_MS = 60 * 60 * 1000;

const BIG_LIFTS = ["Back Squat", "Bench Press", "Deadlift", "Strict Press"];

// How long ago the best was lifted. The date only places it on the timeline;
// the note on each row says it came from memory.
const WHEN_OPTIONS = [
  { id: "month", label: "This month", daysAgo: 7 },
  { id: "year", label: "This year", daysAgo: 120 },
  { id: "older", label: "Longer ago", daysAgo: 730 },
];

/** Form values for each lift: the remembered draft, or blank with 1 rep. */
function valuesFromDraft(lifts, draft) {
  const values = {};
  for (const lift of lifts) {
    values[lift] = {
      weight: draft?.values?.[lift]?.weight ?? "",
      reps: draft?.values?.[lift]?.reps ?? "1",
    };
  }
  return values;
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
  // The last lifts typed on this device. Read after mount (the server renders
  // the empty form), and shown until the visitor changes something.
  const [storedDraft, setDraft] = useLocalStorage(
    LOCAL_STORAGE_KEYS.QUICK_LIFTS_DRAFT,
    null,
    { initializeWithValue: false },
  );
  // Weights are stored as typed, so a draft in the other unit is not offered.
  const draft =
    storedDraft && (storedDraft.unitType ?? unitType) === unitType
      ? storedDraft
      : null;
  const [editedValues, setEditedValues] = useState(null);
  const [editedWhen, setEditedWhen] = useState(null);
  const [showMoreChoice, setShowMoreChoice] = useState(null);
  const [error, setError] = useState(null);
  const [openedAt] = useState(() => Date.now());

  const values = editedValues ?? valuesFromDraft(lifts, draft);
  const when = editedWhen ?? draft?.when ?? "month";
  const showMore =
    showMoreChoice ??
    lifts.slice(1).some((lift) => draft?.values?.[lift]?.weight);
  // "Welcome back" only on a later visit, not after "Edit my lifts" today.
  const welcomeBack =
    !editedValues &&
    openedAt - (draft?.savedAt ?? 0) > WELCOME_BACK_AFTER_MS &&
    lifts.some((lift) => draft?.values?.[lift]?.weight);

  const visibleLifts = showMore ? lifts : [liftType];

  const setField = (lift, field, value) => {
    journey("quick_input");
    if (field === "weight" && value)
      journey(
        {
          "Bench Press": "bench",
          "Back Squat": "squat",
          Deadlift: "deadlift",
          "Strict Press": "press",
        }[lift],
      );
    setEditedValues({
      ...values,
      [lift]: { ...values[lift], [field]: value },
    });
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
        journey("rank_invalid");
        setError(`Check your ${lift}: a weight, and 1 to 20 reps.`);
        return;
      }
      entries.push({
        date,
        liftType: lift,
        reps: r,
        weight: w,
        unitType,
        notes: REMEMBERED_BEST_NOTE,
      });
    }

    if (!entries.length) {
      journey("rank_invalid");
      setError(`Enter your best ${liftType} to see where it ranks.`);
      return;
    }

    setDraft({ values, when, unitType, savedAt: Date.now() });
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
          {welcomeBack
            ? "Welcome back. Your lifts from last time are filled in. Update them or rank them again."
            : "Enter your best from memory and see where you stand. No sign-in needed."}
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
          onClick={() => setShowMoreChoice(true)}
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
              onClick={() => setEditedWhen(option.id)}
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

      <Button
        data-journey="rank"
        data-placement="quick_entry"
        type="submit"
        className="w-full sm:w-auto"
      >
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
  showOriginalEntries = false,
}) {
  const router = useRouter();
  const { data: session, status: authStatus } = useSession();
  const { parsedData, clearImportedData } = useUserLiftingData();
  const count = parsedData?.length || 0;
  const driveMissing =
    authStatus === "authenticated" && session?.hasDriveAccess === false;

  return (
    <div
      className={cn(
        "border-primary/20 bg-primary/5 space-y-3 rounded-lg border p-4",
        className,
      )}
    >
      <div className="space-y-1">
        <h3 className="text-base font-semibold">
          {showOriginalEntries
            ? "Save your original lifts"
            : "Save your lifts to Google Sheets"}
        </h3>
        {showOriginalEntries ? (
          <>
            <p className="text-muted-foreground text-sm">
              Slider changes only affect the calculator. Your log will use these
              entries.
            </p>
            <ul className="space-y-1 py-2 text-sm">
              {parsedData?.map(({ liftType, reps, weight, unitType }) => (
                <li
                  key={liftType}
                  className="flex flex-wrap justify-between gap-x-2"
                >
                  <span>{liftType}</span>
                  <strong className="tabular-nums">
                    {reps} × {weight} {unitType}
                  </strong>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-muted-foreground text-sm">
            Start a free training log in your Google Drive with{" "}
            {count === 1 ? "this lift" : `these ${count} lifts`}.
          </p>
        )}
        {authStatus === "unauthenticated" && (
          <p className="text-muted-foreground text-sm">
            On Google&rsquo;s screen, tick the Google Drive box so we can create
            your spreadsheet.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {authStatus === "unauthenticated" && (
          <GoogleSignInButton
            cta={cta}
            callbackUrl={router.asPath}
            className="min-h-11 w-full sm:w-auto"
            iconSize={16}
          >
            Continue with Google
          </GoogleSignInButton>
        )}
        {driveMissing && (
          <AllowDriveButton
            action={PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT}
            size="default"
            className="min-h-11 w-full sm:w-auto"
          />
        )}
        {authStatus === "authenticated" && !driveMissing && (
          <Button
            onClick={() =>
              openSheetSetupDialog("bootstrap", {
                action: PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT,
              })
            }
          >
            Set up my training log
          </Button>
        )}
        <button
          type="button"
          onClick={() => {
            journey(showOriginalEntries ? "preview_clear" : "preview_edit");
            clearImportedData();
          }}
          className="text-muted-foreground hover:text-foreground text-sm underline underline-offset-2"
        >
          {showOriginalEntries ? "Clear preview" : "Edit my lifts"}
        </button>
      </div>
    </div>
  );
}

/**
 * The offer inside a fresh ranking, high in the report because the Save prompt
 * after it runs out of sight on a phone. It carries its own cta tag so the
 * funnel can tell it apart from that prompt.
 *
 * Signed out it leads with the athlete's own next level (`lift`, from
 * QuickLiftsReport). KV journey review 2026-12-28: the older wording, "Keep
 * these lifts" above the result, was seen in 354 visits and sign-in was clicked
 * in about 10. One number an athlete already knows is little to save; a level
 * to reach is a reason to log.
 *
 * Signed out it offers Google and brings the athlete back to this page. Signed
 * in with nothing saved yet it stays put and greets them with the one step
 * left: Dec 2026 sign-ins from here came back to a strip that had vanished,
 * and none of them set up a sheet.
 */
export function QuickLiftsSaveStrip({
  className,
  cta = "quick_lifts_ranked_top",
  lift = null,
}) {
  const router = useRouter();
  const { data: session, status: authStatus } = useSession();
  const { hasLinkedSheet, parsedData } = useUserLiftingData();
  const firstName = useFirstName();

  const signedOut = authStatus === "unauthenticated";
  const welcome = authStatus === "authenticated" && !hasLinkedSheet;
  if (!signedOut && !welcome) return null;
  const driveMissing = welcome && session?.hasDriveAccess === false;
  const hello = firstName ? `Welcome, ${firstName}.` : "Welcome.";

  return (
    <div
      className={cn(
        "border-primary/20 bg-primary/5 flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <p className="text-sm">
        {signedOut ? (
          <>
            <span className="block text-base font-semibold">
              {offerHeadline(lift)}
            </span>
            <span className="text-muted-foreground">
              Start a free training log with{" "}
              {parsedData?.length === 1 ? "this lift" : "these lifts"} and{" "}
              {lift && !lift.nextLevel
                ? "see every session add up."
                : "watch your level climb as you train."}{" "}
              It lives in a Google Sheet you own.
            </span>
          </>
        ) : driveMissing ? (
          <>
            <span className="font-semibold">{hello}</span>{" "}
            <span className="text-muted-foreground">
              Allow Google Sheets and these lifts go straight into a free
              training log in your own Drive.
            </span>
          </>
        ) : (
          <>
            <span className="font-semibold">{hello}</span>{" "}
            <span className="text-muted-foreground">
              One click puts these lifts in a free training log in your own
              Google Sheet.
            </span>
          </>
        )}
      </p>
      {signedOut ? (
        <GoogleSignInButton
          cta={cta}
          callbackUrl={router.asPath}
          className="flex min-h-11 w-full shrink-0 items-center gap-2 sm:w-auto"
          iconSize={16}
        >
          Start My Free Log
        </GoogleSignInButton>
      ) : driveMissing ? (
        <AllowDriveButton
          action={PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT}
          className="flex shrink-0 items-center gap-2"
          iconSize={14}
        />
      ) : (
        <Button
          size="sm"
          className="shrink-0"
          onClick={() =>
            openSheetSetupDialog("bootstrap", {
              action: PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT,
            })
          }
        >
          Save My Lifts
        </Button>
      )}
    </div>
  );
}

/**
 * The next level as the goal, in the words the report uses just above it. The
 * gap leads only when it is the shorter half of the climb: "90 lb to Beginner"
 * is a poor welcome, while the weight to aim for reads well from anywhere.
 */
function offerHeadline(lift) {
  if (!lift) return "Keep these lifts and build on them.";
  if (lift.nextLevel && lift.bandProgress < 0.5) {
    return `Your next level starts at ${lift.nextAt} ${lift.unit}. Log your way there.`;
  }
  if (lift.nextLevel) {
    return `${lift.gap} ${lift.unit} to ${lift.nextLevel}. Log your way there.`;
  }
  return `An Elite ${lift.liftType}. Put it on the record.`;
}
