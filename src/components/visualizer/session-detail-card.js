/**
 * Renders a single-session drilldown card that stays in sync with the hovered
 * visualizer date while preserving session-specific cached copy per linked sheet.
 */
import { useMemo } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { useReadLocalStorage } from "usehooks-ts";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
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
import { SessionCommentary } from "@/components/session-commentary";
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
                {analyzedSessionLifts && !isStarterSampleStage && (
                  <SessionCommentary
                    sessionDate={sessionDate}
                    workouts={analyzedSessionLifts}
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
