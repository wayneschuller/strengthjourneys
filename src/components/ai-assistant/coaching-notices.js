/**
 * Tells athletes who already had a log that coaching has arrived: a banner
 * under the nav, and a card on today's log for those who go straight there.
 * Both follow the rule in use-coaching-notice.js, so each shows until the
 * athlete has seen it and moved on, and never to someone who has chosen.
 *
 * ?showCoachingNotice=1 shows them to anyone, for a look at the design. It
 * saves nothing for an athlete who has already chosen.
 */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useIsClient, useReadLocalStorage } from "usehooks-ts";

import { CoachSharingDialog } from "@/components/ai-assistant/coach-sharing-button";
import { Button } from "@/components/ui/button";
import {
  AppBanner,
  AppBannerActions,
  AppBannerContent,
  AppBannerCopy,
  AppBannerHint,
  AppBannerMessage,
} from "@/components/ui/app-banner";
import { useCoachAccount } from "@/hooks/use-coach-account";
import { useCoachingNotice } from "@/hooks/use-coaching-notice";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { coachSharing } from "@/lib/ai/coach-sharing";
import { getDashboardStage } from "@/lib/home-dashboard/dashboard-stage";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

// The log has its own card, and the chat explains sharing where it is used.
const PAGES_WITHOUT_BANNER = ["/log", "/ai-lifting-assistant"];

// The dashboard's guided start tells new athletes itself.
const NEW_ATHLETE_STAGES = ["no_sessions", "first_week"];

function useForcedNotice() {
  return useRouter().query?.showCoachingNotice === "1";
}

/**
 * The banner, or `children` (the next banner in line) when there is nothing to
 * tell. It goes first because it is gone after one page.
 */
export function CoachingBannerSlot({ children }) {
  const { pathname } = useRouter();
  const isClient = useIsClient();
  const isForced = useForcedNotice();
  const { dataSource, sheetInfo, parsedData } = useUserLiftingData();
  const saved = useReadLocalStorage(LOCAL_STORAGE_KEYS.USER_LIFTING_METADATA, {
    initializeWithValue: false,
  });

  // Settled from this browser's copy where it can be, because asking the
  // account costs a request on every page.
  const sharing = coachSharing(saved, null, sheetInfo?.ssid);
  // A choice still waiting to reach the account is not settled: the banner's
  // hooks are what send it.
  const hasChosen =
    Boolean(saved) && !saved.pending && (!sharing.full || sharing.automatic);
  const couldBeDue =
    isClient &&
    dataSource === "sheet" &&
    parsedData &&
    !PAGES_WITHOUT_BANNER.includes(pathname) &&
    (isForced || !hasChosen);

  if (!couldBeDue) return children;
  // Keyed by page: leaving the page is how an athlete moves on.
  return (
    <CoachingBanner key={pathname} isForced={isForced}>
      {children}
    </CoachingBanner>
  );
}

function CoachingBanner({ isForced, children }) {
  const { parsedData, rawRows, sheetInfo } = useUserLiftingData();
  const { data: account, error } = useCoachAccount();
  const { ref, isDue, start } = useCoachingNotice();
  const [isClosed, setIsClosed] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  // Hold the place until the account answers, so banners don't swap.
  if (!isForced && account === undefined && !error) return null;

  const isNewAthlete =
    isDue &&
    NEW_ATHLETE_STAGES.includes(
      getDashboardStage({ parsedData, rawRows, sheetInfo }).dataMaturityStage,
    );
  const isShown = !isClosed && (isForced || (isDue && !isNewAthlete));
  if (!isShown) return children;

  return (
    <AppBanner ref={ref} tint="primary" aria-label="Coaching while you lift">
      <AppBannerContent density="comfortable">
        <AppBannerCopy>
          <AppBannerMessage>
            <strong>New: Coaching While You Lift.</strong> Ideas for your next
            session, a target for each lift and tips as you log.
          </AppBannerMessage>
          <AppBannerHint>
            It uses AI with your log, notes and profile, and it’s part of the
            app from here on. Your data stays yours.
          </AppBannerHint>
        </AppBannerCopy>
        <AppBannerActions className="flex-row flex-wrap justify-center">
          <Button size="sm" asChild>
            <Link href="/log" onClick={start}>
              See It in Your Log
            </Link>
          </Button>
          <Button size="sm" variant="outline" onClick={() => setIsOpen(true)}>
            AI Preferences
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              start();
              setIsClosed(true);
            }}
          >
            Got It
          </Button>
        </AppBannerActions>
        {isOpen && <CoachSharingDialog open onOpenChange={setIsOpen} />}
      </AppBannerContent>
    </AppBanner>
  );
}

/** The same news at the top of today's log, for athletes who start there. */
export function LogCoachingCard() {
  const isForced = useForcedNotice();
  const { ref, isDue, start } = useCoachingNotice();
  const [isClosed, setIsClosed] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  if (isClosed || !(isForced || isDue)) return null;

  return (
    <AppBanner ref={ref} tint="primary" layout="card" className="mt-3">
      <AppBannerContent>
        <AppBannerCopy className="items-start text-left">
          <AppBannerMessage>
            <strong>Ideas for Your Next Set.</strong> Your log can now suggest
            today’s session, a target for each lift and a tip as you go.
          </AppBannerMessage>
          <AppBannerHint className="text-left">
            It uses AI with your log, notes and profile, and it’s part of the
            app from here on. Your data stays yours.
          </AppBannerHint>
        </AppBannerCopy>
        <AppBannerActions className="shrink-0 flex-row flex-wrap">
          <Button
            size="sm"
            onClick={() => {
              start();
              setIsClosed(true);
            }}
          >
            Show Me
          </Button>
          <Button size="sm" variant="outline" onClick={() => setIsOpen(true)}>
            AI Preferences
          </Button>
        </AppBannerActions>
        {isOpen && <CoachSharingDialog open onOpenChange={setIsOpen} />}
      </AppBannerContent>
    </AppBanner>
  );
}
