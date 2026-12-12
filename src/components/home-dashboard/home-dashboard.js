import { useState, useEffect, useMemo, useRef } from "react";
import { CalendarDays, CalendarRange, TrendingUp } from "lucide-react";
import { useSession } from "next-auth/react";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { StoryOfTheDay } from "@/components/home-dashboard/story-of-the-day-line";
import { DashboardGreeting } from "@/components/home-dashboard/dashboard-greeting";
import {
  DashboardHeaderStatus,
  DataSheetStatus,
  RowProcessingIndicator,
} from "@/components/home-dashboard/row-processing-indicator";
import { DashboardLoadingPanel } from "@/components/home-dashboard/dashboard-loading-panel";
import { TheWeekInIronCard } from "@/components/home-dashboard/the-week-in-iron-card";
import { TheMonthInIronCard } from "@/components/home-dashboard/the-month-in-iron-card";
import { TheLongGameCard } from "@/components/home-dashboard/the-long-game-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  gaTrackHomeDashboardFirstView,
  gaTrackHomeDashboardStageEntered,
} from "@/lib/analytics/analytics";
import {
  LOCAL_STORAGE_KEYS,
  getSheetScopedStorageKey,
} from "@/lib/localStorage-keys";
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
    mutate,
    dataSource,
  } = useUserLiftingData();
  const [isProgressDone, setIsProgressDone] = useState(false);
  // The cards wait on the data, not on the header's row count animation. That animation used to
  // gate them too, holding parsed data back for 1.2s; now it rolls on while the cards arrive.
  const hasDataLoaded =
    isOwnData(dataSource) &&
    Array.isArray(parsedData) &&
    (dataSource === "import" || rawRows !== null);
  const previewEntryCount = useMemo(
    () => (Array.isArray(parsedData) ? parsedData.length : null),
    [parsedData],
  );
  // Each sheet's last row count, remembered on this device so the header's odometer has a
  // number to roll towards during the next read. Read once per sheet: the fresh count saved
  // below must not restart a roll that is already under way.
  const sheetSsid = sheetInfo?.ssid ?? null;
  const expectedRowCount = useMemo(() => {
    if (typeof window === "undefined" || !sheetSsid) return null;
    try {
      const stored = Number(
        window.localStorage.getItem(
          getSheetScopedStorageKey(
            LOCAL_STORAGE_KEYS.HOME_DASHBOARD_LAST_ROW_COUNT,
            sheetSsid,
          ),
        ),
      );
      return stored > 0 ? stored : null;
    } catch {
      return null;
    }
  }, [sheetSsid]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (dataSource === "import" || !sheetSsid || rawRows === null) return;
    try {
      window.localStorage.setItem(
        getSheetScopedStorageKey(
          LOCAL_STORAGE_KEYS.HOME_DASHBOARD_LAST_ROW_COUNT,
          sheetSsid,
        ),
        String(rawRows),
      );
    } catch {
      // Storage can be full or blocked. The pill then creeps without a number, which is fine.
    }
  }, [dataSource, sheetSsid, rawRows]);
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
    <div>
      {isOwnData(dataSource) && (
        <div className="relative mb-4 text-xl 2xl:mb-6">
          {/* Greeting and story of the day share one row from lg. At 2xl the status
              joins that row in the right fifth; below that it stacks. The status slot holds the load
              indicator first and the synced-sheet line afterwards, so hydration never
              pushes the dashboard down and back up. */}
          <div className="flex flex-col items-center gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between 2xl:gap-8">
            <div className="flex w-full min-w-0 justify-center 2xl:w-auto 2xl:flex-1 2xl:justify-start">
              {/* Always through the greeting, which owns the story's delayed
                  reveal. Rendering the story bare while the session was still
                  loading let cached sheet data show it at once. The countdown
                  waits for the session to settle too. */}
              <DashboardGreeting
                quip={welcomeQuip}
                firstName={session?.user?.name?.split(" ")[0] ?? null}
                isStoryReady={hasDataLoaded && authStatus !== "loading"}
              >
                {headerStory}
              </DashboardGreeting>
            </div>
            <div className="w-full 2xl:w-1/5 2xl:min-w-fit">
              <DashboardHeaderStatus
                isProgressDone={isProgressDone}
                indicator={
                  <RowProcessingIndicator
                    mode={dataSource === "import" ? "preview" : "sheet"}
                    count={
                      dataSource === "import" ? previewEntryCount : rawRows
                    }
                    expectedCount={
                      dataSource === "import" ? null : expectedRowCount
                    }
                    isProgressDone={isProgressDone}
                    setIsProgressDone={setIsProgressDone}
                  />
                }
                status={
                  dataSource === "import" ? null : (
                    <DataSheetStatus
                      rawRows={rawRows}
                      parsedData={parsedData}
                      dataSyncedAt={dataSyncedAt}
                      isValidating={isValidating}
                      sheetURL={sheetInfo?.url}
                      sheetFilename={sheetInfo?.filename}
                      mutate={mutate}
                    />
                  )
                }
              />
            </div>
          </div>
        </div>
      )}
      {isOwnData(dataSource) && !hasDataLoaded && (
        <>
          <DashboardLoadingPanel
            className="lg:hidden"
            mode={dataSource === "import" ? "preview" : "sheet"}
            sheetFilename={sheetInfo?.filename}
          />
          <HomeDashboardCardsSkeleton />
        </>
      )}
      {isOwnData(dataSource) && hasDataLoaded && (
        <>
          <nav
            aria-label="Jump to training summary"
            className="bg-card mb-4 flex rounded-2xl border p-1 shadow-sm lg:hidden"
          >
            {DASHBOARD_SECTIONS.map(({ id, label, icon: Icon }) => (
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
          <section className="grid grid-cols-1 gap-6 lg:mt-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.3fr)] lg:[&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1">
            {/* Three headline cards intentionally begin with "The" and widen chronology:
                The Week in Iron -> The Month in Iron -> The Long Game. The columns widen
                with it: the Long Game holds grades, streak bars and heatmaps, so it gets
                the most room (the full row at two columns, the widest column at three).
                Together they make the app experience feel badass and motivating, like chapters in an ongoing strength story. */}
            {/* Each card sits in an anchor the AI coach can link to. */}
            <div id="the-week-in-iron" className="h-full scroll-mt-24">
              <TheWeekInIronCard
                dashboardStage={dashboardStage}
                dataMaturityStage={dataMaturityStage}
                sessionCount={sessionCount}
              />
            </div>
            <div id="the-month-in-iron" className="h-full scroll-mt-24">
              <TheMonthInIronCard
                dashboardStage={dashboardStage}
                dataMaturityStage={dataMaturityStage}
                sessionCount={sessionCount}
              />
            </div>
            <div id="the-long-game" className="h-full scroll-mt-24">
              <TheLongGameCard
                dashboardStage={dashboardStage}
                dataMaturityStage={dataMaturityStage}
                sessionCount={sessionCount}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// One entry per headline card: The Week in Iron, The Month in Iron, The Long Game. At three
// columns the grid stretches them level, so these shapes only show themselves at two columns,
// where The Long Game wraps onto a full-width row of its own. Below lg the dashboard shows DashboardLoadingPanel instead.
const HOME_CARD_SKELETON_SHAPES = [
  {
    minHeight: "min-h-[42rem]",
    hasHeaderActions: true,
    blocks: [
      "h-10 w-full rounded-lg",
      "h-10 w-full rounded-lg",
      "h-10 w-11/12 rounded-lg",
      "h-36 w-full rounded-xl",
      "h-20 w-full rounded-xl",
    ],
  },
  {
    minHeight: "min-h-[34rem]",
    hasHeaderActions: true,
    blocks: [
      "h-10 w-full rounded-lg",
      "h-36 w-full rounded-xl",
      "h-20 w-full rounded-xl",
      "h-10 w-11/12 rounded-lg",
    ],
  },
  // The Long Game is a fixed-height chart with no header actions, so it sits shorter.
  {
    minHeight: "min-h-[22rem]",
    hasHeaderActions: false,
    blocks: ["h-64 w-full rounded-xl"],
  },
];

function HomeDashboardCardsSkeleton() {
  return (
    <section className="mt-4 hidden gap-6 lg:grid lg:grid-cols-2 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.3fr)] lg:[&>*:last-child]:col-span-2 xl:[&>*:last-child]:col-span-1">
      {HOME_CARD_SKELETON_SHAPES.map((shape, index) => (
        // Built from the same Card primitives as the real cards, so the swap only changes the
        // contents: radius, border, shadow and theme treatment all carry over untouched.
        <Card
          key={`home-dashboard-card-skeleton-${index}`}
          className={`flex h-full flex-1 flex-col ${shape.minHeight}`}
        >
          <CardHeader className={shape.hasHeaderActions ? "pb-3" : undefined}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                {/* Matches CardTitle (text-2xl, leading-none) then CardDescription. */}
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-5 w-52" />
              </div>
              {/* Week and Month carry an AI review link and two icon buttons up here. */}
              {shape.hasHeaderActions && (
                <div className="flex shrink-0 items-center gap-2">
                  <Skeleton className="h-8 w-24 rounded-md" />
                  <Skeleton className="h-8 w-8 rounded-md" />
                  <Skeleton className="h-8 w-8 rounded-md" />
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col space-y-4">
            {shape.blocks.map((block, blockIndex) => (
              <Skeleton key={`${index}-${blockIndex}`} className={block} />
            ))}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
