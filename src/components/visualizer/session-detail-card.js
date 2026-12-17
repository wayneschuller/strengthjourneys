/**
 * Renders a single-session drilldown card that stays in sync with the hovered
 * visualizer date while preserving session-specific cached copy per linked sheet.
 */
import { useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { useLocalStorage, useReadLocalStorage } from "usehooks-ts";
import { isOwnData, useUserLiftingData } from "@/hooks/use-userlift-data";
import {
  useAthleteBio,
  getStrengthLevelForWorkouts,
  getStandardForLiftDate,
  STRENGTH_LEVEL_EMOJI,
} from "@/hooks/use-athlete-biodata";
import {
  LOCAL_STORAGE_KEYS,
  getSheetScopedStorageKey,
} from "@/lib/localStorage-keys";
import { GOOGLE_SHEETS_ICON_URL } from "@/lib/sheet/google-sheets-icon";
import { Skeleton } from "@/components/ui/skeleton";

import { Button } from "@/components/ui/button";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from "@/components/ui/card";

import {
  TooltipProvider,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import {
  getAnalyzedSessionLifts,
  getAverageLiftSessionTonnageFromPrecomputed,
} from "@/lib/processing-utils";
import { MEET_LIFTS } from "@/lib/meet-detection";
import { getReadableDateString } from "@/lib/date-utils";
import { LoaderCircle, ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { SessionExerciseBlock } from "@/components/home-dashboard/session-exercise-block";
import { DemoModeBadge } from "@/components/demo-mode-badge";
import { MeetDayCompactBanner } from "@/components/log/meet-day-banner";
import { MEET_GOLD } from "@/components/meet-medal";

// "Latest Session" when on the most recent date.
// "Feb 6 Session" for an earlier date in the current year.
// "Feb 6, 2024 Session" for a date in a previous year.
function getSessionCardTitle(sessionDate, isLastDate) {
  if (isLastDate || !sessionDate) return "Latest Session";
  const sessionYear = parseInt(sessionDate.substring(0, 4), 10);
  const currentYear = new Date().getFullYear();
  const d = new Date(sessionDate + "T00:00:00");
  if (sessionYear === currentYear) return `${format(d, "MMM d")} Session`;
  return `${format(d, "MMM d, yyyy")} Session`;
}

/**
 * Displays a detailed analysis of a single workout session. Shows exercises with sets,
 * PR indicators, tonnage comparison vs last year, and a creative session rating.
 * Both the E1RM and tonnage charts drive the selected date on hover.
 *
 * @param {Object} props
 * @param {string|null} [props.highlightDate=null] - ISO date string (YYYY-MM-DD) for the session
 *   to display. When null, defaults to the most recent session in parsedData.
 * @param {function(string)} props.setHighlightDate - Callback to update the displayed session date.
 *   Called when user clicks prev/next or when parent (e.g. Visualizer) wants to sync.
 */
export function SessionDetailCard({
  highlightDate = null,
  setHighlightDate,
  dashboardStage = "established",
  dataMaturityStage = "mature",
  sessionCount = 0,
}) {
  const {
    dataSource,
    parsedData,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    sessionTonnageLookup,
    sheetInfo,
    isValidating,
    meetDays,
  } = useUserLiftingData();
  const { age, bodyWeight, sex, standards, isMetric, bodyweightSeries } =
    useAthleteBio();
  const e1rmFormula =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
      initializeWithValue: false,
    }) ?? "Brzycki";
  const hasBioData =
    age && bodyWeight && standards && Object.keys(standards).length > 0;

  const ratingKey = getSheetScopedStorageKey(
    LOCAL_STORAGE_KEYS.SESSION_RATING_CACHE,
    dataSource === "sheet" ? sheetInfo?.ssid : "import",
  );
  const hasLoggedSessions = useMemo(
    () => Array.isArray(parsedData) && parsedData.length > 0,
    [parsedData],
  );
  const isStarterSampleStage = dashboardStage === "starter_sample";
  const showPerLiftTonnage = dashboardStage === "established";

  const sessionDate = highlightDate || parsedData?.at(-1)?.date;
  const isFirstDate = hasLoggedSessions && sessionDate === parsedData[0].date;
  const isLastDate = sessionDate === parsedData?.at(-1)?.date;

  const analyzedSessionLifts = useMemo(() => {
    if (!sessionDate || !parsedData) return null;

    return getAnalyzedSessionLifts(
      sessionDate,
      parsedData,
      topLiftsByTypeAndReps,
      topLiftsByTypeAndRepsLast12Months,
    );
  }, [
    sessionDate,
    parsedData,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
  ]);

  const perLiftTonnageStats = useMemo(() => {
    if (!analyzedSessionLifts || !sessionDate || !sessionTonnageLookup)
      return null;

    return Object.fromEntries(
      Object.entries(analyzedSessionLifts).map(([liftType, workouts]) => {
        const nativeUnitType = workouts?.[0]?.unitType ?? "lb";
        const currentLiftTonnage =
          sessionTonnageLookup.sessionTonnageByDateAndLift?.[sessionDate]?.[
            liftType
          ]?.[nativeUnitType] ??
          workouts.reduce(
            (sum, workout) => sum + (workout.weight ?? 0) * (workout.reps ?? 0),
            0,
          );
        const { average: avgLiftTonnage, sessionCount } =
          getAverageLiftSessionTonnageFromPrecomputed(
            sessionTonnageLookup.sessionTonnageByDateAndLift,
            sessionTonnageLookup.allSessionDates,
            sessionDate,
            liftType,
            nativeUnitType,
          );

        return [
          liftType,
          {
            currentLiftTonnage,
            avgLiftTonnage,
            sessionCount,
            pctDiff:
              avgLiftTonnage > 0
                ? ((currentLiftTonnage - avgLiftTonnage) / avgLiftTonnage) * 100
                : null,
            unitType: nativeUnitType,
          },
        ];
      }),
    );
  }, [analyzedSessionLifts, sessionDate, sessionTonnageLookup]);

  // devLog(analyzedSessionLifts);

  const meetDay = (sessionDate && meetDays?.get(sessionDate)) || null;

  const prevDate = () => {
    if (!parsedData || !sessionDate) return;

    // Find the index of the current session date
    const currentIndex = parsedData.findIndex(
      (entry) => entry.date === sessionDate,
    );

    // Iterate backward to find the previous unique date
    for (let i = currentIndex - 1; i >= 0; i--) {
      if (parsedData[i].date !== sessionDate) {
        setHighlightDate(parsedData[i].date); // Update the highlight date
        break;
      }
    }
  };

  const nextDate = () => {
    if (!parsedData || !sessionDate) return;

    // Find the index of the current session date
    const currentIndex = parsedData.findIndex(
      (entry) => entry.date === sessionDate,
    );

    // Iterate forward to find the next unique date
    for (let i = currentIndex + 1; i < parsedData.length; i++) {
      if (parsedData[i].date !== sessionDate) {
        setHighlightDate(parsedData[i].date); // Update the highlight date
        break;
      }
    }
  };

  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={1000}>
      <Card
        className="flex h-full flex-col overflow-hidden transition-colors"
        // A meet day rings the whole card in the meet gold.
        style={
          meetDay
            ? {
                borderColor: `color-mix(in srgb, ${MEET_GOLD} 55%, transparent)`,
              }
            : undefined
        }
      >
        <CardHeader className="pb-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <CardTitle className="flex flex-wrap items-center gap-2">
                {dataSource === "demo" && <DemoModeBadge size="sm" />}
                {getSessionCardTitle(sessionDate, isLastDate)}
                {isValidating && (
                  <LoaderCircle className="text-muted-foreground inline-flex h-4 w-4 animate-spin" />
                )}
              </CardTitle>
              <CardDescription className="mt-1">
                {!hasLoggedSessions &&
                  (dataMaturityStage === "no_sessions"
                    ? "Your first session will appear here as soon as you log a set."
                    : "This card will populate automatically as your sessions roll in.")}
                {hasLoggedSessions &&
                  analyzedSessionLifts &&
                  isStarterSampleStage &&
                  "Starter sample data. Open your sheet and replace this row with your real training."}
                {hasLoggedSessions &&
                  analyzedSessionLifts &&
                  !isStarterSampleStage &&
                  isLastDate &&
                  getReadableDateString(sessionDate, true)}
                {analyzedSessionLifts &&
                  isOwnData(dataSource) &&
                  !isStarterSampleStage && (
                    <SessionRating
                      key={ratingKey}
                      storageKey={ratingKey}
                      sessionDate={sessionDate}
                      workouts={analyzedSessionLifts}
                      meetDay={meetDay}
                      isLastDate={isLastDate}
                      strengthContext={
                        hasBioData
                          ? {
                              standards,
                              e1rmFormula,
                              sessionDate,
                              age,
                              bodyWeight,
                              sex,
                              isMetric,
                              bodyweightSeries,
                            }
                          : null
                      }
                    />
                  )}
              </CardDescription>
            </div>
            <div className="bg-muted/30 flex shrink-0 items-center gap-0.5 rounded-lg border p-0.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label="Previous session"
                    onClick={prevDate}
                    disabled={isValidating || isFirstDate || !hasLoggedSessions}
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
                    disabled={isValidating || isLastDate || !hasLoggedSessions}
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
        </CardHeader>
        <CardContent className="flex-1 space-y-4 pt-0">
          {meetDay && hasLoggedSessions && (
            <MeetDayCompactBanner
              meetDay={meetDay}
              sessionDate={sessionDate}
              isMetric={isMetric}
            />
          )}
          {!hasLoggedSessions && (
            <p className="bg-muted/30 text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
              Start simple: use the Log page to add one training session. Your
              Google Sheet will stay in sync with the units you choose.
            </p>
          )}
          {hasLoggedSessions && !analyzedSessionLifts && (
            <Skeleton className="h-[50vh] rounded-lg" />
          )}
          {analyzedSessionLifts &&
            (Object.keys(analyzedSessionLifts).length > 0 ? (
              <div className="space-y-4">
                {Object.entries(analyzedSessionLifts).map(
                  ([liftType, workouts]) => (
                    <SessionExerciseBlock
                      key={liftType}
                      variant="compact"
                      liftType={liftType}
                      workouts={workouts}
                      perLiftTonnageStats={perLiftTonnageStats}
                      showPerLiftTonnage={showPerLiftTonnage}
                      hasBioData={hasBioData}
                      standards={standards}
                      e1rmFormula={e1rmFormula}
                      sessionDate={sessionDate}
                      age={age}
                      bodyWeight={bodyWeight}
                      sex={sex}
                      isMetric={isMetric}
                    />
                  ),
                )}
                {isStarterSampleStage && sheetInfo?.url && (
                  <div className="border-primary/20 bg-primary/5 rounded-lg border p-4">
                    <div className="flex flex-col gap-4">
                      <div className="space-y-1">
                        <p className="text-foreground text-sm font-semibold">
                          This session is starter sample data
                        </p>
                        <p className="text-muted-foreground text-sm">
                          Open your Google Sheet, replace this row with your own
                          first workout, and add future sessions as new rows.
                          The dashboard will refresh from there.
                        </p>
                      </div>
                      <div className="text-muted-foreground grid gap-2 text-sm sm:grid-cols-3">
                        <p className="bg-background/80 rounded-md border px-3 py-2">
                          1. Open the sheet
                        </p>
                        <p className="bg-background/80 rounded-md border px-3 py-2">
                          2. Edit the sample row
                        </p>
                        <p className="bg-background/80 rounded-md border px-3 py-2">
                          3. Add new sessions as you train
                        </p>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-muted-foreground text-xs">
                          Tip: keep your latest session near the top so the log
                          stays easy to update.
                        </p>
                        <Button asChild className="shrink-0">
                          <a
                            href={sheetInfo.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <img
                              src={GOOGLE_SHEETS_ICON_URL}
                              alt=""
                              className="h-4 w-4 shrink-0"
                              aria-hidden
                            />
                            Open Google Sheet
                          </a>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="bg-muted/30 text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
                No workouts available for the most recent date.
              </p>
            ))}
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-4 pt-0">
          {dataSource === "sheet" && hasLoggedSessions && sessionDate && (
            <Button asChild variant="outline" className="gap-2">
              <Link href={`/log?date=${sessionDate}`}>
                <Eye className="h-4 w-4" />
                View Session Details
              </Link>
            </Button>
          )}
        </CardFooter>
      </Card>
    </TooltipProvider>
  );
}

// --- Supporting components and functions ---

// Remount on sheet changes so a previous sheet's cache can never supply the
// first render. Within a sheet, keep the phrase history across chart hovers.
function SessionRating({
  storageKey,
  sessionDate,
  workouts,
  meetDay,
  isLastDate,
  strengthContext,
}) {
  const lastChoice = useRef({});
  // Browsing two dates older than the saved 200 would otherwise evict
  // each in turn. Keep displaced comments until the card unmounts.
  const displaced = useRef(new Map());
  const [cache, setCache] = useLocalStorage(
    storageKey,
    {},
    { initializeWithValue: false },
  );
  const { fact, category, tupleCount, highlight } = useMemo(
    () => describeSession(workouts, meetDay),
    [workouts, meetDay],
  );
  const comment = matchingComment(cache?.[sessionDate], tupleCount, category);

  useEffect(() => {
    if (!tupleCount || comment) return;

    // The functional update sees saved choices even on the first render,
    // while the hook is still hydrating its initial empty snapshot.
    setCache((previous) => {
      if (matchingComment(previous?.[sessionDate], tupleCount, category))
        return previous;

      const remembered = matchingComment(
        displaced.current.get(sessionDate),
        tupleCount,
        category,
      );
      displaced.current.delete(sessionDate);
      const next = {
        ...previous,
        [sessionDate]: {
          tupleCount,
          category,
          comment: remembered ?? pickComment(category, lastChoice.current),
        },
      };
      const dates = Object.keys(next);
      if (dates.length > 200) {
        const oldest = dates.filter((date) => date !== sessionDate).sort();
        for (const date of oldest.slice(0, dates.length - 200)) {
          displaced.current.set(date, next[date]);
          delete next[date];
        }
      }
      return next;
    });
  }, [comment, sessionDate, tupleCount, category, setCache]);

  if (!tupleCount) return null;
  const strength =
    highlight && strengthContext
      ? getHighlightStrength(highlight, strengthContext)
      : null;
  const line = [strength, fact, comment].filter(Boolean).join(" ");
  return isLastDate ? ` · ${line}` : line;
}

// Only save the random part. Keep the lift and rank live so an edited set
// or a new best elsewhere in the log can't leave an old claim on screen.
function matchingComment(entry, tupleCount, category) {
  return entry?.tupleCount === tupleCount && entry.category === category
    ? entry.comment
    : null;
}

function describeSession(workouts, meetDay) {
  const sets = Object.values(workouts).flat();
  const completed = sets.filter((set) => set.reps > 0);
  const tupleCount = sets.length;
  if (meetDay) return describeMeet(meetDay, tupleCount);
  if (!completed.length) {
    return {
      tupleCount,
      fact:
        tupleCount === 1
          ? "One attempt logged."
          : `${tupleCount} attempts logged.`,
      category: "attempt",
    };
  }

  // Ranks are zero-based within each lift and rep count. A set can have
  // been a PR on the day even if it has since fallen out of both lists.
  const lifetime = bestRankedSet(completed, "lifetimeRanking");
  const recent = bestRankedSet(completed, "yearlyRanking");
  // A ramp up to a record can include several PRs for the same rep count.
  const historical = completed.findLast((set) => set.isHistoricalPR);
  const best = (highlight, result, category) => ({
    tupleCount,
    highlight,
    category,
    fact: `${highlight.liftType} × ${highlight.reps} — ${result}.`,
  });

  if (lifetime?.lifetimeRanking === 0)
    return best(lifetime, "all-time best", "best");
  if (recent?.yearlyRanking === 0)
    return best(recent, "best in the last 12 months", "best");
  if (historical) return best(historical, "a PR on the day", "historical");
  if (lifetime)
    return best(
      lifetime,
      `#${lifetime.lifetimeRanking + 1} all-time`,
      "ranked",
    );
  if (recent)
    return best(
      recent,
      `#${recent.yearlyRanking + 1} in the last 12 months`,
      "ranked",
    );

  const count = completed.length;
  const lifts = new Set(completed.map((set) => set.liftType));
  const volume = count === 1 ? "1 set" : `${count} sets`;
  return {
    tupleCount,
    fact:
      lifts.size === 1
        ? `${completed[0].liftType} · ${volume}.`
        : `${volume} across ${lifts.size} lifts.`,
    category: count <= 5 ? "short" : "training",
  };
}

// The banner already lists the meet name, weights and total. Highlight
// singles that were records on the day, even if beaten since. Count each
// discipline once, regardless of how many attempts set a new mark.
function describeMeet({ topSets }, tupleCount) {
  const records = MEET_LIFTS.filter(({ liftType }) => {
    const set = topSets[liftType];
    return set?.reps === 1 && set.isHistoricalPR;
  }).map(({ name }) => name.toLowerCase());

  if (records.length) {
    const lifts = new Intl.ListFormat("en").format(records);
    return {
      tupleCount,
      fact: `Meet day · ${records.length === 1 ? "PR" : "PRs"} in the ${lifts}.`,
      category: "meetPR",
    };
  }

  return {
    tupleCount,
    fact: "Meet day.",
    category: Object.keys(topSets).length ? "meet" : "meetAttempt",
  };
}

function bestRankedSet(sets, field) {
  return sets.reduce((best, set) => {
    const rank = set[field];
    if (!Number.isInteger(rank) || rank < 0 || rank >= 20) return best;
    return !best || rank < best[field] ? set : best;
  }, null);
}

// Only describe the strength of the featured set, even if another lift
// in the same workout reached a higher standard.
function getHighlightStrength(set, context) {
  const {
    age,
    sessionDate,
    bodyWeight,
    sex,
    isMetric,
    bodyweightSeries,
    e1rmFormula,
    standards,
  } = context;
  const { liftType } = set;
  const standard =
    getStandardForLiftDate(
      age,
      sessionDate,
      bodyWeight,
      sex,
      liftType,
      isMetric,
      bodyweightSeries,
    ) ?? standards[liftType];
  if (!standard) return null;
  const result = getStrengthLevelForWorkouts(
    [set],
    liftType,
    { [liftType]: standard },
    e1rmFormula,
    isMetric,
  );
  const tier = result?.rating;
  return tier === "Advanced" || tier === "Elite"
    ? `${STRENGTH_LEVEL_EMOJI[tier]} ${tier} ·`
    : null;
}

function pickComment(category, lastChoice) {
  const choices = comments[category];
  const last = lastChoice[category];
  let index = Math.floor(
    Math.random() * (choices.length - (last === undefined ? 0 : 1)),
  );
  if (last !== undefined && index >= last) index++;
  lastChoice[category] = index;
  return choices[index];
}

const comments = {
  meetPR: [
    "Saved the best for the platform.",
    "Talk about timing.",
    "That’s one for the scrapbook.",
  ],
  meet: [
    "All those training days led here.",
    "Nothing quite like the platform.",
    "Remember those warm-up room nerves?",
  ],
  meetAttempt: [
    "It takes guts to step onto the platform.",
    "Showing up to compete counts.",
  ],
  best: [
    "Ring the bell!",
    "Get this lifter a steak.",
    "That one goes on the fridge.",
    "Chalk up a win.",
    "Worth a little victory lap.",
  ],
  historical: [
    "Remember that one?",
    "A good day under the bar.",
    "One for the scrapbook.",
    "That was the mark to beat.",
  ],
  ranked: [
    "That’s good company.",
    "A keeper.",
    "Right up there.",
    "Arnold nods approvingly.",
  ],
  short: [
    "Short and sweet.",
    "Quality time with the iron.",
    "A little iron goes a long way.",
    "Straight to the point.",
  ],
  training: [
    "Another brick in the wall.",
    "Protein time.",
    "That’s a shift.",
    "The work behind the PRs.",
    "Chalk on the shirt again?",
  ],
  attempt: [
    "Some days the bar wins.",
    "We’ve all been there.",
    "The bar will be there next time.",
  ],
};
