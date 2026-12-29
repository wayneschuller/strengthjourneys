/**
 * Weekly dashboard recap card.
 * Keep the empty-state CTA tailored to the user's setup state so the logging
 * pitch stays clear before the full logging workflow is available.
 */
import { Children, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { format } from "date-fns";
import { motion } from "motion/react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  PartyPopper,
  Plus,
  TrendingUp,
  TrendingDown,
} from "lucide-react";
import { useSession } from "next-auth/react";
import { BIG_FOUR_LIFTS } from "@/lib/lifts/lift-registry";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import { getConsecutiveWorkoutGroups } from "@/components/home-dashboard/session-exercise-block";
import { LongGameImportNudge } from "@/components/home-dashboard/long-game/long-game-starter-states";
import {
  FirstSessionCard,
  GuidedSessionDone,
  GuidedStartBasics,
} from "@/components/home-dashboard/guided-start-cards";
import { DemoModeBadge } from "@/components/demo-mode-badge";
import { WeighInNudge } from "@/components/home-dashboard/weigh-in-nudge";
import {
  AiReviewActions,
  buildCardCopyText,
} from "@/components/ai-review-actions";
import { TrainingShareButton } from "@/components/log/session-share-dialog";
import {
  buildSessionCopyText,
  orderBigFourFirst,
  sessionHighlights,
  socialSessionText,
} from "@/components/log/session-copy-text";
import {
  computeLogHighlights,
  useLogHighlightContext,
} from "@/components/log/use-log-highlights";
import { getSessionRankings } from "@/lib/log-session-selectors";
import { getSheetSessionNotes } from "@/lib/import/parsers/strength-journeys-parser";
import { getSessionTopSets } from "@/lib/session-highlights";
import { GOOGLE_SHEETS_ICON_URL } from "@/lib/sheet/google-sheets-icon";
import { calculateStreakFromDates } from "@/lib/home-dashboard/inspiration-card-metrics";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import { PENDING_SHEET_ACTIONS } from "@/lib/sheet/pending-sheet-action";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { BIG_FOUR_LIFT_TYPES, getDisplayWeight } from "@/lib/processing-utils";
import { getLiftArtwork, LiftArtworkImage } from "@/components/lift-artwork";
import {
  BigFourNextUp,
  CoachNextSessionPlan,
  CoachPlanStatus,
  useNextLiftPlan,
  useRulesLiftPlan,
} from "@/components/log/big-four-next-up";
import { useCoachNextSession } from "@/hooks/use-coach-plan";
import { AiIntroNotice } from "@/components/ai-assistant/coach-sharing-button";
import { getSuggestedNextSession } from "@/lib/next-session";
import {
  formatDateToYmdLocal,
  addDaysFromStr,
  subtractDaysFromStr,
  getWeekKeyFromDateStr,
} from "@/lib/date-utils";
import {
  buildAiAssistantPromptLink,
  buildWeeklyReviewPrompt,
} from "@/lib/ai/review-prompts";
import { SessionCommentary } from "@/components/session-commentary";
import { pickVariant } from "@/lib/copy-variants";
import { describeGuidedPlan, liftInSentence } from "@/lib/guided-start";
import { cn } from "@/lib/utils";
import { isRememberedBest } from "@/lib/remembered-bests";
import { formatTonnage } from "@/lib/format-utils";

// ─── Day labels (Mon–Sun) ──────────────────────────────────────────────────

const BIG_FOUR_STARTERS = [
  { liftType: "Back Squat", icon: getLiftArtwork("Back Squat") },
  { liftType: "Bench Press", icon: getLiftArtwork("Bench Press") },
  { liftType: "Deadlift", icon: getLiftArtwork("Deadlift") },
  { liftType: "Strict Press", icon: getLiftArtwork("Strict Press") },
];

// Someone on their first week may not yet know which lift is which. The
// canonical one-liners already exist for the homepage, so the starter tiles
// borrow them rather than inventing a second description of the same lift.
const BIG_FOUR_DESCRIPTIONS = Object.fromEntries(
  BIG_FOUR_LIFTS.map(({ liftType, homepageDescription }) => [
    liftType,
    homepageDescription,
  ]),
);

// Shown for historical weeks with 3+ sessions — sober, pro-consistency tone
const CONSISTENCY_PHRASES = [
  "Another week in the bank.",
  "Consistency compounds.",
  "Three sessions. That's the standard.",
  "Showed up and did the work.",
  "Week handled.",
  "The reps don't lie.",
  "Discipline over motivation.",
  "Brick by brick.",
  "You kept the streak alive.",
  "Punched the clock, moved the weight.",
  "No drama. Just training.",
  "Solid week. Solid lifter.",
  "The work speaks for itself.",
  "Built different, one week at a time.",
  "Put the time in. That's what counts.",
  "Quiet consistency. Loud results.",
  "Another seven days of doing the thing.",
  "The bar was there. You showed up.",
  "This is what progress looks like.",
  "Week after week. That's the whole secret.",
];

// The current week's "Week won" banner. Picked by the week's Monday, so it
// holds still all week and changes the next.
const WEEK_WON_LINES = [
  "Another week of barbell lifting for life.",
  "That is what consistency looks like.",
  "The streak gets another week.",
  "Anything else this week is a bonus.",
  "Three sessions is the whole game. Done.",
  "This one goes in the bank.",
];

const LOGGING_FEATURES_BLURB =
  "smart warm-up suggestions, live strength ratings as you lift, session pulse stats, and form cues in the log";

// ─── Week boundary helpers ─────────────────────────────────────────────────

function getWeekBoundaries(weekOffset = 0) {
  const today = new Date();
  const todayStr = formatDateToYmdLocal(today);
  const dow = today.getDay(); // 0=Sun … 6=Sat
  const daysBackToMonday = (dow + 6) % 7;
  const mondayStr = subtractDaysFromStr(
    todayStr,
    daysBackToMonday + weekOffset * 7,
  );
  const sundayStr = addDaysFromStr(mondayStr, 6);
  const isCurrentWeek = weekOffset === 0;

  // The effective end for the current week is today; for past weeks, it's Sunday
  const effectiveEnd = isCurrentWeek ? todayStr : sundayStr;

  // Previous week boundaries for comparison
  const prevMondayStr = subtractDaysFromStr(mondayStr, 7);
  const prevSundayStr = subtractDaysFromStr(mondayStr, 1);
  // For same-day comparison in current week: how many days into the week are we?
  const dayIndex = isCurrentWeek ? daysBackToMonday : 6; // 0=Mon … 6=Sun
  const prevSameDayStr = addDaysFromStr(prevMondayStr, dayIndex);

  return {
    mondayStr,
    sundayStr,
    effectiveEnd,
    prevMondayStr,
    prevSundayStr,
    prevSameDayStr,
    dayIndex,
    isCurrentWeek,
    todayStr,
  };
}

function getWeekCardTitle(boundaries) {
  if (boundaries.isCurrentWeek) return "The Week in Iron";
  const d = new Date(boundaries.mondayStr + "T00:00:00");
  const currentYear = new Date().getFullYear();
  if (d.getFullYear() === currentYear) {
    return `${format(d, "MMM d")} Week`;
  }
  return `${format(d, "MMM d, yyyy")} Week`;
}

function getWeekSubtitle(boundaries) {
  const mon = new Date(boundaries.mondayStr + "T00:00:00");
  const sun = new Date(boundaries.sundayStr + "T00:00:00");
  const sameMonth = mon.getMonth() === sun.getMonth();
  if (sameMonth) {
    return `${format(mon, "MMM d")} – ${format(sun, "d")}`;
  }
  return `${format(mon, "MMM d")} – ${format(sun, "MMM d")}`;
}

function getMaxWeekOffsetFromData(parsedData) {
  if (!Array.isArray(parsedData) || parsedData.length === 0) return 0;
  let earliest = null;
  for (const entry of parsedData) {
    if (!entry) continue;
    if (!earliest || entry.date < earliest) earliest = entry.date;
  }
  if (!earliest) return 0;
  const todayStr = formatDateToYmdLocal(new Date());
  const todayDate = new Date(todayStr + "T00:00:00");
  const earliestDate = new Date(earliest + "T00:00:00");
  const diffDays = Math.floor(
    (todayDate - earliestDate) / (1000 * 60 * 60 * 24),
  );
  return Math.max(0, Math.floor(diffDays / 7));
}

// ─── Weekly stats computation ──────────────────────────────────────────────

function computeWeeklyStats(parsedData, boundaries) {
  const nativeUnit = parsedData[0]?.unitType ?? "lb";

  let currentTonnage = 0;
  let prevTonnage = 0;
  let prevTonnageSameDay = 0;
  const currentDates = new Set();
  const prevDates = new Set();
  const prevDatesSameDay = new Set();
  let currentSets = 0;
  let prevSets = 0;
  let currentPRs = 0;
  // Per-day tracking for the dot grid
  const dayDates = Array.from({ length: 7 }, () => new Set());
  // Per-lift-type tracking
  const liftTypes = new Set();
  const liftTypeSets = {};

  for (const entry of parsedData) {
    if ((entry.reps ?? 0) < 1) continue;

    const { date, liftType } = entry;
    const tonnage =
      entry.unitType === nativeUnit
        ? (entry.weight ?? 0) * (entry.reps ?? 0)
        : 0;

    const inCurrent =
      date >= boundaries.mondayStr && date <= boundaries.effectiveEnd;
    const inPrev =
      date >= boundaries.prevMondayStr && date <= boundaries.prevSundayStr;

    if (inCurrent) {
      currentTonnage += tonnage;
      currentDates.add(date);
      currentSets++;
      liftTypes.add(liftType);
      liftTypeSets[liftType] = (liftTypeSets[liftType] ?? 0) + 1;
      if (entry.isHistoricalPR) currentPRs++;

      // Map date to day-of-week index (0=Mon)
      const d = new Date(date + "T00:00:00");
      const dow = d.getDay(); // 0=Sun
      const dayIdx = (dow + 6) % 7; // 0=Mon
      dayDates[dayIdx].add(date);
    } else if (inPrev) {
      prevTonnage += tonnage;
      prevDates.add(date);
      prevSets++;
      if (date <= boundaries.prevSameDayStr) {
        prevTonnageSameDay += tonnage;
        prevDatesSameDay.add(date);
      }
    }
  }

  return {
    tonnage: {
      current: currentTonnage,
      prev: prevTonnage,
      prevSameDay: prevTonnageSameDay,
    },
    sessions: {
      current: currentDates.size,
      prev: prevDates.size,
      prevSameDay: prevDatesSameDay.size,
    },
    sets: { current: currentSets, prev: prevSets },
    prs: currentPRs,
    dayActivity: dayDates.map((s) => s.size > 0),
    liftTypes: [...liftTypes].sort(),
    liftTypeSets,
    nativeUnit,
  };
}

function getWeeklySessionRows(parsedData, boundaries, isMetric) {
  if (!Array.isArray(parsedData) || parsedData.length === 0) return [];

  const sessionsByDate = new Map();

  // Commentary uses every attempt, just like the charts. Only completed
  // sets count towards the weekly list and its lift summaries.
  for (const entry of parsedData) {
    if (
      !entry ||
      entry.date < boundaries.mondayStr ||
      entry.date > boundaries.effectiveEnd
    )
      continue;
    if (!sessionsByDate.has(entry.date)) sessionsByDate.set(entry.date, []);
    sessionsByDate.get(entry.date).push(entry);
  }

  const rows = [];
  for (const [date, entries] of sessionsByDate) {
    const completed = entries.filter((entry) => entry.reps >= 1);
    if (!completed.length) continue;
    rows.push({
      date,
      entries,
      lifts: new Set(completed.map((entry) => entry.liftType)),
      liftDetails: getSessionLiftDetails(completed, isMetric),
    });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

// ─── Formatting helpers ────────────────────────────────────────────────────

function getTonnageDelta(current, prev) {
  if (prev === 0) return null;
  const pct = ((current - prev) / prev) * 100;
  return pct;
}

// Recap line under the week title. Each entry takes the training-day label
// ("3 training days") and the formatted volume. An in-progress week can say
// "so far"; a finished week is told in the past tense.
const CURRENT_WEEK_RECAP_LINES = [
  (days, volume) =>
    `${days} logged so far, with ${volume} of total volume across the week.`,
  (days, volume) => `${days} in the log so far and ${volume} moved this week.`,
  (days, volume) => `${days} down so far, adding up to ${volume} of volume.`,
  (days, volume) => `${volume} moved across ${days} so far this week.`,
  (days, volume) => `This week so far: ${days} and ${volume} of total volume.`,
];

const PAST_WEEK_RECAP_LINES = [
  (days, volume) =>
    `${days} logged, with ${volume} of total volume across the week.`,
  (days, volume) => `${days} in the log and ${volume} moved that week.`,
  (days, volume) => `${volume} of total volume across ${days}.`,
  (days, volume) => `A week of ${days}, adding up to ${volume} of volume.`,
  (days, volume) => `${days} on the board, with ${volume} lifted in total.`,
  (days, volume) => `${volume} moved over ${days} that week.`,
];

/** Pick a deterministic phrase from a pool based on the week's Monday string. */

/**
 * Compute average weekly tonnage for the 52 weeks preceding the given week.
 * Only weeks with training count, so time off does not drag the average down.
 * Returns { avg, unit, weeks } or null if insufficient data.
 */
function computeAvgWeeklyTonnage(sessionTonnageLookup, boundaries, nativeUnit) {
  if (!sessionTonnageLookup?.sessionTonnageByDate) return null;
  const byDate = sessionTonnageLookup.sessionTonnageByDate;

  // 52 weeks before this week's Monday
  const yearAgoStr = subtractDaysFromStr(boundaries.mondayStr, 364);

  const weekTonnages = new Map();
  for (const [date, unitMap] of Object.entries(byDate)) {
    if (date < yearAgoStr || date >= boundaries.mondayStr) continue;
    const tonnage = unitMap[nativeUnit] ?? 0;
    if (tonnage <= 0) continue;
    const weekKey = getWeekKeyFromDateStr(date);
    weekTonnages.set(weekKey, (weekTonnages.get(weekKey) ?? 0) + tonnage);
  }

  if (weekTonnages.size < 4) return null; // need at least 4 weeks of data
  let total = 0;
  for (const t of weekTonnages.values()) total += t;
  return {
    avg: total / weekTonnages.size,
    unit: nativeUnit,
    weeks: weekTonnages.size,
  };
}

function formatLiftSummary(liftTypes) {
  if (!Array.isArray(liftTypes) || liftTypes.length === 0) {
    return "Session logged";
  }

  const orderedLiftTypes = [
    ...liftTypes.filter((liftType) => BIG_FOUR_LIFT_TYPES.includes(liftType)),
    ...liftTypes.filter((liftType) => !BIG_FOUR_LIFT_TYPES.includes(liftType)),
  ];
  const uniqueLiftTypes = [...new Set(orderedLiftTypes)];

  if (uniqueLiftTypes.length <= 3) return uniqueLiftTypes.join(", ");
  return `${uniqueLiftTypes.slice(0, 3).join(", ")} +${uniqueLiftTypes.length - 3}`;
}

function formatTopSetGroup(sets, group, isMetric) {
  const firstSet = sets[group[0]];
  const { value, unit } = getDisplayWeight(firstSet, isMetric);
  const baseSummary = `${firstSet.reps}@${value}${unit}`;
  return group.length > 1 ? `${group.length}x${baseSummary}` : baseSummary;
}

function getSessionLiftDetails(entries, isMetric) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return [];
  }

  const entriesByLiftType = entries.reduce((acc, entry) => {
    acc[entry.liftType] = acc[entry.liftType] || [];
    acc[entry.liftType].push(entry);
    return acc;
  }, {});

  const orderedLiftTypes = [
    ...BIG_FOUR_LIFT_TYPES.filter(
      (liftType) => entriesByLiftType[liftType]?.length,
    ),
    ...Object.keys(entriesByLiftType).filter(
      (liftType) => !BIG_FOUR_LIFT_TYPES.includes(liftType),
    ),
  ];

  const liftSummaries = orderedLiftTypes
    .map((liftType) => {
      const sets = entriesByLiftType[liftType];
      const best = new Set(getSessionTopSets(sets));
      const topSets = getConsecutiveWorkoutGroups(sets)
        .filter((group) => group.some((index) => best.has(sets[index])))
        .map((group) => formatTopSetGroup(sets, group, isMetric));
      if (topSets.length === 0) return null;
      return {
        liftType,
        topSets,
        hasHistoricalPR: sets.some(
          (set) => best.has(set) && set.isHistoricalPR,
        ),
      };
    })
    .filter(Boolean);

  return liftSummaries;
}

function buildWeekCardPromptSummary({
  stats,
  boundaries,
  unit,
  weeklySessionRows,
  avgTonnage,
  streakStats,
}) {
  const lines = [
    `range=${boundaries.mondayStr}..${boundaries.effectiveEnd}${boundaries.isCurrentWeek ? " current_week" : " historical_week"}`,
  ];

  if (!stats) return lines;

  lines.push(
    `totals=sessions ${stats.sessions.current}, sets ${stats.sets.current}, tonnage ${formatTonnage(stats.tonnage.current, unit)}, PRs ${stats.prs}`,
  );

  if (stats.sessions.prev > 0 || stats.tonnage.prev > 0) {
    lines.push(
      `previous_week=sessions ${stats.sessions.prev}, sets ${stats.sets.prev}, tonnage ${formatTonnage(stats.tonnage.prev, unit)}`,
    );
  }

  if (avgTonnage?.avg > 0) {
    lines.push(
      `52_week_average_tonnage=${formatTonnage(avgTonnage.avg, avgTonnage.unit)} (mean of the ${avgTonnage.weeks} weeks with training)`,
    );
  }

  const activeDays = stats.dayActivity
    .map((active, index) =>
      active ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][index] : null,
    )
    .filter(Boolean);
  lines.push(
    `activity_days=${activeDays.length ? activeDays.join(",") : "none"}`,
  );

  if (stats.liftTypes.length > 0) {
    const liftMix = stats.liftTypes
      .map(
        (liftType) => `${liftType}:${stats.liftTypeSets[liftType] ?? 0} sets`,
      )
      .join("; ");
    lines.push(`lift_mix=${liftMix}`);
  }

  if (streakStats) {
    lines.push(
      `streak=current ${streakStats.currentStreak ?? 0}, best ${streakStats.bestStreak ?? 0}`,
    );
  }

  const sessionLines = weeklySessionRows.map((row) => {
    const liftDetails = row.liftDetails
      .map((lift) => {
        const prText = lift.hasHistoricalPR ? " PR" : "";
        return `${lift.liftType} ${lift.topSets.join("/")}${prText}`;
      })
      .join("; ");
    return `${row.date}: ${liftDetails || formatLiftSummary([...row.lifts])}`;
  });

  if (sessionLines.length > 0) {
    lines.push("visible_sessions:");
    lines.push(...sessionLines);
  }

  return lines;
}

// ─── Main component ────────────────────────────────────────────────────────

export function TheWeekInIronCard({
  isGuided = false,
  dashboardStage = "established",
  dataMaturityStage = "mature",
  sessionCount = 0,
}) {
  const cardRef = useRef(null);
  const { status: authStatus } = useSession();
  const {
    dataSource,
    parsedData,
    sessionTonnageLookup,
    streakLeaderboard,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
  } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const highlightContext = useLogHighlightContext();

  const [weekOffset, setWeekOffset] = useState(0);
  const maxWeekOffset = useMemo(
    () => getMaxWeekOffsetFromData(parsedData),
    [parsedData],
  );
  const safeWeekOffset = Math.min(weekOffset, maxWeekOffset);

  const boundaries = useMemo(
    () => getWeekBoundaries(safeWeekOffset),
    [safeWeekOffset],
  );
  const title = useMemo(() => getWeekCardTitle(boundaries), [boundaries]);
  const subtitle = useMemo(() => getWeekSubtitle(boundaries), [boundaries]);

  const stats = useMemo(() => {
    if (!Array.isArray(parsedData) || parsedData.length === 0) return null;
    return computeWeeklyStats(parsedData, boundaries);
  }, [parsedData, boundaries]);
  const allSessionDates = useMemo(
    () => sessionTonnageLookup?.allSessionDates ?? [],
    [sessionTonnageLookup],
  );
  const streakStats = useMemo(
    () =>
      allSessionDates.length
        ? calculateStreakFromDates(allSessionDates, {
            referenceDate: boundaries.effectiveEnd,
          })
        : { currentStreak: 0, bestStreak: 0, sessionsThisWeek: 0 },
    [allSessionDates, boundaries.effectiveEnd],
  );
  const streakCelebration = useMemo(
    () =>
      getStreakCelebration({
        streakLeaderboard,
        streakStats,
        allSessionDates,
        boundaries,
      }),
    [streakLeaderboard, streakStats, allSessionDates, boundaries],
  );
  const weeklySessionRows = useMemo(
    () => getWeeklySessionRows(parsedData, boundaries, isMetric),
    [parsedData, boundaries, isMetric],
  );
  const avgTonnage = useMemo(
    () =>
      computeAvgWeeklyTonnage(
        sessionTonnageLookup,
        boundaries,
        stats?.nativeUnit ?? (isMetric ? "kg" : "lb"),
      ),
    [sessionTonnageLookup, boundaries, stats?.nativeUnit, isMetric],
  );

  const unit = stats?.nativeUnit ?? (isMetric ? "kg" : "lb");
  const weekWon = boundaries.isCurrentWeek && stats?.sessions.current >= 3;
  // Trained today: point at the next session instead of more lifts now.
  const hasLiftedToday =
    boundaries.isCurrentWeek &&
    weeklySessionRows.some((session) => session.date === boundaries.todayStr);

  const viewPreviousWeek = () => {
    setWeekOffset((prev) => Math.min(maxWeekOffset, prev + 1));
  };

  const viewNextWeek = () => {
    setWeekOffset((prev) => Math.max(0, prev - 1));
  };
  const weekCopyLines = useMemo(
    () =>
      buildWeekCardPromptSummary({
        stats,
        boundaries,
        unit,
        weeklySessionRows,
        avgTonnage,
        streakStats,
      }),
    [avgTonnage, boundaries, stats, streakStats, unit, weeklySessionRows],
  );
  const aiReviewLink = useMemo(
    () =>
      buildAiAssistantPromptLink(
        buildWeeklyReviewPrompt({
          startDate: boundaries.mondayStr,
          endDate: boundaries.effectiveEnd,
          isCurrentWeek: boundaries.isCurrentWeek,
          summaryLines: weekCopyLines,
        }),
      ),
    [boundaries, weekCopyLines],
  );

  const hasLoggedSessions = useMemo(
    () => Array.isArray(parsedData) && parsedData.length > 0,
    [parsedData],
  );
  const weekDetails = buildCardCopyText({
    title,
    subtitle,
    lines: weekCopyLines,
  });
  const shareWeek =
    weeklySessionRows.some((row) => row.liftDetails.length) && stats ? (
      <TrainingShareButton
        key={boundaries.mondayStr}
        weekly
        compact
        aiReviewLink={aiReviewLink}
        surface={boundaries.isCurrentWeek ? "week-current" : "week-past"}
        getPreview={() =>
          buildWeekShare({
            notes: getSheetSessionNotes(parsedData),
            stats,
            weeklySessionRows,
            boundaries,
            subtitle,
            avgTonnage,
            unit,
            streak: getWeekShareStreak(streakStats, streakCelebration),
            highlightContext,
            topLiftsByTypeAndReps,
            topLiftsByTypeAndRepsLast12Months,
            weekDetails,
            isMetric,
          })
        }
      />
    ) : null;
  const shouldShowEarlyWeekCard =
    dataMaturityStage === "no_sessions" ||
    dashboardStage === "starter_sample" ||
    dashboardStage === "first_real_week" ||
    (isGuided && dataSource === "sheet");

  // A new athlete's first month is one guided session at a time. The weekly
  // recap takes over when the month card arrives beside it.
  if (shouldShowEarlyWeekCard) {
    return (
      <EarlyWeekCard
        shareWeek={shareWeek}
        authStatus={authStatus}
        dataSource={dataSource}
        dataMaturityStage={dataMaturityStage}
        dashboardStage={dashboardStage}
        sessionCount={sessionCount}
      />
    );
  }

  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={1000}>
      <Card ref={cardRef} className="flex h-full flex-1 flex-col rounded-2xl">
        <CardHeader className="from-chart-2/10 rounded-t-[inherit] bg-linear-to-b to-transparent px-4 py-5 2xl:px-6">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <CardTitle className="flex flex-wrap items-center gap-2 text-xl leading-tight min-[1650px]:text-2xl">
                {dataSource === "demo" && <DemoModeBadge size="sm" />}
                {title}
              </CardTitle>
              <CardDescription>{subtitle}</CardDescription>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              {shareWeek || (
                <AiReviewActions
                  shareTitle={title}
                  aiReviewLink={aiReviewLink}
                  contentRef={cardRef}
                  copyText={weekDetails}
                />
              )}
              <span
                className="text-muted-foreground hidden text-xs font-medium tracking-wide italic"
                data-copy-only
              >
                strengthjourneys.xyz
              </span>
              <div
                className="bg-muted/30 flex items-center gap-0.5 rounded-full border p-0.5"
                data-copy-exclude
              >
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 rounded-full 2xl:size-10 pointer-coarse:size-10"
                      aria-label="Previous week"
                      onClick={viewPreviousWeek}
                      disabled={safeWeekOffset >= maxWeekOffset}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Previous week</p>
                  </TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 rounded-full 2xl:size-10 pointer-coarse:size-10"
                      aria-label="Next week"
                      onClick={viewNextWeek}
                      disabled={safeWeekOffset === 0}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Next week</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col space-y-4 px-4 2xl:px-6">
          {!stats && <Skeleton className="h-[20vh]" />}

          {stats && (
            <>
              {/* Celebrate only. A week short of three gets no banner at all,
                  so this never reads as a shortfall. */}
              {weekWon && (
                <WeekWonBanner
                  sessionCount={stats.sessions.current}
                  mondayStr={boundaries.mondayStr}
                />
              )}
              <WeekSection
                description={getWeekRecapCopy(
                  stats,
                  boundaries,
                  unit,
                  weeklySessionRows,
                )}
              >
                <WeekSessionList
                  authStatus={authStatus}
                  dataSource={dataSource}
                  rows={weeklySessionRows}
                />
              </WeekSection>

              {dataSource === "sheet" && boundaries.isCurrentWeek && (
                <>
                  <Separator />
                  <WeekSection
                    streakCallout={getStreakCallout(streakStats, true)}
                    streakCelebration={streakCelebration}
                    description={getNextStepCopy(
                      stats,
                      streakStats,
                      boundaries,
                      weeklySessionRows,
                    )}
                  >
                    {weekWon && stats.tonnage.current > 0 && (
                      <WeekTonnageComparison
                        weekTonnage={stats.tonnage.current}
                        avgTonnage={avgTonnage}
                        unit={unit}
                      />
                    )}
                    <AiIntroNotice />
                    {hasLiftedToday ? (
                      <NextSessionPrompt
                        referenceDate={boundaries.todayStr}
                        dashboardStage={dashboardStage}
                        sessionDates={allSessionDates}
                      />
                    ) : weekWon ? (
                      <LogAnyLiftButton />
                    ) : (
                      <WeeklyLiftPrompt
                        referenceDate={boundaries.todayStr}
                        dashboardStage={dashboardStage}
                        trainedLiftTypes={stats.liftTypes}
                      />
                    )}
                  </WeekSection>
                  {/* Asks for a weigh-in when the last is over four weeks
                      old, or there has never been one; otherwise a
                      bodyweight sparkline once there are enough. */}
                  <WeighInNudge mondayStr={boundaries.mondayStr} />
                </>
              )}

              {!boundaries.isCurrentWeek && (
                <>
                  <Separator />
                  <WeekSection
                    streakCallout={getStreakCallout(streakStats, false)}
                    streakCelebration={streakCelebration}
                    description={getWeekReviewCopy(stats, boundaries)}
                  >
                    {stats.sessions.current >= 3 &&
                      stats.tonnage.current > 0 && (
                        <WeekTonnageComparison
                          weekTonnage={stats.tonnage.current}
                          avgTonnage={avgTonnage}
                          unit={unit}
                        />
                      )}
                  </WeekSection>
                </>
              )}
            </>
          )}

          {!hasLoggedSessions && (
            <EmptyWeekState authStatus={authStatus} dataSource={dataSource} />
          )}
          {dataSource !== "sheet" && (
            <ReadOnlyWeekCta
              authStatus={authStatus}
              dataSource={dataSource}
              hasLoggedSessions={hasLoggedSessions}
            />
          )}
        </CardContent>
      </Card>
    </TooltipProvider>
  );
}

// Keep the dashboard's own top sets. For a repeated lift prefer a PR day,
// otherwise display the most recent session and count all its week's sets.
function buildWeekShare({
  notes,
  stats,
  weeklySessionRows,
  boundaries,
  subtitle,
  weekDetails,
  isMetric,
  avgTonnage,
  unit,
  streak,
  highlightContext,
  topLiftsByTypeAndReps,
  topLiftsByTypeAndRepsLast12Months,
}) {
  const byLift = new Map();
  const details = [weekDetails];
  for (const row of weeklySessionRows) {
    const sessionLiftsWithPending = Object.create(null);
    for (const entry of row.entries) {
      (sessionLiftsWithPending[entry.liftType] ??= []).push(entry);
    }
    details.push(
      buildSessionCopyText({
        sessionDate: row.date,
        sessionNotes: notes
          .filter((note) => note.date === row.date)
          .map((note) => note.notes),
        sessionLiftsWithPending,
        isMetric,
      }),
    );
    // The same headline and badges the log shows for each day. The week
    // keeps each lift's best moment (a PR, then a "best since" record, then
    // the latest day) and the highest strength level reached that week.
    const day = sessionHighlights({
      sessionLiftsWithPending,
      isMetric,
      highlights: computeLogHighlights(
        sessionLiftsWithPending,
        row.date,
        isMetric,
        highlightContext,
      ),
      rankings: getSessionRankings({
        lifts: sessionLiftsWithPending,
        isMetric,
        topLiftsByTypeAndReps,
        topLiftsByTypeAndRepsLast12Months,
      }),
    });
    for (const lift of day) {
      const previous = byLift.get(lift.name);
      const score = (entry) => (entry.pr ? 2 : 0) + (entry.recordBadge ? 1 : 0);
      const best =
        !previous || score(lift) >= score(previous) ? lift : previous;
      const levelBadge =
        (previous?.levelBadge?.e1rm ?? -1) > (lift.levelBadge?.e1rm ?? -1)
          ? previous.levelBadge
          : (lift.levelBadge ?? previous?.levelBadge ?? null);
      byLift.set(lift.name, {
        ...best,
        levelBadge,
        badges: [best.recordBadge, levelBadge].filter(Boolean),
        sets: (previous?.sets ?? 0) + lift.sets,
        reps: (previous?.reps ?? 0) + lift.reps,
      });
    }
  }
  const lifts = orderBigFourFirst(Array.from(byLift.values()));
  const week = {
    sessions: stats.sessions.current,
    sets: stats.sets.current,
    prs: stats.prs,
    range: subtitle,
    ...getWeekShareTonnage(stats.tonnage.current, avgTonnage, unit),
    streak,
  };
  const summary = [
    `${week.sessions} ${week.sessions === 1 ? "session" : "sessions"}`,
    `${week.sets} ${week.sets === 1 ? "set" : "sets"}`,
    week.prs ? `${week.prs} ${week.prs === 1 ? "PR" : "PRs"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const heading = [
    `🏋️ My week in iron · ${subtitle}`,
    summary,
    streak &&
      `🔥 ${streak.weeks}-week streak${streak.rank === 1 ? " · my longest ever" : streak.rank ? ` · top ${streak.rank} all-time` : ""}`,
    week.tonnage &&
      `💪 ${week.tonnage} moved${week.aboveAverage ? ` · ${week.aboveAverage}% above my weekly average` : ""}`,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    week,
    lifts,
    details: details.join("\n\n"),
    date: boundaries.mondayStr,
    social: socialSessionText(boundaries.mondayStr, lifts, heading),
  };
}

// A streak is worth sharing from three weeks on, with its all-time rank when
// the card already celebrates one.
function getWeekShareStreak(streakStats, streakCelebration) {
  const weeks = streakStats?.currentStreak ?? 0;
  if (weeks < 3) return null;
  return { weeks, rank: streakCelebration?.rank ?? null };
}

// Shares only celebrate: the average comparison appears when the week beats it.
function getWeekShareTonnage(tonnage, avgTonnage, unit) {
  if (!(tonnage > 0)) return {};
  const delta = avgTonnage ? getTonnageDelta(tonnage, avgTonnage.avg) : null;
  const aboveAverage = delta !== null ? Math.round(delta) : 0;
  return {
    tonnage: formatTonnage(tonnage, unit),
    aboveAverage: aboveAverage > 0 ? aboveAverage : null,
  };
}

// ─── Supporting components ─────────────────────────────────────────────────

// No heading of its own: the first line (the recap, or the streak callout)
// already says what the section is, and Wayne removed kicker labels app-wide.
function WeekSection({
  streakCallout,
  streakCelebration,
  description,
  children,
}) {
  const hasChildren = Boolean(children);
  const childItems = hasChildren ? Children.toArray(children) : [];

  return (
    <section className="space-y-3">
      <div className="space-y-1">
        {streakCallout ? (
          <p className="text-foreground text-sm leading-6 font-semibold">
            {streakCallout}
          </p>
        ) : null}
        {streakCelebration && !hasChildren ? (
          <StreakCelebrationBox streakCelebration={streakCelebration} />
        ) : null}
        {description ? (
          <p className="text-muted-foreground text-sm leading-6">
            {description}
          </p>
        ) : null}
      </div>
      {hasChildren ? (
        streakCelebration ? (
          <div className="flex flex-wrap items-stretch gap-3">
            {childItems.slice(0, 1)}
            <StreakCelebrationBox streakCelebration={streakCelebration} />
            {childItems.slice(1)}
          </div>
        ) : (
          <div className="space-y-4">{children}</div>
        )
      ) : null}
    </section>
  );
}

function WeekWonBanner({ sessionCount, mondayStr }) {
  return (
    <motion.div
      className="border-primary/30 bg-primary/10 flex items-center gap-3 rounded-xl border px-4 py-3"
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 18, delay: 0.2 }}
    >
      <motion.span
        className="bg-primary/15 text-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        initial={{ rotate: -25, scale: 0.6 }}
        animate={{ rotate: 0, scale: 1 }}
        transition={{
          type: "spring",
          stiffness: 260,
          damping: 10,
          delay: 0.35,
        }}
      >
        <PartyPopper className="h-5 w-5" />
      </motion.span>
      <div className="min-w-0">
        <p className="text-primary text-sm leading-5 font-bold">Week won</p>
        <p className="text-muted-foreground text-sm leading-5">
          {`${sessionCount} sessions logged. ${pickVariant(WEEK_WON_LINES, mondayStr)}`}
        </p>
      </div>
    </motion.div>
  );
}

function StreakCelebrationBox({ streakCelebration }) {
  return (
    <div
      className={`bg-muted/20 flex max-w-sm items-center rounded-xl border px-4 py-3 text-sm leading-5 font-bold ${streakCelebration.className}`}
    >
      {streakCelebration.text}
    </div>
  );
}

function WeekSessionList({ authStatus, dataSource, rows }) {
  return (
    <div className="space-y-2">
      {rows.length === 0 ? (
        dataSource !== "sheet" ? (
          <EmptyWeekState authStatus={authStatus} dataSource={dataSource} />
        ) : (
          <div className="bg-muted/20 text-muted-foreground rounded-xl border border-dashed px-4 py-4 text-sm">
            No sessions logged in this week.
          </div>
        )
      ) : (
        rows.map((row) => {
          const date = new Date(row.date + "T00:00:00");
          return (
            <Link
              key={row.date}
              href={{ pathname: "/log", query: { date: row.date } }}
              className="group bg-muted/20 hover:border-primary/50 hover:bg-muted/40 focus-visible:ring-ring grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 rounded-xl border p-3 transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <time
                dateTime={row.date}
                className="bg-card flex w-12 flex-col overflow-hidden rounded-lg border text-center shadow-sm"
              >
                <span className="bg-primary text-primary-foreground py-0.5 text-[10px] font-bold tracking-wider uppercase">
                  {format(date, "EEE")}
                </span>
                <span className="pt-1 text-lg leading-none font-bold tabular-nums">
                  {format(date, "d")}
                </span>
                <span className="text-muted-foreground pb-1 text-[11px]">
                  {format(date, "MMM")}
                </span>
              </time>
              <div className="min-w-0 space-y-1.5">
                {row.liftDetails.length > 0 ? (
                  row.liftDetails.map((lift) => (
                    <div
                      key={lift.liftType}
                      className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm"
                    >
                      <span className="min-w-0 font-semibold wrap-anywhere">
                        {lift.liftType}
                        {lift.hasHistoricalPR && (
                          <Badge
                            variant="outline"
                            className="ml-1.5 border-amber-500/40 bg-amber-400/15 px-1.5 py-0 align-middle text-[10px] text-amber-800 dark:text-amber-300"
                          >
                            PR
                          </Badge>
                        )}
                      </span>
                      <span className="text-muted-foreground min-w-0 wrap-anywhere tabular-nums">
                        <span className="sr-only">
                          {lift.topSets.length > 1
                            ? "Top sets"
                            : "Top set"}{" "}
                        </span>
                        {lift.topSets.join(" · ")}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-foreground text-sm">Session logged</p>
                )}
                <SessionCommentary
                  compact
                  sessionDate={row.date}
                  entries={row.entries}
                />
              </div>
              <ChevronRight
                aria-hidden="true"
                className="text-muted-foreground size-4 self-center transition-transform motion-safe:group-hover:translate-x-0.5"
              />
            </Link>
          );
        })
      )}
    </div>
  );
}

function EarlyWeekCard({
  shareWeek,
  authStatus,
  dataSource,
  dataMaturityStage,
  dashboardStage,
  sessionCount,
}) {
  const { parsedData } = useUserLiftingData();
  const today = formatDateToYmdLocal(new Date());
  const nextLiftPlan = useNextLiftPlan({
    referenceDate: today,
    dashboardStage,
  });
  const guidedPlan =
    dataSource === "sheet" && nextLiftPlan?.mode === "novice"
      ? nextLiftPlan
      : null;
  const loggedToday = new Set(
    (parsedData ?? [])
      .filter((entry) => entry.date === today && !isRememberedBest(entry))
      .map(({ liftType }) => liftType),
  );
  const isDoneToday = guidedPlan && loggedToday.size > 0;
  const stillToDo = (guidedPlan?.lifts ?? []).filter(
    ({ liftType }) => !loggedToday.has(liftType),
  );
  const title = isDoneToday
    ? "Today\u2019s Session"
    : guidedPlan
      ? describeGuidedPlan(guidedPlan).title
      : "The First Week";
  const subtitle = isDoneToday
    ? stillToDo.length
      ? `Good start. The ${liftInSentence(stillToDo[0].liftType)} could be next.`
      : "Logged. Nice work."
    : guidedPlan
      ? "An idea for today. Tap a lift to start it in your log."
      : dataMaturityStage === "no_sessions"
        ? "Your weekly summary will appear once you log a session."
        : "Building your first week of data.";

  // The long game joins at two sessions (see HomeDashboard).
  const isAlone = guidedPlan && sessionCount < 2;

  if (guidedPlan && sessionCount === 0) {
    return (
      <FirstSessionCard
        plan={guidedPlan}
        getHref={getStartLiftHref}
        importNudge={
          <LongGameImportNudge
            dashboardStage={dashboardStage}
            sessionCount={sessionCount}
          />
        }
      />
    );
  }

  return (
    <Card className="flex h-full flex-1 flex-col rounded-2xl">
      <CardHeader className="from-chart-2/10 rounded-t-[inherit] bg-linear-to-b to-transparent px-4 py-5 2xl:px-6">
        <CardTitle className="flex flex-wrap items-center gap-2 text-xl leading-tight min-[1650px]:text-2xl">
          {dataSource === "demo" && <DemoModeBadge size="sm" />}
          {title}
          {shareWeek}
        </CardTitle>
        <CardDescription>{subtitle}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col items-center gap-4 px-4 2xl:px-6">
        {dataSource !== "sheet" && (
          <EmptyWeekState authStatus={authStatus} dataSource={dataSource} />
        )}
        {dataSource !== "sheet" && (
          <ReadOnlyWeekCta
            authStatus={authStatus}
            dataSource={dataSource}
            hasLoggedSessions={false}
            className="mt-4"
          />
        )}
        {/* With the page to itself, the explanation sits beside the session. */}
        <div
          className={cn(
            "grid w-full gap-8",
            isAlone && "lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-12",
          )}
        >
          {isDoneToday ? (
            <GuidedSessionDone
              today={today}
              dashboardStage={dashboardStage}
              stillToDo={stillToDo}
              getHref={getStartLiftHref}
            />
          ) : (
            <div className="w-full">
              <StartLiftPrompt
                showIntro={!guidedPlan}
                showLiftCoaching={
                  !guidedPlan && dashboardStage === "starter_sample"
                }
                nextLiftPlan={dataSource === "sheet" ? nextLiftPlan : null}
                isGuided={Boolean(guidedPlan)}
              />
            </div>
          )}
          {guidedPlan && (
            <div className={cn("space-y-6", !isAlone && "border-t pt-6")}>
              <GuidedStartBasics className="" />
              {/* The long game card carries this offer once it is here. */}
              {isAlone && (
                <LongGameImportNudge
                  dashboardStage={dashboardStage}
                  sessionCount={sessionCount}
                />
              )}
            </div>
          )}
        </div>
        {/* Setup usually says this first; not when a preview was saved. */}
        <AiIntroNotice className="mt-4" />
      </CardContent>
    </Card>
  );
}

function EmptyWeekState({ authStatus, dataSource }) {
  if (authStatus === "authenticated") {
    return (
      <div className="bg-muted/30 w-full space-y-4 rounded-lg border border-dashed px-4 py-6 text-center">
        <p className="text-muted-foreground text-sm">
          {dataSource === "import"
            ? `Your imported preview is ready. Save it to a Google Sheet to keep this weekly recap and unlock ${LOGGING_FEATURES_BLURB}.`
            : `Unlock weekly session tracking, momentum cues, and ${LOGGING_FEATURES_BLURB} by setting up your Google Sheet.`}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-muted/30 w-full space-y-4 rounded-lg border border-dashed px-4 py-6 text-center">
      <p className="text-muted-foreground text-sm">
        {dataSource === "import"
          ? `Your imported preview is ready. Sign in with Google to save it and unlock ${LOGGING_FEATURES_BLURB}.`
          : `Unlock weekly session tracking, momentum cues, and ${LOGGING_FEATURES_BLURB} when you sign in with Google.`}
      </p>
    </div>
  );
}

function ReadOnlyWeekCta({
  authStatus,
  dataSource,
  hasLoggedSessions = false,
  className = "",
}) {
  const description =
    authStatus === "authenticated"
      ? dataSource === "import"
        ? `Save this imported history to a new Google Sheet so this week becomes part of your permanent log with ${LOGGING_FEATURES_BLURB}.`
        : hasLoggedSessions
          ? `Make this card live by linking your Google Sheet so each session updates your weekly recap automatically, with ${LOGGING_FEATURES_BLURB}.`
          : `Set up your Google Sheet to turn this card into a live weekly recap with ${LOGGING_FEATURES_BLURB}.`
      : dataSource === "import"
        ? `Sign in with Google to save this imported week and keep building from it with ${LOGGING_FEATURES_BLURB}.`
        : hasLoggedSessions
          ? `Sign in with Google to unlock live weekly tracking and keep your sessions attached to your own log with ${LOGGING_FEATURES_BLURB}.`
          : `Sign in with Google to unlock live weekly tracking, momentum cues, and ${LOGGING_FEATURES_BLURB}.`;

  return (
    <div
      className={`border-primary/25 bg-primary/5 w-full rounded-xl border px-4 py-4 text-center ${className}`.trim()}
    >
      <p className="text-muted-foreground text-sm leading-6">{description}</p>
      <div className="mt-3 flex justify-center">
        {authStatus === "authenticated" ? (
          <Button
            className="gap-2"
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
            cta="week_in_iron_read_only_cta"
            className="gap-2"
          >
            {dataSource === "import"
              ? "Sign in to save imported data"
              : "Sign in to enable logging"}
          </GoogleSignInButton>
        )}
      </div>
    </div>
  );
}

function getWeekRecapCopy(stats, boundaries, unit, weeklySessionRows) {
  if (weeklySessionRows.length === 0) {
    return boundaries.isCurrentWeek
      ? "Nothing logged yet this week. The first session sets the tone."
      : "No sessions were logged in this week.";
  }

  const daysLabel =
    weeklySessionRows.length === 1
      ? "1 training day"
      : `${weeklySessionRows.length} training days`;
  const volumeLabel = formatTonnage(stats.tonnage.current, unit);
  const buildLine = pickVariant(
    boundaries.isCurrentWeek ? CURRENT_WEEK_RECAP_LINES : PAST_WEEK_RECAP_LINES,
    boundaries.mondayStr,
  );

  return buildLine(daysLabel, volumeLabel);
}

function getWeekReviewCopy(stats, boundaries) {
  if (stats.sessions.current === 0) return "No sessions logged this week.";

  if (stats.sessions.current >= 3) {
    return pickVariant(CONSISTENCY_PHRASES, boundaries.mondayStr);
  }

  return `${stats.sessions.current} session${stats.sessions.current === 1 ? "" : "s"} this week.`;
}

function WeekTonnageComparison({ weekTonnage, avgTonnage, unit }) {
  const delta = avgTonnage
    ? getTonnageDelta(weekTonnage, avgTonnage.avg)
    : null;
  const isUp = delta !== null ? delta >= 0 : null;
  const pct = delta !== null ? Math.abs(Math.round(delta)) : null;

  return (
    <Link
      href="/tonnage"
      className="bg-muted/20 hover:border-primary hover:bg-muted/35 inline-flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors"
    >
      {isUp !== null && (
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            isUp
              ? "bg-emerald-100 dark:bg-emerald-950"
              : "bg-amber-100 dark:bg-amber-950"
          }`}
        >
          {isUp ? (
            <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <TrendingDown className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          )}
        </div>
      )}
      <div className="min-w-0">
        <p className="text-foreground text-sm font-semibold tabular-nums">
          {formatTonnage(weekTonnage, unit)} Weekly Tonnage
        </p>
        {pct !== null && avgTonnage ? (
          <p className="text-muted-foreground text-xs">
            {pct}% {isUp ? "above" : "below"} your{" "}
            {formatTonnage(avgTonnage.avg, avgTonnage.unit)}/wk average across{" "}
            {avgTonnage.weeks} training weeks this past year
          </p>
        ) : (
          <p className="text-muted-foreground text-xs">
            Total volume this week
          </p>
        )}
      </div>
    </Link>
  );
}

function getStreakCelebration({
  streakLeaderboard,
  streakStats,
  allSessionDates,
  boundaries,
}) {
  if (!Array.isArray(streakLeaderboard) || streakLeaderboard.length === 0) {
    return null;
  }
  if (
    !hasTwelveMonthsOfTrainingData(allSessionDates, boundaries.effectiveEnd)
  ) {
    return null;
  }
  if (!streakStats || streakStats.currentStreak <= 0) {
    return null;
  }

  const sessionsNeeded = Math.max(0, 3 - (streakStats.sessionsThisWeek ?? 0));
  if (sessionsNeeded > 0) {
    return null;
  }

  const viewedWeek = getWeekKeyFromDateStr(boundaries.effectiveEnd);
  const viewedStreak = streakLeaderboard.find(
    (streak) => streak.startWeek <= viewedWeek && streak.endWeek >= viewedWeek,
  );
  if (!viewedStreak) {
    return null;
  }

  const ranked = [...streakLeaderboard].sort(compareStreakLeaderboardEntries);
  const rank =
    ranked.findIndex(
      (streak) =>
        streak.startWeek === viewedStreak.startWeek &&
        streak.endWeek === viewedStreak.endWeek,
    ) + 1;

  if (rank < 1 || rank > 5) {
    return null;
  }

  if (rank === 1) {
    return {
      rank,
      text: "🔥🏆 LIFETIME RUN. This is your longest streak ever.",
      className: "text-amber-600 dark:text-amber-400",
    };
  }

  return {
    rank,
    text: `🏆 Top ${rank} all-time streak.`,
    className: "text-primary",
  };
}

function compareStreakLeaderboardEntries(a, b) {
  if (b.weeks !== a.weeks) return b.weeks - a.weeks;
  if ((b.avgWeeklyTonnage || 0) !== (a.avgWeeklyTonnage || 0)) {
    return (b.avgWeeklyTonnage || 0) - (a.avgWeeklyTonnage || 0);
  }
  return b.endWeek.localeCompare(a.endWeek);
}

function hasTwelveMonthsOfTrainingData(allSessionDates, referenceDate) {
  if (!Array.isArray(allSessionDates) || allSessionDates.length === 0) {
    return false;
  }
  const earliestSessionDate = allSessionDates.reduce((earliest, date) =>
    date < earliest ? date : earliest,
  );
  return earliestSessionDate <= subtractDaysFromStr(referenceDate, 364);
}

function getStreakCallout(streakStats, isCurrentWeek) {
  if (!streakStats || streakStats.currentStreak <= 0) {
    if (!isCurrentWeek) return "No active streak this week.";
    return null;
  }

  const sessionsNeeded = Math.max(0, 3 - (streakStats.sessionsThisWeek ?? 0));
  const streakLabel = `${streakStats.currentStreak}-week streak`;

  if (!isCurrentWeek) {
    // Historical week: report what the streak was at that point
    if (sessionsNeeded === 0) {
      return `${streakLabel} at this point.`;
    }
    // Week didn't qualify -- streak was from prior consecutive weeks only
    return streakStats.currentStreak > 0
      ? `${streakLabel} heading into this week.`
      : "No active streak this week.";
  }

  if (sessionsNeeded === 0) {
    return `${streakLabel}. This week is locked in.`;
  }

  const nextStreak = streakStats.currentStreak + 1;
  const sessionsLabel = sessionsNeeded === 1 ? "session" : "sessions";

  return `${streakLabel}. ${sessionsNeeded} more ${sessionsLabel} this week ${sessionsNeeded === 1 ? "makes" : "make"} it ${nextStreak}.`;
}

function getMissingBigFourCopy(trainedLiftTypes) {
  const missing = BIG_FOUR_LIFT_TYPES.filter(
    (lt) => !trainedLiftTypes.includes(lt),
  );
  if (missing.length === 0 || missing.length === 4) return null;
  const list =
    missing.length === 1
      ? missing[0]
      : `${missing.slice(0, -1).join(", ")} or ${missing[missing.length - 1]}`;
  return `You haven’t touched ${list} this week.`;
}

function getNextStepCopy(stats, streakStats, boundaries, weeklySessionRows) {
  if (stats.sessions.current === 0) {
    return boundaries.isCurrentWeek
      ? "Start the week by logging the first lift you want to train."
      : "Use this as a reset point and pick the first lift for your next week.";
  }

  const hasLiftedToday = weeklySessionRows.some(
    (session) => session.date === boundaries.todayStr,
  );
  // The first set opens the session. It doesn't mean the lifter is done.
  if (boundaries.isCurrentWeek && hasLiftedToday) return null;

  if (boundaries.isCurrentWeek) {
    if (stats.sessions.current >= 3) {
      return "Solid week already. Rest if you need it, or log another session if your programming calls for it.";
    }
    const missingCopy = getMissingBigFourCopy(stats.liftTypes);
    const base =
      "You’ve put work in this week. When you’re ready, pick your next session.";
    return missingCopy ? `${base} ${missingCopy}` : base;
  }

  return stats.sessions.current >= 3
    ? "Strong week in the books."
    : "A couple of sessions logged this week.";
}

// After today's session: a word on recovery and a good day for the next
// one, from the athlete's usual gap between sessions. With the AI coach,
// its plans for the next session (one per model) instead.
function NextSessionPrompt({ referenceDate, dashboardStage, sessionDates }) {
  const rulesPlan = useRulesLiftPlan({ referenceDate, dashboardStage });
  const rhythm = useMemo(
    () => getSuggestedNextSession(sessionDates, referenceDate),
    [sessionDates, referenceDate],
  );
  const coach = useCoachNextSession({ rulesPlan, referenceDate, rhythm });
  const plans = coach?.plans ?? [];
  return (
    <div className="space-y-3" data-copy-exclude>
      {plans.length ? (
        plans.map((plan, index) => (
          <CoachNextSessionPlan
            key={plan.model}
            plan={plan}
            compare={index > 0}
          />
        ))
      ) : (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {coach?.pending
            ? "Planning your next session…"
            : getRecoveryCopy(rhythm, referenceDate)}
        </p>
      )}
      <LogAnyLiftButton />
    </div>
  );
}

// {start} opens a sentence ("Wednesday", "Tomorrow"); {on} sits inside one
// ("on Wednesday", "tomorrow").
const RECOVERY_LINES = [
  "Nice work today. Keep walking, eat well and get good sleep. {start} looks like a good day for your next session.",
  "Good session in the bag. Easy walks and solid sleep turn today's work into strength. Your next session fits well {on}.",
  "Great training today. Recover with a walk, good food and rest, then come back {on}.",
  "Strong work today. Let it settle in with a walk and a good night's sleep. {start} is a great day to lift again.",
];

function getRecoveryCopy(rhythm, referenceDate) {
  const isTomorrow = rhythm.days === 1;
  return pickVariant(RECOVERY_LINES, referenceDate)
    .replace("{start}", isTomorrow ? "Tomorrow" : rhythm.label)
    .replace("{on}", isTomorrow ? "tomorrow" : `on ${rhythm.label}`);
}

// Once the week is won, leave the plan in /log so the recap doesn't
// request another workout or keep nudging the lifter about skipped lifts.
function WeeklyLiftPrompt({ referenceDate, dashboardStage, trainedLiftTypes }) {
  const nextLiftPlan = useNextLiftPlan({ referenceDate, dashboardStage });
  return (
    <StartLiftPrompt
      showIntro={false}
      nextLiftPlan={nextLiftPlan}
      trainedLiftTypes={trainedLiftTypes}
    />
  );
}

// How long the card holds the coach's place before offering the computed
// lifts instead, e.g. when the sheet can't be reached.
const COACH_PLAN_WAIT_MS = 15000;

function StartLiftPrompt({
  showIntro = true,
  showLiftCoaching = false,
  trainedLiftTypes = [],
  nextLiftPlan = null,
  isGuided = false,
}) {
  // Hold the place while the coach's plan is on its way, so one program
  // doesn't appear and then turn into another.
  const coachExpected = Boolean(
    nextLiftPlan?.coachExpected && !showLiftCoaching,
  );
  const [waitedTooLong, setWaitedTooLong] = useState(false);
  useEffect(() => {
    if (!coachExpected) return undefined;
    const timer = setTimeout(() => setWaitedTooLong(true), COACH_PLAN_WAIT_MS);
    return () => clearTimeout(timer);
  }, [coachExpected]);

  if (coachExpected && !waitedTooLong) {
    return (
      <div className="space-y-3" data-copy-exclude>
        <CoachPlanStatus plan={{ coachPending: true }} />
        <div className="space-y-2" aria-hidden="true">
          <Skeleton className="h-[4.5rem] w-full rounded-xl" />
          <Skeleton className="h-[4.5rem] w-full rounded-xl" />
        </div>
        <LogAnyLiftButton />
      </div>
    );
  }

  const hasNextUp =
    nextLiftPlan?.mode === "novice" ||
    Boolean(
      nextLiftPlan?.lifts.some(
        ({ liftType }) => !trainedLiftTypes.includes(liftType),
      ),
    );
  // Show only untrained big four lifts when the user has already trained some
  const starters =
    trainedLiftTypes.length > 0
      ? BIG_FOUR_STARTERS.filter(
          ({ liftType }) => !trainedLiftTypes.includes(liftType),
        )
      : BIG_FOUR_STARTERS;

  return (
    <div className="space-y-3" data-copy-exclude>
      {showIntro && (
        <div className="space-y-1">
          <p className="text-foreground text-sm font-semibold">
            Pick a lift to work on
          </p>
          <p className="text-muted-foreground text-xs">
            Open today&apos;s log and go straight to the lift you want to train.
          </p>
        </div>
      )}
      {!showLiftCoaching && <CoachPlanStatus plan={nextLiftPlan} />}
      {/* A lifter with no sessions yet still needs to learn which lift is
          which, so the described starter tiles stay until the first log. */}
      {nextLiftPlan?.source === "coach" && !showLiftCoaching ? (
        <BigFourNextUp
          variant="compact"
          plan={nextLiftPlan}
          getHref={getStartLiftHref}
        />
      ) : hasNextUp && !showLiftCoaching ? (
        <BigFourNextUp
          variant="compact"
          plan={nextLiftPlan}
          getHref={getStartLiftHref}
          // A pattern plan offers only what this week hasn't touched. A novice
          // plan is the next workout, squat included, trained or not.
          excludeLiftTypes={trainedLiftTypes}
        />
      ) : starters.length > 0 ? (
        <div className="grid grid-cols-2 gap-3">
          {starters.map(({ liftType, icon }) => (
            <Link
              key={liftType}
              href={getStartLiftHref(liftType)}
              className="border-border bg-card hover:border-primary hover:bg-muted/40 flex items-center gap-3 rounded-xl border px-3 py-3 transition-colors"
            >
              <LiftArtworkImage
                src={icon}
                alt=""
                width={40}
                height={40}
                className="h-10 w-10 shrink-0 object-contain"
              />
              {showLiftCoaching ? (
                <span className="min-w-0">
                  <span className="block text-sm leading-tight font-medium">
                    {liftType}
                  </span>
                  <span className="text-muted-foreground mt-0.5 block text-xs leading-snug">
                    {BIG_FOUR_DESCRIPTIONS[liftType]}
                  </span>
                </span>
              ) : (
                <span className="text-sm leading-tight font-medium">{`Log ${liftType} activity`}</span>
              )}
            </Link>
          ))}
        </div>
      ) : null}
      {isGuided ? (
        <Button asChild size="lg" className="w-full rounded-full">
          <Link href={getStartLiftHref(nextLiftPlan.lifts[0].liftType)}>
            Start with {nextLiftPlan.lifts[0].liftType}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      ) : (
        <LogAnyLiftButton />
      )}
    </div>
  );
}

function LogAnyLiftButton() {
  return (
    <Button
      data-copy-exclude
      asChild
      className="log-pill w-full justify-center gap-2 rounded-full bg-zinc-700 text-zinc-50 shadow-sm transition-colors hover:bg-zinc-600 focus-visible:ring-zinc-700 dark:bg-zinc-300 dark:text-zinc-950 dark:hover:bg-zinc-200"
    >
      <Link href="/log">
        <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
        <span className="sm:hidden">Log</span>
        <span className="hidden sm:inline">Log any lift</span>
      </Link>
    </Button>
  );
}

function getStartLiftHref(liftType) {
  return `/log?startLift=${encodeURIComponent(liftType)}#${encodeURIComponent(
    `lift-${liftType
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}`,
  )}`;
}
