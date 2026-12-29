/** Home dashboard layout, shared from the first paint through the live sheet read. */
import { useState, useEffect, useMemo, useRef } from "react";
import { CalendarDays, CalendarRange, TrendingUp } from "lucide-react";
import { useSession } from "next-auth/react";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { StoryOfTheDay } from "@/components/home-dashboard/story-of-the-day-line";
import { DashboardGreeting } from "@/components/home-dashboard/dashboard-greeting";
import { DataSheetStatus } from "@/components/home-dashboard/row-processing-indicator";
import { DashboardCardSkeletons } from "@/components/home-dashboard/dashboard-loading-panel";
import { TheWeekInIronCard } from "@/components/home-dashboard/the-week-in-iron-card";
import { TheMonthInIronCard } from "@/components/home-dashboard/the-month-in-iron-card";
import { TheLongGameCard } from "@/components/home-dashboard/the-long-game-card";
import { Skeleton } from "@/components/ui/skeleton";

import {
  gaTrackHomeDashboardFirstView,
  gaTrackHomeDashboardStageEntered,
} from "@/lib/analytics/analytics";
import {
  LOCAL_STORAGE_KEYS,
  getSheetScopedStorageKey,
} from "@/lib/localStorage-keys";
import { formatDateToYmdLocal } from "@/lib/date-utils";
import { isGuidedStart } from "@/lib/guided-start";
import { cn } from "@/lib/utils";
import { getDashboardStage } from "@/lib/home-dashboard/dashboard-stage";

// The headline cards' anchors, linked from AI coach answers.
const DASHBOARD_SECTIONS = [
  { id: "the-week-in-iron", label: "Week", icon: CalendarDays },
  { id: "the-month-in-iron", label: "Month", icon: CalendarRange },
  { id: "the-long-game", label: "Long game", icon: TrendingUp },
];

// Short, subtle quips that incorporate the user's first name.
// {name} is replaced at render time.
const WELCOME_QUIPS = [
  "Welcome back, {name}",
  "Good to see you, {name}",
  "Stay strong, {name}",
  "Built different, {name}",
  "Iron sharpens iron, {name}",
  "Brave choices, {name}",
  "Strong looks good on you, {name}",
  "Keep showing up, {name}",
  "One rep at a time, {name}",
  "Fortitude suits you, {name}",
  "No shortcuts, {name}",
  "Earned, not given, {name}",
  "Grit and grace, {name}",
  "Bold move logging in, {name}",
  "Discipline on display, {name}",
  "Steel resolve, {name}",
  "The bar doesn't lie, {name}",
  "Heart of a lifter, {name}",
  "Respect the process, {name}",
  "You showed up, {name}",
  "Stronger every week, {name}",
  "The weights remember you, {name}",
  "Consistency is your superpower, {name}",
  "Another day, another PR, {name}",
  "The rack awaits, {name}",
  "Not just lifting, living, {name}",
  "Quiet strength, {name}",
  "Trust the training, {name}",
  "Your future self thanks you, {name}",
  "Progress over perfection, {name}",
  "Relentless, {name}",
  "Hard things make strong people, {name}",
  "Still here, still growing, {name}",
  "Gravity fears you, {name}",
  "Uncommon discipline, {name}",
  "Plates don't move themselves, {name}",
  "The grind looks good on you, {name}",
  "Nothing worth having comes easy, {name}",
  "Proof is in the logbook, {name}",
  "Built with patience, {name}",
];
// Dashboard stages that get a story of the day beside the greeting.
const STORY_STAGES = new Set(["early_base", "established"]);

/**
 * Top-level authenticated home dashboard for a linked Google Sheet.
 *
 * This component is the orchestration layer for the staged home experience. It:
 * - reads the linked sheet + parsed lifting data from context
 * - derives the current `dashboardStage` via `getDashboardStage()`
 * - sends first-view and stage-entry analytics per linked sheet
 * - decides when to show onboarding-first layouts versus the mature dashboard
 * - passes the stage signal down to the three main home cards
 *
 * The stage model lets the home page behave differently for:
 * - untouched auto-provisioned starter sheets
 * - genuine first-week users
 * - first-month users
 * - lifters with established history
 *
 * There are no props; everything comes from auth + lifting-data context.
 *
 * @returns {JSX.Element}
 */
export function HomeDashboard() {
  const { data: session, status: authStatus } = useSession();

  const [welcomeQuip] = useState(
    () => WELCOME_QUIPS[Math.floor(Math.random() * WELCOME_QUIPS.length)],
  );

  const {
    sheetInfo,
    parsedData,
    rawRows,
    dataSyncedAt,
    isValidating,
    isShowingSavedCopy,
    mutate,
    dataSource,
  } = useUserLiftingData();
  const hasDataLoaded =
    isOwnData(dataSource) &&
    Array.isArray(parsedData) &&
    (dataSource === "import" || rawRows !== null);
  // `dashboardStage` drives onboarding vs mature behavior. Keep all stage
  // branching anchored here so child cards receive one consistent signal.
  const { dashboardStage, starterSheetState, sessionCount, dataMaturityStage } =
    useMemo(
      () =>
        getDashboardStage({
          parsedData,
          rawRows,
          sheetInfo,
        }),
      [parsedData, rawRows, sheetInfo],
    );
  // One session at a time through the first month, with nothing beside it to
  // compete. The month card waits for a month to compare.
  const isGuided = useMemo(
    () =>
      isGuidedStart({
        parsedData,
        dashboardStage,
        today: formatDateToYmdLocal(new Date()),
      }),
    [parsedData, dashboardStage],
  );
  // Until something is logged there is one thing to do, and one card.
  const isBeforeFirstSession =
    hasDataLoaded && dataSource === "sheet" && sessionCount === 0;
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (authStatus !== "authenticated") return;
    if (!sheetInfo?.ssid || !hasDataLoaded || !Array.isArray(parsedData))
      return;

    // Track first loaded dashboard view once per linked sheet so switching data
    // sources does not suppress onboarding analytics for a new sheet.
    const storageKey = getSheetScopedStorageKey(
      LOCAL_STORAGE_KEYS.HOME_DASHBOARD_FIRST_VIEW_TRACKED,
      sheetInfo?.ssid,
    );
    if (window.localStorage.getItem(storageKey) === "1") return;

    const parsedDataCount = parsedData.length;

    gaTrackHomeDashboardFirstView({
      parsedDataCount,
      dashboardStage,
      starterSheetState,
      sessionCount,
    });
    window.localStorage.setItem(storageKey, "1");
  }, [
    authStatus,
    sheetInfo?.ssid,
    hasDataLoaded,
    parsedData,
    dashboardStage,
    starterSheetState,
    sessionCount,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (authStatus !== "authenticated") return;
    if (!sheetInfo?.ssid || !hasDataLoaded || !Array.isArray(parsedData))
      return;
    if (typeof dashboardStage !== "string" || dashboardStage.length === 0)
      return;

    // Track stage entry once per sheet so we can see users progressing from
    // starter sample -> first real week -> first month -> established.
    const storageKey = getSheetScopedStorageKey(
      LOCAL_STORAGE_KEYS.HOME_DASHBOARD_LAST_TRACKED_STAGE,
      sheetInfo?.ssid,
    );
    const previousDashboardStage = window.localStorage.getItem(storageKey);
    if (previousDashboardStage === dashboardStage) return;

    gaTrackHomeDashboardStageEntered({
      dashboardStage,
      previousDashboardStage,
      starterSheetState,
      sessionCount,
    });
    window.localStorage.setItem(storageKey, dashboardStage);
  }, [
    authStatus,
    sheetInfo?.ssid,
    hasDataLoaded,
    parsedData,
    dashboardStage,
    starterSheetState,
    sessionCount,
  ]);

  // The AI coach links straight to a card (/#the-long-game), but the cards
  // only render once the data arrives, long after the browser looked for the
  // anchor. Scroll to it then, once per page visit.
  const scrolledToCardRef = useRef(false);
  useEffect(() => {
    if (!hasDataLoaded || scrolledToCardRef.current) return;
    const hash = window.location.hash.replace(/^#/, "");
    if (!DASHBOARD_SECTIONS.some(({ id }) => id === hash)) return;
    const card = document.getElementById(hash);
    if (!card) return;
    scrolledToCardRef.current = true;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hasDataLoaded]);

  // No story until there is history worth telling: through setup, the first
  // week and the first month a new lifter's attention belongs on the cards and
  // the log, and every story would be thin ("3 weeks of lifting", every set a
  // PR). It arrives with the early base stage, past FIRST_MONTH_MAX_SESSIONS.
  const headerStory = STORY_STAGES.has(dashboardStage) && (
    <StoryOfTheDay
      isProgressDone={hasDataLoaded}
      dashboardStage={dashboardStage}
    />
  );

  return (
    <DashboardLayout
      hasMonth={!hasDataLoaded || !isGuided}
      hasLongGame={!isBeforeFirstSession}
      greeting={
        session?.user?.name || hasDataLoaded ? (
          <DashboardGreeting
            quip={welcomeQuip}
            firstName={session?.user?.name?.trim().split(/\s+/)[0] ?? null}
            isStoryReady={hasDataLoaded && authStatus !== "loading"}
          >
            {headerStory}
          </DashboardGreeting>
        ) : null
      }
      status={
        dataSource === "sheet" && hasDataLoaded ? (
          <DataSheetStatus
            rawRows={rawRows}
            dataSyncedAt={dataSyncedAt}
            isShowingSavedCopy={isShowingSavedCopy}
            isValidating={isValidating}
            sheetURL={sheetInfo?.url}
            sheetFilename={sheetInfo?.filename}
            mutate={mutate}
          />
        ) : null
      }
    >
      {hasDataLoaded && (
        <>
          {/* Each card sits in an anchor the AI coach can link to. */}
          <div id="the-week-in-iron" className="h-full scroll-mt-24">
            <TheWeekInIronCard
              isGuided={isGuided}
              dashboardStage={dashboardStage}
              dataMaturityStage={dataMaturityStage}
              sessionCount={sessionCount}
            />
          </div>
          {!isGuided && (
            <div id="the-month-in-iron" className="h-full scroll-mt-24">
              <TheMonthInIronCard
                dashboardStage={dashboardStage}
                dataMaturityStage={dataMaturityStage}
                sessionCount={sessionCount}
              />
            </div>
          )}
          {!isBeforeFirstSession && (
            <div id="the-long-game" className="h-full scroll-mt-24">
              <TheLongGameCard
                dashboardStage={dashboardStage}
                dataMaturityStage={dataMaturityStage}
                sessionCount={sessionCount}
              />
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
}

// With no children this also renders before hydration for a returning lifter.
// Keep the header, mobile navigation and card breakpoints in one place.
export function DashboardLayout({
  greeting,
  status,
  hasMonth = true,
  hasLongGame = true,
  children,
}) {
  const pending = !children;
  return (
    <div aria-busy={pending}>
      <div className="relative isolate flex flex-col gap-2 pt-2 pb-3 md:flex-row md:items-center md:justify-between md:gap-8 md:py-5">
        {/* Soften the page artwork behind the story without boxing in the greeting. */}
        <div
          aria-hidden
          className="bg-background/75 pointer-events-none absolute -inset-x-2 -inset-y-1 -z-10 blur-md"
        />
        <div className="flex min-w-0 md:flex-1">
          {greeting ?? (
            <Skeleton className="h-7 w-64 max-w-full animate-none sm:h-8" />
          )}
        </div>
        {(pending || status) && (
          <div className="flex min-h-9 min-w-0 items-center md:max-w-[40%] md:justify-end">
            {status ?? (
              <Skeleton className="h-3 w-56 max-w-full animate-none" />
            )}
          </div>
        )}
      </div>
      {hasLongGame && (
        <nav
          inert={pending}
          aria-label="Jump to training summary"
          className="bg-card/90 mb-3 flex rounded-xl border p-0.5 shadow-xs lg:hidden"
        >
          {DASHBOARD_SECTIONS.filter(
            ({ id }) => hasMonth || id !== "the-month-in-iron",
          ).map(({ id, label, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              className="text-card-foreground hover:bg-muted focus-visible:ring-ring active:bg-muted flex min-h-11 flex-auto items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-colors focus-visible:ring-2"
            >
              <Icon
                aria-hidden="true"
                className="text-muted-foreground size-4"
              />
              {label}
            </a>
          ))}
        </nav>
      )}
      <section
        className={cn(
          "grid grid-cols-1 gap-4 2xl:gap-6",
          hasMonth
            ? "lg:grid-cols-2 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.3fr)] lg:[&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1"
            : hasLongGame
              ? "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
              : "mx-auto max-w-3xl",
        )}
      >
        {pending ? <DashboardCardSkeletons /> : children}
      </section>
    </div>
  );
}
