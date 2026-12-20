import { useState, useEffect } from "react";
import { tagSignInSource } from "@/components/onboarding/google-sign-in";
import { journey } from "@/lib/analytics/journey";
import { signIn } from "next-auth/react";
import { gaTrackSignInClick } from "@/lib/analytics/analytics";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Zap } from "lucide-react";

/**
 * Fetches what the visitor's vote is worth. Lives apart from the banner so the page can move
 * the banner around without refetching.
 *
 * @param {string} authStatus - next-auth session status.
 * @param {string} [ssid] - Linked spreadsheet id, so the server can verify training volume.
 * @returns {Object|null} The /api/vote-weight payload, or null until it arrives.
 */
export function useVoteWeight(authStatus, ssid) {
  const [info, setInfo] = useState(null);

  useEffect(() => {
    if (authStatus === "loading") return;

    let isCurrent = true;
    fetch(`/api/vote-weight${ssid ? `?ssid=${encodeURIComponent(ssid)}` : ""}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => isCurrent && setInfo(data))
      .catch(() => {});

    return () => {
      isCurrent = false;
    };
  }, [authStatus, ssid]);

  return info;
}

/**
 * Shows the visitor what their vote is actually worth, and what would make it worth more.
 *
 * Weight rides the same ladder as the unlockable themes, so the tier shown here is the theme
 * the lifter has earned. One body of logged training, two rewards.
 *
 * @param {Object|null} info - Result of useVoteWeight.
 * @param {string} [className]
 */
export function VoteWeightBanner({ info, className }) {
  const handleSignIn = () => {
    gaTrackSignInClick("gym-playlist-leaderboard", "vote-weight-banner");
    journey("google", "vote-weight-banner");
    tagSignInSource("vote-weight-banner");
    signIn("google");
  };

  const weight = info?.weight ?? 1;
  const isSignedIn = info?.signedIn;

  return (
    <div
      className={cn(
        "bg-muted/40 flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex items-center gap-2.5 text-sm">
        <span className="bg-primary/10 text-primary flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 font-bold tabular-nums">
          <Zap className="h-3.5 w-3.5 fill-current" />
          {weight}&times;
        </span>
        <div className="min-w-0">
          <p className="font-medium">
            Your votes count {weight}&times;
            {isSignedIn && info?.label && info.unlockedCount > 0 && (
              <span className="text-muted-foreground font-normal">
                {" "}
                &middot; {info.label}
              </span>
            )}
          </p>
          {info?.blurb && (
            <p className="text-muted-foreground text-xs">{info.blurb}</p>
          )}
        </div>
      </div>

      {info && !isSignedIn && (
        <Button
          data-journey="signin"
          data-placement="vote-weight-banner"
          size="sm"
          onClick={handleSignIn}
          className="shrink-0"
        >
          Sign in to vote heavier
        </Button>
      )}
    </div>
  );
}
