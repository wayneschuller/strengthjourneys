/**
 * The notice at the top of the read-only lift gallery that preview visitors
 * see. Demo and imported views can browse every lift but cannot log, so this
 * says so plainly and offers the one step that turns the gallery on.
 */

import Image from "next/image";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { DemoModeBadge } from "@/components/demo-mode-badge";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import { GOOGLE_SHEETS_ICON_URL } from "@/lib/sheet/google-sheets-icon";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import { PENDING_SHEET_ACTIONS } from "@/lib/sheet/pending-sheet-action";

export function PreviewLogCta({ dataSource }) {
  const { status: authStatus } = useSession();
  const isAuthenticated = authStatus === "authenticated";

  const message =
    dataSource === "import"
      ? isAuthenticated
        ? "Save your imported history to a Google Sheet to start logging."
        : "Sign in with Google to save your imported history and start logging."
      : isAuthenticated
        ? "Link your Google Sheet to start logging."
        : "This is a demo. Sign in with Google to start your own log.";

  return (
    <div className="border-primary/25 bg-primary/5 flex flex-col items-start gap-3 rounded-xl border border-dashed px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        {dataSource === "demo" && <DemoModeBadge size="sm" />}
        <p className="text-muted-foreground text-sm">
          {message} In your log, tap a lift or type any name to create your own.
        </p>
      </div>
      {isAuthenticated ? (
        <Button
          size="sm"
          className="shrink-0 gap-2"
          onClick={() => {
            openSheetSetupDialog("bootstrap", {
              action:
                dataSource === "import"
                  ? PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT
                  : null,
            });
          }}
        >
          <Image
            src={GOOGLE_SHEETS_ICON_URL}
            alt=""
            width={16}
            height={16}
            className="h-4 w-4"
            unoptimized
            aria-hidden
          />
          {dataSource === "import"
            ? "Save imported data to my sheet"
            : "Set up sheet to enable logging"}
        </Button>
      ) : (
        <GoogleSignInButton
          size="sm"
          cta="log_lift_gallery"
          savesPreview={dataSource === "import"}
          callbackUrl="/log"
          className="shrink-0"
        >
          {dataSource === "import"
            ? "Sign in to save imported data"
            : "Sign in to start logging"}
        </GoogleSignInButton>
      )}
    </div>
  );
}
