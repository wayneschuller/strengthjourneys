import { pendingJourneyId } from "@/lib/analytics/journey";
import { useState } from "react";
import dynamic from "next/dynamic";
import { signIn } from "next-auth/react";
import { useRouter } from "next/router";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { ToastAction } from "@/components/ui/toast";
import {
  gaTrackSignInClick,
  getStoredUtmSource,
} from "@/lib/analytics/analytics";
import { cn } from "@/lib/utils";
import { notePreviewStep, readPreviewVisitorId } from "@/lib/preview-funnel";
import {
  PENDING_SHEET_ACTIONS,
  persistPendingSheetAction,
  readPendingSheetAction,
} from "@/lib/sheet/pending-sheet-action";
import { isReturningLifter } from "@/lib/sign-in-dialog-gate";

// Lazy-load the education dialog. First-time lifters are the only ones who
// instantiate it; returners are filtered before this module resolves.
const SignInEducationDialog = dynamic(
  () =>
    import("@/components/onboarding/sign-in-education-dialog").then(
      (m) => m.SignInEducationDialog,
    ),
  { ssr: false },
);

/**
 * Shared Google sign-in primitives for Strength Journeys.
 *
 * All sign-in CTAs funnel through here so analytics tagging, callback URL,
 * and the Drive-permission primer dialog stay consistent. The dialog is
 * shown until this browser has linked a sheet. Callers can opt out with `skipEducation` — reserved for recovery
 * rails like `ScopeRepairPanel` where the user has already been through OAuth
 * once and is re-consenting after a scope denial.
 */

/**
 * Inline SVG rendering of the Google "G" logo in its official four-color form.
 */
export function GoogleLogo({ size = 20, className = "" }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.69 1.22 9.18 3.61l6.83-6.83C35.46 2.45 30.12 0 24 0 14.62 0 6.5 5.48 2.56 13.41l7.96 6.18C12.14 13.38 17.58 9.5 24 9.5z"
      />
      <path
        fill="#34A853"
        d="M46.13 24.5c0-1.57-.14-3.08-.4-4.5H24v9h12.65c-.55 2.96-2.23 5.47-4.72 7.18l7.36 5.72C43.98 37.54 46.13 31.43 46.13 24.5z"
      />
      <path
        fill="#4A90E2"
        d="M9.52 28.59c-1.09-3.23-1.09-6.95 0-10.18L1.56 12.23C-1.7 18.18-1.7 25.82 1.56 31.77l7.96-3.18z"
      />
      <path
        fill="#FBBC05"
        d="M24 48c6.12 0 11.46-2.02 15.28-5.5l-7.36-5.72c-2.05 1.39-4.65 2.22-7.92 2.22-6.42 0-11.86-3.88-14.48-9.09l-7.96 3.18C6.5 42.52 14.62 48 24 48z"
      />
    </svg>
  );
}

function getCurrentPathname() {
  if (typeof window === "undefined") return "";
  return window.location?.pathname || "";
}

/**
 * Writes a short-lived cookie so the NextAuth signIn callback can attribute
 * this OAuth attempt to a specific CTA/page in founder telemetry. SameSite=Lax
 * is required so the cookie survives the Google → callback redirect.
 *
 * Privacy boundary: this is support metadata for understanding where a user
 * started Google OAuth. Keep it limited to CTA + pathname + callback path +
 * campaign source. Do not add training data, sheet data, full URLs, query
 * strings, or page history.
 *
 * `source` is the campaign label from the landing URL's utm_source, which is
 * how a paid click is told apart from everything else. It describes an ad
 * campaign rather than a person, and it lands in an aggregate counter, never
 * in the per-user record.
 */
export function tagSignInSource(cta, callbackUrl = "/") {
  if (typeof document === "undefined") return;

  const source = {
    cta: cta || "untagged",
    page: getCurrentPathname(),
    callbackUrl,
    source: getStoredUtmSource(),
    // Only set for a visitor who saw their own data before signing in.
    previewId: readPreviewVisitorId(),
    journeyId: pendingJourneyId(),
  };
  document.cookie = `sj_signin_source=${encodeURIComponent(
    JSON.stringify(source),
  )}; path=/; max-age=120; samesite=lax`;
}

// The copy that survives the trip to Google. Read at the click because the
// button may have only just stored it.
function hasStoredImport() {
  try {
    return sessionStorage.getItem("sj_importedData") !== null;
  } catch {
    return false;
  }
}

/**
 * Leaves for Google. Signing in with an import open is asking to keep it, from
 * any button: a note is left so sheet setup puts it in their new sheet when they
 * return, with nothing more to press.
 */
export function startGoogleSignIn({ pathname, cta, callbackUrl = "/" }) {
  gaTrackSignInClick(pathname, cta);
  notePreviewStep({ step: "google", cta });
  tagSignInSource(cta, callbackUrl);
  // Leave alone a note from the Drive repair screen about switching sheets.
  const note = readPendingSheetAction();
  if (hasStoredImport() && note?.intent !== "switch_sheet") {
    persistPendingSheetAction({
      type: PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT,
      hadLocalBefore: Boolean(note?.hadLocalBefore),
      intent: "bootstrap",
      returnPath: callbackUrl,
    });
  }
  signIn("google", { callbackUrl });
}

function useDirectSignIn({ cta, callbackUrl = "/" }) {
  const router = useRouter();

  return () =>
    startGoogleSignIn({
      pathname: router.pathname,
      cta,
      callbackUrl,
    });
}

/**
 * Intercepts the click for first-time lifters so we can show the
 * Drive-permission primer before Google's consent screen. Returning browsers
 * and `skipEducation` callers (recovery rails) always go straight to Google.
 */
function useMaybeEducateSignIn({ cta, callbackUrl, skipEducation }) {
  const directSignIn = useDirectSignIn({ cta, callbackUrl });
  const [dialogOpen, setDialogOpen] = useState(false);

  const shouldEducate =
    !skipEducation && typeof window !== "undefined" && !isReturningLifter();

  const trigger = () => {
    if (shouldEducate) {
      notePreviewStep({ step: "save", cta });
      setDialogOpen(true);
      return;
    }
    directSignIn();
  };

  return { trigger, dialogOpen, setDialogOpen, shouldEducate };
}

function EducationDialogMount({
  shouldEducate,
  dialogOpen,
  setDialogOpen,
  cta,
  callbackUrl,
}) {
  if (!shouldEducate) return null;
  return (
    <SignInEducationDialog
      open={dialogOpen}
      onOpenChange={setDialogOpen}
      cta={cta}
      callbackUrl={callbackUrl}
    />
  );
}

/**
 * Standard button CTA for Google sign-in.
 */
export function GoogleSignInButton({
  cta,
  callbackUrl = "/",
  children = "Sign in with Google",
  iconSize = 16,
  className,
  onClick,
  skipEducation = false,
  ...props
}) {
  const { trigger, dialogOpen, setDialogOpen, shouldEducate } =
    useMaybeEducateSignIn({ cta, callbackUrl, skipEducation });

  return (
    <>
      <Button
        data-journey="signin"
        data-placement={cta}
        className={cn("flex items-center gap-2", className)}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented) return;
          trigger();
        }}
        {...props}
      >
        <GoogleLogo size={iconSize} />
        {children}
      </Button>
      <EducationDialogMount
        shouldEducate={shouldEducate}
        dialogOpen={dialogOpen}
        setDialogOpen={setDialogOpen}
        cta={cta}
        callbackUrl={callbackUrl}
      />
    </>
  );
}

/**
 * Dropdown-menu variant for avatar and settings menus.
 *
 * It always goes straight to Google, never through the Drive primer dialog.
 * The dialog would mount inside the menu's content, and Radix unmounts that
 * content as soon as the menu closes on select, so first-time lifters saw the
 * primer flash open and vanish, with nothing left to click.
 */
export function GoogleSignInMenuItem({
  cta,
  callbackUrl = "/",
  children = "Sign in with Google",
  iconSize = 16,
  className,
  onSelect,
  ...props
}) {
  const directSignIn = useDirectSignIn({ cta, callbackUrl });

  return (
    <DropdownMenuItem
      className={cn("cursor-pointer", className)}
      onSelect={(event) => {
        onSelect?.(event);
        if (event.defaultPrevented) return;
        directSignIn();
      }}
      {...props}
    >
      <GoogleLogo size={iconSize} />
      {children}
    </DropdownMenuItem>
  );
}

/**
 * Toast action variant for delayed nudges and banners inside the toast system.
 */
export function GoogleSignInToastAction({
  cta,
  callbackUrl = "/",
  altText = "Google Login",
  children = "Google Sign in",
  iconSize = 14,
  className,
  onClick,
  skipEducation = false,
  ...props
}) {
  const { trigger, dialogOpen, setDialogOpen, shouldEducate } =
    useMaybeEducateSignIn({ cta, callbackUrl, skipEducation });

  return (
    <>
      <ToastAction
        data-journey="signin"
        data-placement={cta}
        altText={altText}
        className={cn("inline-flex items-center gap-2", className)}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented) return;
          trigger();
        }}
        {...props}
      >
        <GoogleLogo size={iconSize} />
        {children}
      </ToastAction>
      <EducationDialogMount
        shouldEducate={shouldEducate}
        dialogOpen={dialogOpen}
        setDialogOpen={setDialogOpen}
        cta={cta}
        callbackUrl={callbackUrl}
      />
    </>
  );
}
