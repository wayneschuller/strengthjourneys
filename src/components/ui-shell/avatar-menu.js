import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import {
  Coffee,
  ExternalLink,
  LogOut,
  Megaphone,
  MessageSquarePlus,
  Sparkles,
  Upload,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { GOOGLE_SHEETS_ICON_URL } from "@/lib/sheet/google-sheets-icon";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuGroup,
} from "@/components/ui/dropdown-menu";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCoachSharing } from "@/hooks/use-coach-lifting-summary";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { clearLocalLogData } from "@/lib/sheet/sheet-local-cache";
import { clearSavedSession } from "@/components/ui-shell/resilient-session";

const CoachSharingDialog = dynamic(() =>
  import("@/components/ai-assistant/coach-sharing-button").then(
    (m) => m.CoachSharingDialog,
  ),
);

/**
 * User avatar button in the nav bar. Shows a Google sign-in button when unauthenticated,
 * or a dropdown menu with sheet management, feedback, and sign-out options when authenticated.
 *
 * @param {Object} props - No props; all data is sourced from session and lifting data context.
 */
// Phone rows get a fuller touch target; desktop keeps the compact shadcn rhythm.
const ITEM_CLASS = "py-2.5 sm:py-1.5";
const SEPARATOR_CLASS = "my-1.5 sm:my-1";

export function AvatarDropdown() {
  const { data: session, status: authStatus } = useSession();
  const { sheetInfo } = useUserLiftingData();
  const [isCoachOpen, setIsCoachOpen] = useState(false);

  if (authStatus !== "authenticated")
    return (
      <GoogleSignInButton
        variant="outline"
        cta="nav_avatar"
        aria-label="Sign in with Google"
      >
        <span className="hidden lg:inline">Sign in with Google</span>
      </GoogleSignInButton>
    );

  return (
    <>
      <DropdownMenu>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild aria-label="User menu">
                <button
                  type="button"
                  className="focus-visible:ring-ring relative ml-2 inline-flex rounded-full focus-visible:ring-2 focus-visible:outline-none"
                >
                  <Avatar className="ring-muted-foreground h-8 w-8 hover:ring-2">
                    {session.user.image && (
                      <AvatarImage src={session.user.image} />
                    )}
                    <AvatarFallback>
                      {session.user.name?.[0] || "?"}
                    </AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>
              <p>Open user menu</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <DropdownMenuContent
          className="w-[min(18rem,calc(100vw-1rem))] sm:w-60"
          align="end"
          collisionPadding={8}
        >
          <DropdownMenuLabel className="py-2 font-normal sm:py-1.5">
            <div className="flex flex-col gap-1">
              <p className="font-bold">Athlete: </p>
              <p className="text-muted-foreground pl-2 text-xs leading-snug break-all">
                {session.user.email}
              </p>
              {sheetInfo?.filename && (
                <>
                  <p className="mt-1.5 font-bold">Data source loaded: </p>
                  {sheetInfo?.url ? (
                    <a
                      href={sheetInfo.url}
                      target="_blank"
                      rel="noreferrer"
                      title="Open in Google Sheets (new tab)"
                      className="text-muted-foreground hover:text-foreground flex min-w-0 items-center gap-1 py-0.5 pl-2 text-xs leading-snug underline-offset-2 hover:underline"
                    >
                      <span className="truncate">{sheetInfo.filename}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  ) : (
                    <p className="text-muted-foreground truncate pl-2 text-xs leading-snug">
                      {sheetInfo.filename}
                    </p>
                  )}
                </>
              )}
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator className={SEPARATOR_CLASS} />
          <DropdownMenuGroup>
            <DropdownMenuItem
              className={ITEM_CLASS}
              onClick={() => {
                openSheetSetupDialog(
                  sheetInfo?.ssid ? "switch_sheet" : "bootstrap",
                );
              }}
            >
              <img
                src={GOOGLE_SHEETS_ICON_URL}
                alt=""
                className="mr-2 h-4 w-4 shrink-0"
                aria-hidden
              />
              {sheetInfo?.ssid
                ? "Select New Data Source"
                : "Set Up Google Sheet"}
            </DropdownMenuItem>
            <DropdownMenuItem asChild className={ITEM_CLASS}>
              <Link href="/import" prefetch={false}>
                <Upload className="mr-2 h-4 w-4" />
                Import / Export
              </Link>
            </DropdownMenuItem>
            <CoachMenuItem onSelect={() => setIsCoachOpen(true)} />
          </DropdownMenuGroup>
          <DropdownMenuSeparator className={SEPARATOR_CLASS} />
          <DropdownMenuGroup>
            <DropdownMenuItem asChild className={ITEM_CLASS}>
              <Link href="/changelog" prefetch={false}>
                <Megaphone className="mr-2 h-4 w-4" />
                What&apos;s New
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              className={ITEM_CLASS}
              onClick={() => window.dispatchEvent(new Event("open-feedback"))}
            >
              <MessageSquarePlus className="mr-2 h-4 w-4" />
              Send Feedback
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator className={SEPARATOR_CLASS} />
          <DropdownMenuGroup>
            <DropdownMenuItem asChild className={ITEM_CLASS}>
              <a
                href="https://buymeacoffee.com/lrhvbjxzqr"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Coffee className="mr-2 h-4 w-4" />
                Buy Me A Coffee
                <ExternalLink
                  className="text-muted-foreground ml-auto size-3!"
                  aria-hidden
                />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem
              className={ITEM_CLASS}
              onClick={() => {
                // Nothing of the lifter's log stays on a phone they signed out of.
                clearLocalLogData();
                clearSavedSession();
                signOut();
              }}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {isCoachOpen && <CoachSharingDialog open onOpenChange={setIsCoachOpen} />}
    </>
  );
}

// Its own component so the account is only asked about coaching once the menu
// is opened, not on every page.
function CoachMenuItem({ onSelect }) {
  const { hasCoach, sheetId, sharing } = useCoachSharing();
  if (!hasCoach || !sheetId) return null;
  return (
    <DropdownMenuItem className={ITEM_CLASS} onSelect={onSelect}>
      <Sparkles className="mr-2 h-4 w-4" />
      AI Preferences
      <span className="text-muted-foreground ml-auto text-xs">
        {sharing.automatic ? "On" : "Off"}
      </span>
    </DropdownMenuItem>
  );
}
