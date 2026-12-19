/**
 * Long Game card coordinates the dashboard heatmap experience while delegated
 * modules render specific views and build their training activity data.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useLocalStorage } from "usehooks-ts";
import { devLog } from "@/lib/processing-utils";
import {
  gaEvent,
  GA_EVENT_TAGS,
  gaTrackHomeImportNudge,
} from "@/lib/analytics/analytics";
import { MiniFeedbackWidget } from "@/components/feedback";
import { buildCardCopyText } from "@/components/ai-review-actions";
import { TrainingShareButton } from "@/components/log/session-share-dialog";
import { drawLongGameImage } from "@/components/home-dashboard/long-game/long-game-share-image";
import { LiftResultCopyButton } from "@/components/lift-result-copy-button";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import {
  LOCAL_STORAGE_KEYS,
  getSheetScopedStorageKey,
} from "@/lib/localStorage-keys";
import { TrainingHistorySkeleton } from "@/components/home-dashboard/dashboard-loading-panel";
import { useScrollToLatestYear } from "@/hooks/use-scroll-to-latest-year";
import { StreaksLeaderboard } from "@/components/home-dashboard/streaks-leaderboard";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  copyElementImageToClipboard,
  copyYearHeatmapImageFast,
} from "@/components/home-dashboard/long-game/long-game-share-utils";
import { getYearFromYmd } from "@/lib/date-utils";

import {
  findTrainingHistoryDateBounds,
  getTrainingHistoryTitleOptions,
  getVisibleTrainingDateRanges,
} from "@/components/home-dashboard/long-game/long-game-training-activity";
import { ConsistencyGradesRow } from "@/components/home-dashboard/long-game/consistency-grades-row";
import { MemoizedDailyTrainingHeatmap } from "@/components/home-dashboard/long-game/daily-training-heatmap";
import {
  FirstMonthLongGameState,
  LongGameImportNudge,
  LongGameMilestone,
  StarterLongGameState,
} from "@/components/home-dashboard/long-game/long-game-starter-states";
import { getTrainingSpanDays } from "@/lib/home-dashboard/dashboard-stage";
import { getNextLongGameMilestone } from "@/lib/home-dashboard/long-game-milestones";
import { MonthlyTrainingPatternGrid } from "@/components/home-dashboard/long-game/monthly-training-pattern-grid";
import { WeeklyTrainingPatternGrid } from "@/components/home-dashboard/long-game/weekly-training-pattern-grid";
import { processConsistency } from "@/lib/consistency";
import { getGradeAndColor } from "@/lib/consistency-grades";
import {
  buildAiAssistantPromptLink,
  buildLongGameReviewPrompt,
} from "@/lib/ai/review-prompts";

const LONG_GAME_YEAR_LABEL_WIDTH = 48;

/**
 * Main card showing the user's full training history as heatmaps, with PR-weighted color intensity.
 * Supports three view modes — daily (one calendar grid per year), weekly (53-column grid across all
 * years), and monthly (12-column grid across all years) — persisted to localStorage. Also renders
 * consistency grade rings and a share button that previews the rendered card.
 * Reads parsedData from UserLiftingDataProvider; takes no props.
 */
export function TheLongGameCard({
  dashboardStage = "established",
  dataMaturityStage: stageFromParent = null,
  sessionCount: sessionCountFromParent = null,
}) {
  const { parsedData, isLoading, sheetInfo, streakLeaderboard, dataSource } =
    useUserLiftingData();
  const [intervals, setIntervals] = useState(null);
  // The card opens top to bottom: the consistency rings run their wave, then the
  // streak board grows its bars. The rings report when they are done, so nothing
  // here has to guess at their timing.
  const [ringsRevealed, setRingsRevealed] = useState(false);
  const handleRingsRevealed = useCallback(() => setRingsRevealed(true), []);
  const shareRef = useRef(null);
  const dailyHeatmapScrollRef = useRef(null);
  const yearRowRefs = useRef({});
  const yearShareTimerRef = useRef(null);
  // The card's old screenshot share set this to lay itself out for capture.
  // Shares are now drawn on canvas, so the card always renders live; the
  // capture-mode branches below are left for a separate cleanup.
  const isSharing = false;
  const [sharingYear, setSharingYear] = useState(null);
  const [sharedYear, setSharedYear] = useState(null);
  const trackedImportNudgeKeyRef = useRef(null);
  // SSR default = first stage-1 title; randomised client-side once intervals load
  const [cardTitle, setCardTitle] = useState(
    getTrainingHistoryTitleOptions(1)[0],
  );
  const sessionCount = useMemo(() => {
    if (typeof sessionCountFromParent === "number")
      return sessionCountFromParent;
    if (!Array.isArray(parsedData)) return 0;
    const dates = new Set();
    parsedData.forEach((entry) => {
      if (entry?.date) dates.add(entry.date);
    });
    return dates.size;
  }, [parsedData, sessionCountFromParent]);
  const dataMaturityStage = useMemo(() => {
    if (stageFromParent) return stageFromParent;
    if (sessionCount === 0) return "no_sessions";
    if (sessionCount <= 7) return "first_week";
    if (sessionCount <= 20) return "first_month";
    return "mature";
  }, [stageFromParent, sessionCount]);

  // initializeWithValue: false → SSR renders "daily" (default), client hydrates from localStorage on mount
  // Keep the heatmap mode scoped to the linked sheet. A new or switched sheet
  // should start from its own sane default ("daily"), not inherit an old
  // lifter's mature-history preference from another dataset.
  const [viewMode, setViewMode] = useLocalStorage(
    getSheetScopedStorageKey(
      LOCAL_STORAGE_KEYS.HEATMAP_VIEW_MODE,
      sheetInfo?.ssid,
    ),
    "daily",
    { initializeWithValue: false },
  );
  const isFirstWeekIntroState =
    dashboardStage === "starter_sample" || dashboardStage === "first_real_week";
  const isFirstMonthFocusState = dashboardStage === "first_month";
  const milestone = useMemo(
    () =>
      getNextLongGameMilestone({
        dashboardStage,
        sessionCount,
        trainingSpanDays: getTrainingSpanDays(parsedData),
      }),
    [dashboardStage, sessionCount, parsedData],
  );
  const canShareHeatmaps = dashboardStage === "established";
  const showWeeklyToggle =
    (dashboardStage === "early_base" || dashboardStage === "established") &&
    intervals?.length > 2;
  const showMonthlyToggle =
    dashboardStage === "established" && intervals?.length >= 5;
  const showStreaksToggle =
    dashboardStage === "established" &&
    Array.isArray(streakLeaderboard) &&
    streakLeaderboard.length >= 1;
  // Shown from the very first session. Someone six sessions in is the most likely
  // person in the whole funnel to have years of history sitting in another app,
  // and until now this was the one stage where we never made the offer.
  const showImportMergeNudge =
    !isSharing && dataSource !== "import" && dashboardStage !== "established";
  const effectiveViewMode = useMemo(() => {
    if (dashboardStage === "starter_sample") return "daily";
    if (dashboardStage === "first_real_week") return "daily";
    if (dashboardStage === "first_month") return "daily";
    // Fall back to daily when the persisted choice is no longer available
    if (viewMode === "weekly" && !showWeeklyToggle) return "daily";
    if (viewMode === "monthly" && !showMonthlyToggle) return "daily";
    if (viewMode === "streaks" && !showStreaksToggle) return "daily";
    return viewMode;
  }, [
    dashboardStage,
    viewMode,
    showWeeklyToggle,
    showMonthlyToggle,
    showStreaksToggle,
  ]);
  // One consistency pass per dataset, shared by the grade rings and the AI
  // and copy summaries, so switching heatmap views never recomputes it.
  const consistency = useMemo(
    () => (parsedData ? processConsistency(parsedData) : null),
    [parsedData],
  );
  const longGameCopyLines = useMemo(
    () =>
      buildLongGameCopyLines({
        parsedData,
        intervals,
        effectiveViewMode,
        consistency,
        streakLeaderboard,
      }),
    [consistency, effectiveViewMode, intervals, parsedData, streakLeaderboard],
  );
  const longGameAiReviewLink = useMemo(() => {
    if (!longGameCopyLines.length) return null;
    return buildAiAssistantPromptLink(
      buildLongGameReviewPrompt({ summaryLines: longGameCopyLines }),
    );
  }, [longGameCopyLines]);

  // FIXME: I think we have the skills to not need this useEffect anymore
  useEffect(() => {
    if (isLoading) return;
    if (!parsedData || parsedData.length === 0) return;

    // Generate heatmap stuff
    const { startDate: nextStartDate, endDate: nextEndDate } =
      findTrainingHistoryDateBounds(parsedData);
    const intervals = getVisibleTrainingDateRanges({
      startDate: nextStartDate,
      endDate: nextEndDate,
      dashboardStage,
    });

    // devLog(`Heatmaps: setting intervals:`);
    // devLog(intervals);

    setIntervals(intervals); // intervals is the trigger for showing the heatmaps

    // Randomise card title based on training history length (client-side only)
    const titles = getTrainingHistoryTitleOptions(intervals.length);
    setCardTitle(titles[Math.floor(Math.random() * titles.length)]);
  }, [isLoading, parsedData, dashboardStage]);

  useEffect(() => {
    return () => {
      if (yearShareTimerRef.current) {
        clearTimeout(yearShareTimerRef.current);
      }
    };
  }, []);

  useScrollToLatestYear(
    dailyHeatmapScrollRef,
    intervals?.[intervals.length - 1]?.endDate ?? null,
    !!intervals && !isSharing && effectiveViewMode === "daily",
  );

  useEffect(() => {
    if (!showImportMergeNudge) return;
    const trackingKey = `${sheetInfo?.ssid || "no-sheet"}:${dashboardStage}`;
    if (trackedImportNudgeKeyRef.current === trackingKey) return;
    gaTrackHomeImportNudge({
      action: "impression",
      surface: "long_game_card",
      dashboardStage,
      sessionCount,
    });
    trackedImportNudgeKeyRef.current = trackingKey;
  }, [showImportMergeNudge, sheetInfo?.ssid, dashboardStage, sessionCount]);

  // if (!parsedData || parsedData.length === 0) { return null; }

  const handleCopyYearHeatmapImage = useCallback(async (year) => {
    const yearNode = yearRowRefs.current[year];
    if (!yearNode) return;

    const copyYearStart = performance.now();
    setSharingYear(year);
    try {
      const rowRect = yearNode.getBoundingClientRect();
      const heatmap = yearNode.querySelector(".react-calendar-heatmap");
      const heatmapRect = heatmap?.getBoundingClientRect();
      const captureWidth =
        heatmapRect && rowRect
          ? Math.ceil(Math.max(0, heatmapRect.right - rowRect.left))
          : undefined;
      const usedFastPath = await copyYearHeatmapImageFast(yearNode, year);
      if (!usedFastPath) {
        const fallbackStart = performance.now();
        await copyElementImageToClipboard(
          yearNode,
          (element) =>
            element.id === "ignoreCopy" ||
            element.dataset.shareIgnore === "true",
          captureWidth
            ? {
                width: captureWidth,
                height: Math.ceil(rowRect.height),
              }
            : undefined,
        );
        devLog(
          `[heatmap-copy][${year}] fallback html2canvas: ${Math.round(performance.now() - fallbackStart)}ms`,
        );
      }
      devLog(
        `[heatmap-copy][${year}] total copy: ${Math.round(performance.now() - copyYearStart)}ms`,
      );
      setSharedYear(year);
      if (yearShareTimerRef.current) clearTimeout(yearShareTimerRef.current);
      yearShareTimerRef.current = setTimeout(() => {
        setSharedYear(null);
        yearShareTimerRef.current = null;
      }, 1600);
      gaEvent(GA_EVENT_TAGS.HEATMAP_SHARE_CLIPBOARD, {
        page: "/lift-explorer",
        scope: "daily_year",
        year,
      });
    } catch (error) {
      console.error(`Error in copying ${year} heatmap: `, error);
    } finally {
      setSharingYear(null);
    }
  }, []);

  if (!intervals && !isFirstWeekIntroState) return <TrainingHistorySkeleton />;

  return (
    <div className="relative h-full">
      <Card
        ref={shareRef}
        className="flex h-full flex-col rounded-2xl"
        // Keep copy output stable across themes: capture mode is driven by a
        // single CSS contract in globals.css (`[data-capture="light"]`).
        data-capture={isSharing ? "light" : undefined}
        style={
          isSharing
            ? {
                maxWidth: "800px",
                width: "100%",
              }
            : undefined
        }
      >
        <CardHeader
          data-share-section="header"
          className="from-chart-3/10 rounded-t-[inherit] bg-linear-to-b to-transparent px-4 py-5 2xl:px-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <CardTitle className="text-xl leading-tight min-[1650px]:text-2xl">
                <span data-share-title="true">
                  {isFirstWeekIntroState
                    ? "The Long Game Starts Here"
                    : cardTitle}
                </span>
              </CardTitle>
              {isFirstWeekIntroState ? (
                <CardDescription>
                  {/* getDashboardStage guarantees no_sessions implies starter_sample,
                    so the zero-session copy has to live inside this branch — as its
                    own case further down it was unreachable. */}
                  <span data-share-description="true">
                    {sessionCount === 0
                      ? "Your heatmap lights up the moment you log your first session."
                      : "Every training day adds another square to your map."}
                  </span>
                </CardDescription>
              ) : (
                intervals && (
                  <CardDescription>
                    <span data-share-description="true">
                      {/* Only first_month and up reach here; the two intro stages are
                        handled by the branch above. */}
                      {dataMaturityStage !== "mature" &&
                        "Your journey has begun. "}
                      {dashboardStage === "first_month"
                        ? "A close-up of your first months of training."
                        : `Your strength journey from ${getYearFromYmd(intervals[0].startDate)} - ${getYearFromYmd(
                            intervals[intervals.length - 1].endDate,
                          )}.`}
                    </span>
                  </CardDescription>
                )
              )}
            </div>
            {canShareHeatmaps && (
              <div className="flex shrink-0 items-center gap-2">
                <TrainingShareButton
                  compact
                  title="Share the long game"
                  description="Full Log holds every number, ready for an AI review."
                  aiReviewLink={longGameAiReviewLink}
                  surface="long-game"
                  getPreview={() =>
                    buildLongGameShare({
                      parsedData,
                      title: cardTitle,
                      consistency,
                      streakLeaderboard,
                      // The view on screen, already narrowed to what this
                      // athlete's history unlocks.
                      view: effectiveViewMode,
                      details: buildCardCopyText({
                        title: cardTitle,
                        subtitle: "Long-term training consistency and history",
                        lines: longGameCopyLines,
                      }),
                    })
                  }
                />
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex-1 px-4 2xl:px-6">
          {isFirstWeekIntroState && (
            <StarterLongGameState
              parsedData={parsedData}
              sessionCount={sessionCount}
              milestone={milestone}
              dashboardStage={dashboardStage}
            />
          )}
          {intervals && !isFirstWeekIntroState && (
            <>
              {/* Consistency grade rings — always included in capture output.
                  Shown from the first-month stage: a week of training is enough to
                  earn a real Week grade, and processConsistency only returns the
                  windows a lifter actually has history for. Withheld before that,
                  where an 8-day window mostly predates the first session. */}
              <>
                <div className="mb-3" data-share-section="consistency">
                  {isSharing ? (
                    <div className="flex w-full items-start">
                      <div
                        className="shrink-0"
                        style={{ width: LONG_GAME_YEAR_LABEL_WIDTH }}
                      />
                      <div className="min-w-0 flex-1">
                        <ConsistencyGradesRow
                          consistency={consistency}
                          isVisible={!!intervals}
                          isCaptureMode={isSharing}
                          onRevealComplete={handleRingsRevealed}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-center">
                      <ConsistencyGradesRow
                        consistency={consistency}
                        isVisible={!!intervals}
                        isCaptureMode={isSharing}
                        onRevealComplete={handleRingsRevealed}
                      />
                    </div>
                  )}
                </div>
                {!isSharing && <hr className="border-border/60 mb-2" />}
              </>
              {/* View selector — right-justified, anchored just above the heatmap grid */}
              {!isSharing &&
                !isFirstMonthFocusState &&
                (showWeeklyToggle ||
                  showMonthlyToggle ||
                  showStreaksToggle) && (
                  <div className="mb-2 flex justify-end">
                    <div className="border-border/40 flex flex-row rounded-sm border p-px text-[10px]">
                      {[
                        { key: "daily", label: "Daily" },
                        ...(showWeeklyToggle
                          ? [{ key: "weekly", label: "Weekly" }]
                          : []),
                        ...(showMonthlyToggle
                          ? [{ key: "monthly", label: "Monthly" }]
                          : []),
                        ...(showStreaksToggle
                          ? [{ key: "streaks", label: "Streaks" }]
                          : []),
                      ].map(({ key, label }) => (
                        <button
                          key={key}
                          className={`rounded-sm px-1.5 py-px transition-colors ${
                            effectiveViewMode === key
                              ? "bg-muted text-foreground/90 font-medium"
                              : "text-muted-foreground/40 hover:text-muted-foreground/70"
                          }`}
                          onClick={() => setViewMode(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              {isFirstMonthFocusState && (
                <FirstMonthLongGameState
                  parsedData={parsedData}
                  sessionCount={sessionCount}
                  milestone={milestone}
                  dashboardStage={dashboardStage}
                />
              )}
              {!isFirstMonthFocusState && effectiveViewMode === "daily" && (
                <div
                  ref={dailyHeatmapScrollRef}
                  className={
                    isSharing
                      ? ""
                      : dashboardStage === "starter_sample" ||
                          dashboardStage === "first_real_week" ||
                          dashboardStage === "first_month"
                        ? ""
                        : "max-h-[39vh] overflow-y-auto pr-1"
                  }
                >
                  <div className="flex flex-col gap-2">
                    {intervals.map((interval, index) => {
                      // Read the year from the string: new Date("2026-01-01") is UTC
                      // midnight, which is still 2025 for lifters west of Greenwich.
                      const year = getYearFromYmd(interval.startDate);
                      const isCurrentYear = year === new Date().getFullYear();
                      return (
                        <div
                          key={`${index}-heatmap`}
                          ref={(node) => {
                            if (node) yearRowRefs.current[year] = node;
                            else delete yearRowRefs.current[year];
                          }}
                          className={`group relative flex w-full items-start px-1 py-1 ${
                            isCurrentYear ? "" : "opacity-80"
                          }`}
                        >
                          <div
                            className="shrink-0 pt-1 pr-3 text-right text-xs lg:text-sm"
                            style={{ width: LONG_GAME_YEAR_LABEL_WIDTH }}
                          >
                            <div className="flex flex-col items-end gap-1">
                              <span
                                data-year-label="true"
                                className={
                                  isCurrentYear
                                    ? "text-foreground text-[13px] font-semibold tabular-nums lg:text-sm"
                                    : "text-muted-foreground/70 tabular-nums"
                                }
                              >
                                {year}
                              </span>
                              {isCurrentYear &&
                                !isSharing &&
                                !interval?.label && (
                                  <span className="text-muted-foreground/60 text-[9px] leading-none">
                                    now
                                  </span>
                                )}
                              {interval?.label && !isSharing && (
                                <span className="text-muted-foreground/60 max-w-[4.5rem] text-right text-[9px] leading-none">
                                  {interval.label}
                                </span>
                              )}
                              {!isSharing &&
                                canShareHeatmaps &&
                                intervals.length > 1 && (
                                  <LiftResultCopyButton
                                    label={`Copy ${year} heatmap`}
                                    tooltip={`Copy ${year} heatmap`}
                                    onCopy={() =>
                                      handleCopyYearHeatmapImage(year)
                                    }
                                    isLoading={sharingYear === year}
                                    isSuccess={sharedYear === year}
                                    disabled={sharingYear === year}
                                    data-share-ignore="true"
                                    className="text-muted-foreground/50 hover:text-foreground h-6 w-6"
                                  />
                                )}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <MemoizedDailyTrainingHeatmap
                              parsedData={parsedData}
                              startDate={interval.startDate}
                              endDate={interval.endDate}
                              isSharing={isSharing}
                              showMonthLabels={!interval?.isFocused}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {!isFirstMonthFocusState && effectiveViewMode === "weekly" && (
                <WeeklyTrainingPatternGrid
                  parsedData={parsedData}
                  startYear={getYearFromYmd(intervals[0].startDate)}
                  endYear={getYearFromYmd(
                    intervals[intervals.length - 1].endDate,
                  )}
                  isSharing={isSharing}
                />
              )}
              {!isFirstMonthFocusState && effectiveViewMode === "monthly" && (
                <MonthlyTrainingPatternGrid
                  parsedData={parsedData}
                  startYear={getYearFromYmd(intervals[0].startDate)}
                  endYear={getYearFromYmd(
                    intervals[intervals.length - 1].endDate,
                  )}
                  isSharing={isSharing}
                />
              )}
              {!isFirstMonthFocusState &&
                effectiveViewMode === "streaks" &&
                showStreaksToggle && (
                  <StreaksLeaderboard
                    streaks={streakLeaderboard}
                    firstSessionDate={parsedData?.[0]?.date ?? null}
                    isSharing={isSharing}
                    canStart={ringsRevealed}
                  />
                )}
              {/* Capture-only signature keeps shared dashboard images branded
                  without competing with the training history itself. */}
              {isSharing && (
                <div
                  className="mt-6 flex items-center justify-center border-t pt-4"
                  data-share-section="branding"
                >
                  <p className="text-muted-foreground text-xs font-medium tracking-wide italic">
                    strengthjourneys.xyz
                  </p>
                </div>
              )}
            </>
          )}
        </CardContent>
        {(showImportMergeNudge || (intervals && !isFirstWeekIntroState)) && (
          <CardFooter id="ignoreCopy">
            <div className="flex w-full flex-col gap-2">
              {!isSharing &&
                !isFirstWeekIntroState &&
                !isFirstMonthFocusState && (
                  <LongGameMilestone
                    milestone={milestone}
                    dashboardStage={dashboardStage}
                    sessionCount={sessionCount}
                  />
                )}
              {showImportMergeNudge && (
                <LongGameImportNudge
                  dashboardStage={dashboardStage}
                  sessionCount={sessionCount}
                />
              )}
              {dashboardStage === "established" && (
                <MiniFeedbackWidget
                  contextId="heatmap_card"
                  page="/lift-explorer"
                  analyticsExtra={{ context: "activity_heatmaps_card" }}
                />
              )}
            </div>
          </CardFooter>
        )}
      </Card>
      {/* Cover the visible card during capture so the layout swap (light
          theme, hidden selector, branding footer, streaks heading, etc.)
          doesn't flash on screen. The overlay is a sibling, not a child of
          shareRef, so html2canvas does not include it in the snapshot. */}
      {isSharing && (
        <div className="bg-card/95 absolute inset-0 z-10 flex items-center justify-center rounded-xl backdrop-blur-sm">
          <div className="text-muted-foreground flex items-center gap-2 text-sm">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            <span>Generating image…</span>
          </div>
        </div>
      )}
    </div>
  );
}

function buildLongGameCopyLines({
  parsedData,
  intervals,
  effectiveViewMode,
  consistency,
  streakLeaderboard,
}) {
  if (!Array.isArray(parsedData) || parsedData.length === 0) return [];

  const trainingDates = [...new Set(parsedData.map((entry) => entry.date))];
  const startDate = trainingDates[0];
  const endDate = trainingDates[trainingDates.length - 1];
  const lines = [
    `history_range=${startDate}..${endDate}`,
    `training_days=${trainingDates.length}`,
    `heatmap_view=${effectiveViewMode}`,
    `calendar_years=${intervals?.length ?? 0}`,
  ];

  if (consistency?.length) {
    lines.push("consistency_windows:");
    lines.push(
      ...consistency.map((window) => {
        const grade = getGradeAndColor(window.percentage)?.grade || "n/a";
        return `${window.label}: grade ${grade}, ${window.percentage}% (${window.actualWorkouts}/${window.targetWorkouts} sessions, ${window.sessionsPerWeek}/week; target ${window.targetSessionsPerWeek}/week)${window.rollingNote ? `; ${window.rollingNote}` : ""}`;
      }),
    );
  }

  if (Array.isArray(streakLeaderboard)) {
    lines.push(`qualifying_streaks=${streakLeaderboard.length}`);
    const longestStreak = streakLeaderboard.reduce(
      (longest, streak) =>
        !longest || streak.weeks > longest.weeks ? streak : longest,
      null,
    );
    if (longestStreak) {
      lines.push(
        `longest_streak=${longestStreak.weeks} weeks (${longestStreak.startWeek}..${longestStreak.endWeek})`,
      );
    }
    const activeStreak = streakLeaderboard.find((streak) => streak.isActive);
    if (activeStreak) {
      lines.push(
        `active_streak=${activeStreak.weeks} weeks (${activeStreak.startWeek}..${activeStreak.endWeek})`,
      );
    }
    if (streakLeaderboard.length > 0) {
      lines.push("recent_streaks:");
      lines.push(
        ...streakLeaderboard
          .slice(-3)
          .reverse()
          .map(
            (streak) =>
              `${streak.startWeek}..${streak.endWeek}: ${streak.weeks} weeks, ${streak.weekCounts.join(",")} sessions per week${streak.tonnage ? `, tonnage ${Math.round(streak.tonnage)}` : ""}`,
          ),
      );
    }
  }

  lines.push(
    "heatmap_semantics=Daily shows distinct training days; Weekly shows sessions per calendar week capped at 3+; Monthly shows active training weeks and their session breakdown.",
  );
  return lines;
}

/** The long game's Text, Image and Full Log share. */
function buildLongGameShare({
  parsedData,
  title,
  consistency,
  streakLeaderboard,
  view,
  details,
}) {
  const dates = [...new Set(parsedData.map((entry) => entry.date))].sort();
  const firstYear = dates[0].slice(0, 4);
  const lastYear = dates.at(-1).slice(0, 4);
  const years = Number(lastYear) - Number(firstYear) + 1;
  const streaks = Array.isArray(streakLeaderboard) ? streakLeaderboard : [];
  const longestStreak = streaks.reduce(
    (longest, streak) => Math.max(longest, streak.weeks ?? 0),
    0,
  );
  const activeStreak = streaks.find((streak) => streak.isActive)?.weeks ?? 0;
  const windows = consistency ?? [];
  const range = firstYear === lastYear ? lastYear : `${firstYear}–${lastYear}`;
  const social = [
    `🏋️ My long game · ${range}`,
    `${dates.length.toLocaleString()} training days across ${years} ${years === 1 ? "year" : "years"}`,
    longestStreak >= 3 && `🏆 Longest streak: ${longestStreak} weeks`,
    activeStreak >= 3 && `🔥 ${activeStreak}-week streak and counting`,
    ...(windows.length
      ? [
          "",
          "Consistency",
          ...windows.map(
            (window) =>
              `${window.label}: ${getGradeAndColor(window.percentage)?.grade ?? ""}`,
          ),
        ]
      : []),
    "",
    "strengthjourneys.xyz",
  ]
    .filter((line) => line !== false)
    .join("\n");
  const today = new Date();
  const todayStr = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  return {
    details,
    social,
    image: {
      toggles: [],
      name: `long-game-${view}-${lastYear}`,
      alt: `${title}: ${dates.length} training days since ${firstYear}`,
      draw: (canvas, { square }) =>
        drawLongGameImage(canvas, {
          square,
          title,
          dates,
          consistency: windows,
          longestStreak,
          activeStreak,
          today: todayStr,
          view,
          streaks,
        }),
    },
  };
}
