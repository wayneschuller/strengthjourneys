/**
 * Shows the one thing to do on Google's consent screen: tick the Drive box.
 *
 * Google leaves that box unticked and lets the athlete continue without it,
 * and about two in three first sign-ins did (Dec 2026). So this names the
 * action, draws the ticked box beside Google's own words, and is shared by the
 * primer before Google and the repair panel after it, so both describe the
 * same box.
 */

import { Check } from "lucide-react";

export function DriveCheckboxGuide() {
  return (
    <div className="border-primary/40 bg-primary/5 space-y-3 rounded-lg border-2 p-4">
      <p className="text-foreground text-base leading-snug font-semibold">
        On Google&rsquo;s next screen, tick the Google Drive box:
      </p>
      <div className="bg-background flex items-start gap-3 rounded-md border p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://fonts.gstatic.com/s/i/productlogos/drive_2020q4/v8/web-16dp/logo_drive_2020q4_color_1x_web_16dp.png"
          alt=""
          width={16}
          height={16}
          className="mt-0.5 shrink-0"
        />
        <p className="text-foreground min-w-0 flex-1 text-sm leading-snug">
          See, edit, create and delete only the specific Google Drive files that
          you use with this app
        </p>
        <span
          className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-sm"
          aria-hidden
        >
          <Check className="size-4" strokeWidth={3} />
        </span>
      </div>
      <p className="text-muted-foreground text-sm leading-snug">
        Google leaves it unticked. Tick it, then press Continue, and your
        training log is ready.
      </p>
    </div>
  );
}
