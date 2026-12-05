import { useMemo, useRef, useState } from "react";
import { useReadLocalStorage } from "usehooks-ts";
import { motion } from "motion/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { differenceInDays } from "date-fns";
import {
  getAnalyzedSessionLifts,
  getDisplayWeight,
  getSessionDatesContainingLiftType,
} from "@/lib/processing-utils";
import { getReadableDateString } from "@/lib/date-utils";
import {
  getConsecutiveWorkoutGroups,
  SessionExerciseBlock,
} from "@/components/home-dashboard/session-exercise-block";
import { DemoModeBadge } from "@/components/demo-mode-badge";
import { AiReviewActions } from "@/components/ai-review-actions";
import {
  buildAiAssistantPromptLink,
  buildLiftRecentSessionsReviewPrompt,
} from "@/lib/ai/review-prompts";
import { formatSetText } from "@/lib/missed-sets";

const RECENT_SESSIONS_COUNT = 3;

/**
 * Displays the most recent workout session or recent sessions for a specific lift type.
 * When used on a lift-specific page (e.g. /bench-press), shows the last 3 sessions for that lift.
 * When used on the home dashboard, shows the single most recent session across all lifts with
 * prev/next navigation to browse sessions. `mobileVisibleCount` lets a phone
 * open on fewer sessions than `defaultVisibleCount`.
 *
 * @param {Object} props
 * @param {string|null} [props.liftType=null] - When set (e.g. "Bench Press"), filters to show only
 *   that lift type. On lift pages this shows the last 3 sessions containing the lift; on home
 *   it shows the most recent session filtered to that lift.
 * @param {string|null} [props.highlightDate=null] - ISO date string (YYYY-MM-DD) for the session
 *   to display. When used with setHighlightDate, enables controlled mode for parent-driven
 *   session navigation (e.g. syncing with a chart hover).
 * @param {function(string)|null} [props.setHighlightDate] - Callback to update the displayed session
 *   date. When provided, the component runs in controlled mode. When omitted, uses internal state
 *   for prev/next navigation.
 * @param {boolean} [props.isProgressDone=true] - When false, renders a skeleton placeholder while
 *   the home dashboard row-count animation is still running.
 */
export function MostRecentSessionCard({
  liftType = null,
  highlightDate: highlightDateProp = null,
  setHighlightDate: setHighlightDateProp,
  isProgressDone = true,
  defaultVisibleCount = RECENT_SESSIONS_COUNT,
  mobileVisibleCount = null,
}) {
  const [internalHighlightDate, setInternalHighlightDate] = useState(null);
  const [visibleCount, setVisibleCount] = useState(defaultVisibleCount);
  // A phone can open on fewer sessions than desktop. The extra ones are
  // hidden with CSS so the server render suits both, until the lifter asks
  // for more and the count takes over.
  const [hasAskedForMore, setHasAskedForMore] = useState(false);
  const mobileCap =
    !hasAskedForMore && mobileVisibleCount && mobileVisibleCount < visibleCount
      ? mobileVisibleCount
      : null;
  const cardRef = useRef(null);

  const isControlled = setHighlightDateProp != null;
  const highlightDate = isControlled
    ? highlightDateProp
    : internalHighlightDate;
  const setHighlightDate = isControlled
    ? setHighlightDateProp
    : setInternalHighlightDate;

  const {
    parsedData,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    dataSource,
  } = useUserLiftingData();
  const e1rmFormula =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
      initializeWithValue: false,
    }) ?? "Brzycki";

  const { age, bodyWeight, sex, standards, isMetric } = useAthleteBio();
  const hasBioData =
    age && bodyWeight && standards && Object.keys(standards).length > 0;

  const { recentSessions, singleSession, isFirstDate, isLastDate } =
    useMemo(() => {
      if (!parsedData?.length)
        return {
          recentSessions: [],
          singleSession: null,
          isFirstDate: true,
          isLastDate: true,
        };

      let sessionDate = null;
      if (liftType) {
        const recentDates = getSessionDatesContainingLiftType(
          parsedData,
          liftType,
        ).reverse();
        const recentSessions = recentDates
          .map((date) => {
            const allAnalyzed = getAnalyzedSessionLifts(
              date,
              parsedData,
              topLiftsByTypeAndReps,
              topLiftsByTypeAndRepsLast12Months,
            );
            const analyzedSessionLifts = allAnalyzed[liftType]
              ? { [liftType]: allAnalyzed[liftType] }
              : {};
            return { sessionDate: date, analyzedSessionLifts };
          })
          .filter((s) => Object.keys(s.analyzedSessionLifts).length > 0);

        return {
          recentSessions,
          singleSession: null,
          isFirstDate: true,
          isLastDate: true,
        };
      }

      if (highlightDate) {
        sessionDate = highlightDate;
      } else {
        sessionDate = parsedData[parsedData.length - 1]?.date ?? null;
      }

      const isFirstDate =
        parsedData?.length > 0 && sessionDate === parsedData[0]?.date;
      const isLastDate =
        parsedData?.length > 0 &&
        sessionDate === parsedData[parsedData.length - 1]?.date;

      if (!sessionDate)
        return {
          recentSessions: [],
          singleSession: null,
          isFirstDate: true,
          isLastDate: true,
        };

      const allAnalyzed = getAnalyzedSessionLifts(
        sessionDate,
        parsedData,
        topLiftsByTypeAndReps,
        topLiftsByTypeAndRepsLast12Months,
      );

      return {
        recentSessions: [],
        singleSession: { sessionDate, analyzedSessionLifts: allAnalyzed },
        isFirstDate,
        isLastDate,
      };
    }, [
      parsedData,
      topLiftsByTypeAndReps,
      topLiftsByTypeAndRepsLast12Months,
      highlightDate,
      liftType,
    ]);
  const visibleRecentSessions = useMemo(
    () => recentSessions.slice(0, visibleCount),
    [recentSessions, visibleCount],
  );
  const recentSessionCopyText = useMemo(
    () =>
      buildRecentSessionsCopyText(liftType, visibleRecentSessions, isMetric),
    [isMetric, liftType, visibleRecentSessions],
  );
  const aiReviewLink = useMemo(() => {
    if (!liftType || visibleRecentSessions.length === 0) return null;
    const newestSession = visibleRecentSessions[0];
    const oldestSession =
      visibleRecentSessions[visibleRecentSessions.length - 1];
    const sessionSummaries = buildRecentSessionPromptSummaries(
      visibleRecentSessions,
      isMetric,
    );

    return buildAiAssistantPromptLink(
      buildLiftRecentSessionsReviewPrompt({
        liftType,
        startDate: oldestSession?.sessionDate,
        endDate: newestSession?.sessionDate,
        sessionCount: visibleRecentSessions.length,
        sessionSummaries,
      }),
    );
  }, [isMetric, liftType, visibleRecentSessions]);

  if (!isProgressDone) {
    return <MostRecentSessionCardSkeleton />;
  }

  const prevDate = () => {
    const sessionDate = singleSession?.sessionDate;
    if (!sessionDate) return;
    if (parsedData) {
      const currentIndex = parsedData.findIndex(
        (entry) => entry.date === sessionDate,
      );
      for (let i = currentIndex - 1; i >= 0; i--) {
        if (parsedData[i].date !== sessionDate) {
          setHighlightDate(parsedData[i].date);
          break;
        }
      }
    }
  };

  const nextDate = () => {
    const sessionDate = singleSession?.sessionDate;
    if (!sessionDate) return;
    if (parsedData) {
      const currentIndex = parsedData.findIndex(
        (entry) => entry.date === sessionDate,
      );
      for (let i = currentIndex + 1; i < parsedData.length; i++) {
        if (parsedData[i].date !== sessionDate) {
          setHighlightDate(parsedData[i].date);
          break;
        }
      }
    }
  };

  const showMultipleSessions = liftType && recentSessions.length > 0;

  if (showMultipleSessions) {
    const titlePrefix = `Recent ${liftType} sessions`;
    return (
      <TooltipProvider delayDuration={300} skipDelayDuration={1000}>
        <Card ref={cardRef} className="rounded-xl border">
          <CardHeader className="pb-1.5">
            <div className="flex items-start justify-between gap-4">
              <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                {dataSource === "demo" && <DemoModeBadge size="sm" />}
                {titlePrefix}
              </CardTitle>
              <AiReviewActions
                aiReviewLink={aiReviewLink}
                contentRef={cardRef}
                copyText={recentSessionCopyText}
              />
              <span
                className="text-muted-foreground absolute top-6 right-6 hidden text-xs font-medium tracking-wide italic"
                data-copy-only
              >
                strengthjourneys.xyz
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              {visibleRecentSessions.map(
                ({ sessionDate, analyzedSessionLifts }, sessionIndex) => {
                  const liftEntries = Object.entries(analyzedSessionLifts);
                  if (liftEntries.length === 0) return null;
                  return (
                    <motion.div
                      key={sessionDate}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        delay: sessionIndex * 0.04,
                        duration: 0.2,
                      }}
                      className={
                        mobileCap !== null && sessionIndex >= mobileCap
                          ? "hidden rounded-lg md:block"
                          : "rounded-lg"
                      }
                    >
                      {liftEntries.map(([lt, workouts]) => (
                        <SessionExerciseBlock
                          key={lt}
                          variant="compact"
                          liftType={lt}
                          workouts={workouts}
                          e1rmFormula={e1rmFormula}
                          hideSvg
                          hasBioData={hasBioData}
                          standards={standards}
                          sessionDate={sessionDate}
                          age={age}
                          bodyWeight={bodyWeight}
                          sex={sex}
                          isMetric={isMetric}
                          label={getReadableDateString(sessionDate, true)}
                          labelHref={`/log?date=${sessionDate}`}
                        />
                      ))}
                    </motion.div>
                  );
                },
              )}
              {(visibleCount < recentSessions.length ||
                (mobileCap !== null && mobileCap < recentSessions.length)) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className={`text-muted-foreground mt-1 self-start ${
                    visibleCount < recentSessions.length ? "" : "md:hidden"
                  }`}
                  data-copy-exclude
                  onClick={() => {
                    const onPhone =
                      mobileCap !== null &&
                      window.matchMedia("(max-width: 767px)").matches;
                    setHasAskedForMore(true);
                    setVisibleCount((c) => (onPhone ? mobileCap + 1 : c + 1));
                  }}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Show one more session
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </TooltipProvider>
    );
  }

  const sessionDate = singleSession?.sessionDate;
  const analyzedSessionLifts = singleSession?.analyzedSessionLifts;
  const isWithinLastMonth =
    sessionDate &&
    differenceInDays(new Date(), new Date(sessionDate + "T00:00:00")) <= 30;
  const titlePrefix = sessionDate
    ? isLastDate
      ? "Most recent session"
      : isWithinLastMonth
        ? "Recent session"
        : "Session"
    : "Most recent session";

  if (!sessionDate || !analyzedSessionLifts) {
    return (
      <Card className="rounded-xl border">
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            {dataSource === "demo" && <DemoModeBadge size="sm" />}
            {titlePrefix}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="bg-muted/30 text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
            {liftType
              ? `No ${liftType} sessions logged yet.`
              : "No sessions logged yet."}
          </p>
        </CardContent>
      </Card>
    );
  }

  const liftEntries = Object.entries(analyzedSessionLifts);
  if (liftEntries.length === 0) {
    return (
      <Card className="rounded-xl border">
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            {dataSource === "demo" && <DemoModeBadge size="sm" />}
            {titlePrefix}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="bg-muted/30 text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
            {liftType
              ? `No ${liftType} workouts for the most recent date.`
              : "No workouts available for the most recent date."}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={1000}>
      <Card className="rounded-xl border">
        <CardHeader className="pb-2">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-4">
            <div className="min-w-0 flex-1">
              <CardTitle className="flex flex-wrap items-center gap-2 text-lg leading-tight">
                {dataSource === "demo" && <DemoModeBadge size="sm" />}
                {titlePrefix} — {getReadableDateString(sessionDate, true)}
              </CardTitle>
            </div>
            <div className="flex shrink-0 items-center gap-2 md:gap-6">
              <div className="bg-muted/30 flex items-center gap-0.5 rounded-lg border p-0.5 md:gap-3 md:px-1.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      aria-label="Previous session"
                      onClick={prevDate}
                      disabled={isFirstDate}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Previous session</p>
                  </TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      aria-label="Next session"
                      onClick={nextDate}
                      disabled={isLastDate}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Next session</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4 xl:flex-row xl:flex-wrap xl:items-stretch">
            {liftEntries.map(([lt, workouts], index) => (
              <motion.div
                key={lt}
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.06, duration: 0.25 }}
                className="w-full min-w-0 xl:min-w-[200px] xl:[flex-grow:var(--session-grow)] xl:basis-[200px]"
                style={{
                  "--session-grow": Math.max(1, Math.ceil(workouts.length / 3)),
                }}
              >
                <SessionExerciseBlock
                  variant="compact"
                  liftType={lt}
                  workouts={workouts}
                  e1rmFormula={e1rmFormula}
                  hasBioData={hasBioData}
                  standards={standards}
                  sessionDate={sessionDate}
                  age={age}
                  bodyWeight={bodyWeight}
                  sex={sex}
                  isMetric={isMetric}
                />
              </motion.div>
            ))}
          </div>
        </CardContent>
      </Card>
    </TooltipProvider>
  );
}

// Skeleton placeholder shown while MostRecentSessionCard waits for data to be ready.
function MostRecentSessionCardSkeleton() {
  return (
    <Card className="rounded-xl border">
      <CardHeader className="px-4 py-2 pb-1.5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Skeleton className="h-5 w-40" />
          </div>
          <div className="hidden items-center gap-2 md:flex">
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pt-1 pb-3">
        <div className="flex flex-col gap-2 xl:flex-row xl:flex-wrap xl:items-stretch">
          <div className="bg-muted/30 min-w-[160px] flex-1 rounded-lg border px-3 py-2">
            <Skeleton className="mb-2 h-4 w-32" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function buildRecentSessionPromptSummaries(sessions, isMetric) {
  return sessions
    .map(({ sessionDate, analyzedSessionLifts }) => {
      const setText = Object.values(analyzedSessionLifts || {})
        .flatMap((workouts) => formatWorkoutsForPrompt(workouts, isMetric))
        .join(", ");

      return setText ? `${sessionDate}: ${setText}` : null;
    })
    .filter(Boolean);
}

function buildRecentSessionsCopyText(liftType, sessions, isMetric) {
  const sessionLines = sessions.map(({ sessionDate, analyzedSessionLifts }) => {
    const setText = Object.values(analyzedSessionLifts || {})
      .flatMap((workouts) => formatWorkoutsForPrompt(workouts, isMetric))
      .join("; ");
    return `${getReadableDateString(sessionDate, true)}: ${setText}`;
  });

  return [`Recent ${liftType} sessions`, "", ...sessionLines].join("\n");
}

function formatWorkoutsForPrompt(workouts = [], isMetric) {
  return getConsecutiveWorkoutGroups(workouts).map((group) => {
    const firstWorkout = workouts[group[0]];
    const count = group.length;
    const { value: weightValue, unit: weightUnit } = getDisplayWeight(
      firstWorkout,
      isMetric ?? false,
    );
    // A miss reads "Missed 205kg", never the ambiguous "0@205kg".
    const setText = formatSetText({
      reps: firstWorkout.reps,
      weight: weightValue,
      unit: weightUnit,
      count,
    });
    const markers = [];

    const lifetimeRanking = getBestRanking(group, workouts, "lifetimeRanking");
    if (lifetimeRanking != null) {
      markers.push(
        `lifetime PR rank #${lifetimeRanking + 1} for ${firstWorkout.reps} reps`,
      );
    }
    const yearlyRanking = getBestRanking(group, workouts, "yearlyRanking");
    if (yearlyRanking != null) {
      markers.push(
        `12-month PR rank #${yearlyRanking + 1} for ${firstWorkout.reps} reps`,
      );
    }

    group.forEach((index, groupIndex) => {
      const note = workouts[index]?.notes?.trim();
      if (!note) return;
      markers.push(
        count > 1 ? `set ${groupIndex + 1} note: ${note}` : `note: ${note}`,
      );
    });

    return markers.length ? `${setText} (${markers.join(", ")})` : setText;
  });
}

function getBestRanking(group, workouts, rankingKey) {
  const rankings = group
    .map((index) => workouts[index]?.[rankingKey])
    .filter((ranking) => Number.isInteger(ranking) && ranking >= 0);
  return rankings.length > 0 ? Math.min(...rankings) : null;
}
