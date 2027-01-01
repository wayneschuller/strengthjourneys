/**
 * Welcome strip for an athlete who is signed in but has no sheet yet.
 *
 * Two cases, told apart by the session's hasDriveAccess (set at sign-in from
 * the scopes Google granted):
 *   - Drive declined: Google's consent screen had the Drive box unticked, so
 *     nothing can be saved. One button shows which box to tick and leads
 *     back to Google, and setup carries on when they return.
 *   - Drive granted, or not known (sessions from before the flag): one button
 *     opens sheet setup, which still routes to the Drive repair panel if
 *     Google says no.
 *
 * Shown on every page so an athlete who closed the setup dialog, or who
 * signed in from a page that never opened it, always has the next step in
 * view. "Not now" hides it until tomorrow (local midnight) on this device.
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { useLocalStorage, useReadLocalStorage } from "usehooks-ts";
import { FileUp, X } from "lucide-react";

import {
  AppBanner,
  AppBannerActions,
  AppBannerContent,
  AppBannerCopy,
  AppBannerHint,
  AppBannerMessage,
} from "@/components/ui/app-banner";
import { Button } from "@/components/ui/button";
import { GoogleLogo } from "@/components/onboarding/google-sign-in";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { pickVariant } from "@/lib/copy-variants";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { GOOGLE_SHEETS_ICON_URL } from "@/lib/sheet/google-sheets-icon";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import { PENDING_SHEET_ACTIONS } from "@/lib/sheet/pending-sheet-action";
import { cn } from "@/lib/utils";

/** Local midnight tonight: "Not now" lasts for the rest of today. */
function startOfTomorrow() {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/** The athlete's first name from the session, or "" when Google gave none. */
export function useFirstName() {
  const { data: session } = useSession();
  const full = session?.user?.name?.trim() || "";
  return full.split(/\s+/)[0] || "";
}

function greet(lead, name) {
  return name ? `${lead}, ${name}.` : `${lead}.`;
}

const GREETINGS = [
  "Welcome",
  "Good to see you",
  "Hi",
  "Welcome aboard",
  "Nice to have you",
];

const DRIVE_MISSING_LINES = [
  "One Google checkbox and your training log is ready, a free Google Sheet in your own Drive.",
  "Tick the Drive box at Google and we'll set up your training log, a Google Sheet you own.",
  "Your log lives in a Google Sheet in your own Drive. Allow Drive access and we'll set it up in seconds.",
  "Allow Google Sheets and every lift you log lands in a spreadsheet that's yours to keep.",
  "Google needs one more yes from you, then your training log is ready.",
];

const NO_SHEET_LINES = [
  "Your training log is one click away, a free Google Sheet in your own Drive.",
  "Set up your training log and every lift you save lands in a Google Sheet you own.",
  "Set up your log and these pages fill with your own lifts, PRs and progress.",
  "One click sets up your free training log in Google Sheets.",
  "Link your Google Sheet, or start a fresh one, and your own lifts show up across the app.",
];

export const DRIVE_PRIVACY_HINT =
  "We only see sheets made with this app. The rest of your Drive stays private.";

/** Greeting plus line, steady for a page, rotating across pages. */
export function welcomeLine(lines, name, seed) {
  return `${greet(pickVariant(GREETINGS, seed), name)} ${pickVariant(lines, `${seed}|line`)}`;
}

/**
 * Opens the dialog that shows which Google box to tick; its button then goes to
 * Google. Never straight to Google from here: that is how the box got missed.
 */
export function AllowDriveButton({
  action = PENDING_SHEET_ACTIONS.BOOTSTRAP_PROVISION,
  className,
  children = "Allow Google Sheets",
  iconSize = 16,
  ...props
}) {
  return (
    <Button
      size="sm"
      data-journey="signin"
      data-placement="sheet_scope_banner"
      className={cn("flex items-center gap-2", className)}
      onClick={() => openSheetSetupDialog("bootstrap", { action })}
      {...props}
    >
      <GoogleLogo size={iconSize} />
      {children}
    </Button>
  );
}

/**
 * True while a signed-in athlete's sheet is still being looked for. Setup does
 * that by itself after a sign-in (see SheetSetupDialog) until it is dismissed,
 * and most athletes turn out to have a log, so nothing should tell them to
 * start one yet. Someone whose saved sheet can't be read is not waiting.
 */
export function useIsFindingSheet() {
  const { dataSource } = useUserLiftingData();
  const isDismissed = useReadLocalStorage(
    LOCAL_STORAGE_KEYS.SHEET_SETUP_DISMISSED,
    { initializeWithValue: false },
  );
  const savedSheet = useReadLocalStorage(LOCAL_STORAGE_KEYS.SHEET_INFO, {
    initializeWithValue: false,
  });
  return dataSource === "none" && !isDismissed && !savedSheet?.ssid;
}

export function SheetSetupBanner() {
  const router = useRouter();
  const { data: session } = useSession();
  const name = useFirstName();
  const isFindingSheet = useIsFindingSheet();
  const [snoozedUntil, setSnoozedUntil] = useLocalStorage(
    LOCAL_STORAGE_KEYS.SHEET_SETUP_BANNER_SNOOZED_UNTIL,
    0,
    { initializeWithValue: false },
  );

  // Read once per mount; the next page load picks up a snooze that ended.
  const [now] = useState(() => Date.now());

  if (isFindingSheet || Number(snoozedUntil) > now) return null;

  const driveMissing = session?.hasDriveAccess === false;
  const seed = router.pathname;

  return (
    <AppBanner tint="primary">
      <AppBannerContent density="comfortable">
        <AppBannerCopy>
          <AppBannerMessage>
            {welcomeLine(
              driveMissing ? DRIVE_MISSING_LINES : NO_SHEET_LINES,
              name,
              seed,
            )}
          </AppBannerMessage>
          <AppBannerHint>
            {driveMissing
              ? DRIVE_PRIVACY_HINT
              : "Free forever. Your data stays yours."}
          </AppBannerHint>
        </AppBannerCopy>
        {/* One row of equal-height buttons; the small print sits with the
            message so no button carries a caption that pushes it out of line. */}
        <AppBannerActions className="flex-row flex-wrap justify-center">
          {driveMissing ? (
            <AllowDriveButton />
          ) : (
            <Button
              size="sm"
              className="flex items-center gap-2"
              onClick={() => openSheetSetupDialog("bootstrap")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={GOOGLE_SHEETS_ICON_URL}
                alt=""
                className="h-4 w-4 shrink-0"
                aria-hidden
              />
              Set Up Google Sheet
            </Button>
          )}
          <Button size="sm" variant="outline" asChild>
            <Link
              href={{
                pathname: "/import",
                query: { returnTo: router.asPath },
              }}
              className="flex items-center gap-2"
            >
              <FileUp className="h-4 w-4" />
              Import From Another App
            </Link>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSnoozedUntil(startOfTomorrow())}
          >
            <X className="mr-1 h-3.5 w-3.5" />
            Not now
          </Button>
        </AppBannerActions>
      </AppBannerContent>
    </AppBanner>
  );
}
