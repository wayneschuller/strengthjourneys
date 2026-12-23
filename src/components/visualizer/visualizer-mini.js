/**
 * Single-lift E1RM visualizer used inside lift-specific detail pages.
 * Shares chart processing with the full visualizer so estimates stay aligned.
 */
import { ChartShare } from "@/components/share-preview";
import { useMemo, useRef } from "react";
import { useLiftColors } from "@/hooks/use-lift-colors";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useLocalStorage, useWindowSize } from "usehooks-ts";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

import {
  E1RMFormulaSelect,
  SingleLiftTooltipContent,
} from "@/components/visualizer/visualizer-utils";

import { Skeleton } from "@/components/ui/skeleton";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReferenceLine, ReferenceArea } from "recharts";

import {
  CHART_AXIS_PROPS,
  CHART_GRID_PROPS,
  ChartAreaGradient,
  ChartBandGradient,
  ChartGlowFilter,
  ChartInlineLabel,
  EDGE_LABEL_INSET,
  EDGE_LABEL_LIFT,
  TopPointMarkers,
  IsolatedSessions,
  chartActiveDotProps,
  chartCursorProps,
  e1rmMarkerLines,
  e1rmSessionDot,
  isE1rmSingle,
  formatWeightTick,
  getDateTickProps,
  getResponsiveLabelCount,
  interpolateDatedAreaPoints,
  LatestSessionMarker,
  MATCH_AREA_POINTS_BY_DATE,
  paddedDateDomain,
  renderMeetMarkers,
  renderYearDividers,
  selectTopPoints,
} from "@/components/visualizer/chart-visuals";

import {
  TimeRangeSelect,
  calculateThresholdDate,
  getTimeRangeDescription,
  snapTimeRangeToData,
} from "@/components/visualizer/time-range-select";

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { ChartContainer } from "@/components/ui/chart";

import {
  CartesianGrid,
  Area,
  AreaChart,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";

import {
  getYearLabels,
  processVisualizerData,
  shapeMiniE1rmSeries,
  withTrainingBreaks,
} from "@/components/visualizer/visualizer-processing";
import { MiniFeedbackWidget } from "@/components/feedback";
import { DemoModeBadge } from "@/components/demo-mode-badge";
import { AiReviewActions } from "@/components/ai-review-actions";
import {
  buildAiAssistantPromptLink,
  buildLiftChartReviewPrompt,
} from "@/lib/ai/review-prompts";

/**
 * E1RM over time chart for a single lift. Shows estimated 1RM progression with optional formula
 * and time range controls. Used on lift pages (e.g. /bench-press).
 *
 * @param {Object} props
 * @param {boolean} [props.dismissed] Hide the shared progress guide selection.
 * @param {string} [props.syncId] - Shared with the matching tonnage chart.
 * @param {string} [props.liftType] - Display name of the lift to chart (e.g. "Bench Press").
 */
export function VisualizerMini({ liftType, syncId, dismissed }) {
  const cardRef = useRef(null);
  const { parsedData, dataSource, isLoading, meetDays } = useUserLiftingData();
  const { getColor } = useLiftColors();
  const liftColor = getColor(liftType);

  const { isMetric, bodyWeight, standards, bodyWeightIsDefault } =
    useAthleteBio();

  // devLog(parsedData);

  const [storedTimeRange, setTimeRange] = useLocalStorage(
    LOCAL_STORAGE_KEYS.TIME_RANGE,
    "MAX", // MAX, 3M, 6M, 1Y, 2Y, 5Y etc.
    {
      initializeWithValue: false,
    },
  );
  // Snap up to the nearest period that has data for this lift, without
  // overwriting the user's global preference. Lets a "3M" power user keep
  // their setting while rare lifts transparently widen to whatever fits.
  const timeRange = useMemo(
    () => snapTimeRangeToData(parsedData, liftType, storedTimeRange),
    [parsedData, liftType, storedTimeRange],
  );

  const [e1rmFormula, setE1rmFormula] = useLocalStorage(
    LOCAL_STORAGE_KEYS.FORMULA,
    "Brzycki",
    {
      initializeWithValue: false,
    },
  );

  const [showStandards, setShowStandards] = useLocalStorage(
    LOCAL_STORAGE_KEYS.VIS_MINI_SHOW_STANDARDS,
    true,
    {
      initializeWithValue: false,
    },
  );

  const [showBodyweightMultiples, setShowBodyweightMultiples] = useLocalStorage(
    LOCAL_STORAGE_KEYS.VIS_MINI_SHOW_BODYWEIGHT_MULTIPLES,
    true,
    {
      initializeWithValue: false,
    },
  );

  // Used to hide the y-axis and other UI elements on smaller screens
  const { width } = useWindowSize({ initializeWithValue: false });

  const rangeFirstDate = calculateThresholdDate(timeRange, setTimeRange);
  const feedbackContextId = `visualizer_mini_${liftType
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")}`;

  const { dataset: sessionSeries, weightMax } = useMemo(
    () =>
      processVisualizerData(
        parsedData,
        e1rmFormula,
        [liftType],
        rangeFirstDate,
        isMetric,
        bodyWeight,
        bodyWeightIsDefault,
      ),
    [
      parsedData,
      e1rmFormula,
      liftType,
      rangeFirstDate,
      isMetric,
      bodyWeight,
      bodyWeightIsDefault,
    ],
  );

  // Five years of points on screen is the cutoff, measured from the series
  // itself. All time with a year of data stays detailed. All time with a
  // decade does not.
  const chartData = useMemo(
    () => shapeMiniE1rmSeries(sessionSeries, liftType),
    [sessionSeries, liftType],
  );

  const plotData = useMemo(() => withTrainingBreaks(chartData), [chartData]);

  // Scrubbing a long history should only read the hovered session.
  const setsByDate = useMemo(() => {
    const byDate = new Map();
    for (const lift of parsedData ?? []) {
      if (lift.liftType !== liftType) continue;
      if (!byDate.has(lift.date)) byDate.set(lift.date, []);
      byDate.get(lift.date).push(lift);
    }
    return byDate;
  }, [parsedData, liftType]);

  const yearLabels = getYearLabels(chartData);
  const dateTickProps = getDateTickProps(chartData);

  // Two-line rep/weight annotations need a little more room than tonnage's
  // single values. Wide progress guides can tell more of the story, while the
  // selector's separation rule still rejects labels that would bunch together.
  const topPointCount = getResponsiveLabelCount(width, {
    max: 10,
    labelWidth: 150,
  });

  // The best sessions inside the selected time range, ranked, so the chart always
  // highlights the high points of whatever window you are looking at. See
  // selectTopPoints for how the picks stay spread instead of clustering on one
  // peak week.
  const topPoints = useMemo(
    () =>
      selectTopPoints(chartData, (point) => point[liftType], {
        count: topPointCount,
        spread: true,
      }),
    [chartData, liftType, topPointCount],
  );

  // Only a session that is really the latest gets the mark. Shaping can drop an
  // absurdly light final session, which leaves an older point at the line's end.
  const latestPoint = useMemo(() => {
    const plotted = chartData?.[chartData.length - 1];
    const logged = sessionSeries?.findLast((point) =>
      Number.isFinite(point?.[liftType]),
    );
    return plotted && plotted.date === logged?.date ? plotted : null;
  }, [chartData, sessionSeries, liftType]);

  const peak = topPoints[0];
  const strengthRanges = standards?.[liftType] || null;

  // The chart ceiling must cover the data AND the highest visible strength
  // standard so reference lines don't get clipped.  The old hardcoded
  // Math.max(100, ...) crushed lighter lifts into the bottom of the chart.
  // Keep the headroom tight so the line fills the frame and the progression
  // looks like a climb; small screens get a bit more room for value labels.
  const dataBasedMax = weightMax * (width > 1280 ? 1.15 : 1.35);
  const roundedMaxWeightValue = dataBasedMax;

  // Dynamic tick spacing based on the data range so lighter lifts get
  // a readable Y-axis instead of 50kg jumps that compress everything.
  const dataRange = roundedMaxWeightValue - 0; // min is 0 in this chart
  let tickJump;
  if (dataRange <= 30) tickJump = 5;
  else if (dataRange <= 60) tickJump = 10;
  else if (dataRange <= 150) tickJump = 20;
  else if (dataRange <= 300) tickJump = isMetric ? 50 : 50;
  else tickJump = isMetric ? 50 : 100;

  // Semantic color progression: cool (easy) → warm (elite). Works across all themes.
  const strengthStandardColors = {
    physicallyActive: "#3b82f6", // blue-500
    beginner: "#22c55e", // green-500
    intermediate: "#f59e0b", // amber-500
    advanced: "#f97316", // orange-500
    elite: "#ef4444", // red-500
  };
  const strengthStandardLabels = {
    physicallyActive: "Physically Active",
    beginner: "Beginner",
    intermediate: "Intermediate",
    advanced: "Advanced",
    elite: "Elite",
  };

  // Show all standards the user has reached + exactly one next target.
  // No point showing Elite to a beginner — keep the chart focused and motivating.
  const orderedStandardKeys = [
    "physicallyActive",
    "beginner",
    "intermediate",
    "advanced",
    "elite",
  ];
  const orderedStandards = strengthRanges
    ? orderedStandardKeys
        .map((key) => ({ key, val: strengthRanges[key] }))
        .filter((s) => s.val != null)
    : [];
  const nextStandardIndex = orderedStandards.findIndex(
    (s) => weightMax < s.val,
  );
  const visibleStandardCount =
    nextStandardIndex === -1 ? orderedStandards.length : nextStandardIndex + 1;
  const visibleStandards = orderedStandards.slice(0, visibleStandardCount);
  // One switch for the lines, their labels and the room session labels leave
  // for them, so the three can't disagree about whether standards are on.
  const standardsShown =
    Boolean(strengthRanges) && showStandards && width > 768;
  const standardUnit = isMetric ? "kg" : "lb";
  const standardLabelText = ({ key, val }) =>
    `${strengthStandardLabels[key]} (${val}${standardUnit})`;
  // Bands: one per zone the user has passed through (not including the next target's zone)
  const visibleBandCount =
    nextStandardIndex === -1 ? orderedStandards.length : nextStandardIndex;

  // Ensure the chart ceiling covers the highest visible standard (with padding)
  const highestVisibleStandard =
    visibleStandards.length > 0
      ? visibleStandards[visibleStandards.length - 1].val
      : 0;
  const effectiveMax = Math.max(
    roundedMaxWeightValue,
    highestVisibleStandard * 1.15,
  );

  const bodyweightMultipleLines =
    showBodyweightMultiples && bodyWeight > 0 && width >= 1280
      ? [0.5, 1.0, 1.5, 2.0, 2.5, 3.0]
          .map((multiple) => ({
            multiple,
            weightValue: Math.round(multiple * bodyWeight),
          }))
          .filter(
            ({ weightValue }) =>
              weightValue > 0 && weightValue <= roundedMaxWeightValue,
          )
      : [];

  const chartSummaryLines = useMemo(
    () =>
      buildMiniChartSummary({ chartData, liftType, e1rmFormula, topPoints }),
    [chartData, e1rmFormula, liftType, topPoints],
  );
  const aiReviewLink = useMemo(() => {
    if (chartData.length === 0) return null;
    return buildAiAssistantPromptLink(
      buildLiftChartReviewPrompt({
        liftType,
        formula: e1rmFormula,
        startDate: chartData[0].date,
        endDate: chartData[chartData.length - 1].date,
        summaryLines: chartSummaryLines,
      }),
    );
  }, [chartData, chartSummaryLines, e1rmFormula, liftType]);

  return (
    <Card ref={cardRef} className="">
      {/* One row at every width: title left, time range right. */}
      <CardHeader className="flex flex-row items-center gap-3 space-y-0 border-b py-4 sm:py-5">
        <div className="grid min-w-0 flex-1 gap-1 text-pretty">
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg leading-tight sm:text-2xl sm:leading-none">
            {dataSource === "demo" && <DemoModeBadge />}
            {/* The full name leaves a phone no room for the time range. */}
            <span className="sm:hidden">{liftType} E1RM</span>
            <span className="hidden sm:inline">
              {liftType} Estimated One Rep Maxes
            </span>
          </CardTitle>
          <CardDescription>
            {getTimeRangeDescription(rangeFirstDate, parsedData)}
          </CardDescription>
        </div>
        {peak && latestPoint && (
          <div className="mr-4 hidden items-center gap-5 text-sm tabular-nums lg:flex">
            {[
              ["Latest session", latestPoint],
              [
                timeRange === "MAX" ? "Lifetime best" : "Best in range",
                peak.point,
              ],
            ].map(([label, point]) => (
              <div key={label} className="grid gap-0.5">
                <span className="text-muted-foreground text-xs">{label}</span>
                <span className="text-xl leading-tight font-semibold">
                  {point[liftType]}
                  <span className="text-sm">{point.displayUnit}</span>
                </span>
                <time
                  className="text-muted-foreground text-xs"
                  dateTime={point.date}
                >
                  {new Date(point.rechartsDate).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </time>
              </div>
            ))}
          </div>
        )}
        {width > 768 && (
          <div
            className="flex flex-col items-stretch gap-1 xl:flex-row"
            data-copy-exclude
          >
            {strengthRanges && (
              <Button
                size="sm"
                variant={showStandards ? "secondary" : "outline"}
                aria-pressed={showStandards}
                onClick={() => setShowStandards(!showStandards)}
              >
                <Check
                  aria-hidden="true"
                  className={showStandards ? "" : "invisible"}
                />{" "}
                Standards
              </Button>
            )}
            {width >= 1280 && bodyWeight > 0 && (
              <Button
                size="sm"
                variant={showBodyweightMultiples ? "secondary" : "outline"}
                aria-pressed={showBodyweightMultiples}
                aria-label="Bodyweight multiples"
                title="Bodyweight multiples"
                onClick={() =>
                  setShowBodyweightMultiples(!showBodyweightMultiples)
                }
              >
                <Check
                  aria-hidden="true"
                  className={showBodyweightMultiples ? "" : "invisible"}
                />{" "}
                × BW
              </Button>
            )}
          </div>
        )}
        <div data-copy-exclude>
          <TimeRangeSelect
            timeRange={timeRange}
            setTimeRange={setTimeRange}
            liftType={liftType}
          />
        </div>
      </CardHeader>

      <CardContent className="pr-2 pl-0">
        {isLoading || !parsedData || width == null ? (
          <Skeleton className="h-[400px] w-full" />
        ) : (
          chartData && (
            <ChartContainer className="!aspect-auto h-[400px] [&_.recharts-wrapper]:outline-none">
              <AreaChart
                syncId={syncId}
                syncMethod="value"
                accessibilityLayer
                data={plotData}
                margin={{ left: 5, right: 20 }}
              >
                <CartesianGrid {...CHART_GRID_PROPS} />
                {/* Strength standard background bands — rendered first so they sit behind
                    the chart data. Only zones the user has passed through are shown;
                    the next unreached standard gets a line but no band beyond it. */}
                {standardsShown &&
                  Array.from({ length: visibleBandCount }, (_, i) => ({
                    y1: visibleStandards[i].val,
                    y2:
                      visibleStandards[i + 1]?.val ??
                      Math.max(100, roundedMaxWeightValue),
                    key: visibleStandards[i].key,
                  })).map(({ y1, y2, key }) => (
                    <ReferenceArea
                      key={`band-${y1}`}
                      y1={y1}
                      y2={y2}
                      fill={`url(#band-${key})`}
                      fillOpacity={1}
                      stroke="none"
                    />
                  ))}
                <XAxis
                  {...CHART_AXIS_PROPS}
                  dataKey="rechartsDate"
                  type="number"
                  scale="time"
                  domain={paddedDateDomain()}
                  {...dateTickProps.axisProps}
                />
                <YAxis
                  {...CHART_AXIS_PROPS}
                  domain={[0, effectiveMax]}
                  hide={width < 640}
                  tickFormatter={
                    (value) =>
                      formatWeightTick(value, chartData[0]?.displayUnit || "") // Default to first item's displayUnit
                  }
                  ticks={Array.from(
                    { length: Math.ceil(effectiveMax / tickJump) + 1 },
                    (v, i) => i * tickJump,
                  )}
                  // allowDataOverflow
                />
                <Tooltip
                  active={dismissed ? false : undefined}
                  content={(props) => (
                    <SingleLiftTooltipContent
                      {...props}
                      liftType={liftType}
                      setsByDate={setsByDate}
                      liftColor={liftColor}
                      isMetric={isMetric}
                      latestDate={latestPoint?.date}
                    />
                  )}
                  formatter={(value, name, props) =>
                    `${value} ${props.payload.displayUnit || ""}`
                  }
                  position={{ y: 180 }}
                  cursor={chartCursorProps(liftColor)} // Recharts tooltip cursor is the vertical reference line that follows the mouse
                />
                <defs>
                  <ChartAreaGradient id="fill" color={liftColor} />
                  <ChartGlowFilter id="e1rmGlow" />
                  {/* One band gradient per strength zone in view */}
                  {visibleStandards.map(({ key }) => (
                    <ChartBandGradient
                      key={`band-gradient-${key}`}
                      id={`band-${key}`}
                      color={strengthStandardColors[key]}
                    />
                  ))}
                </defs>
                <Area
                  key={liftType}
                  type="monotone"
                  dataKey={liftType}
                  stroke={liftColor}
                  name={liftType}
                  strokeWidth={2}
                  fill={`url(#fill)`}
                  fillOpacity={1}
                  filter="url(#e1rmGlow)" // soft halo around the line
                  // Short ranges have room to mark every session, labelled or
                  // not. Longer ones would turn the line into a string of beads.
                  dot={
                    ["3M", "6M"].includes(timeRange)
                      ? e1rmSessionDot(liftType, liftColor)
                      : false
                  }
                  activeDot={dismissed ? false : chartActiveDotProps(liftColor)}
                  animationDuration={900}
                  animationEasing="ease-out"
                  animationMatchBy={MATCH_AREA_POINTS_BY_DATE}
                  animationInterpolateFn={interpolateDatedAreaPoints}
                />
                <IsolatedSessions
                  rows={plotData}
                  dataKey={liftType}
                  color={liftColor}
                  isSolid={isE1rmSingle(liftType)}
                />
                {/* Faint year boundary dividers with the year beneath them */}
                {renderYearDividers(yearLabels, !dateTickProps.axisShowsYears)}
                {renderMeetMarkers(meetDays, {
                  liftTypes: liftType,
                  compact: true,
                })}

                {/* The best sessions in range, ranked. A multi-rep session names
                    the set that produced the estimate above the estimate itself
                    (5@115kg / 123kg); a single is its own estimate, so one line
                    says everything. */}
                <TopPointMarkers
                  topPoints={topPoints}
                  color={liftColor}
                  isSolid={isE1rmSingle(liftType)}
                  getLines={e1rmMarkerLines(liftType)}
                  // The standards own the left edge. A session label that would
                  // sit on one is dropped; its marker stays.
                  edgeLabels={
                    standardsShown
                      ? visibleStandards.map((standard) => ({
                          value: standard.val,
                          text: standardLabelText(standard),
                        }))
                      : undefined
                  }
                />

                {/* Strength standards: color-coded lines for all reached levels + one next target. */}
                {standardsShown &&
                  visibleStandards.map(({ key, val }) => {
                    const color = strengthStandardColors[key];
                    return (
                      <ReferenceLine
                        key={key}
                        y={val}
                        stroke={color}
                        strokeWidth={1.5}
                        strokeDasharray="6 4"
                        label={{
                          // Anchored at the left (oldest) edge on purpose. These
                          // labels are long, and at the right edge they sat on top
                          // of the most recent sessions — the part of the line
                          // people actually came to look at.
                          content: ({ viewBox }) => (
                            <ChartInlineLabel
                              x={viewBox.x + EDGE_LABEL_INSET}
                              y={viewBox.y - EDGE_LABEL_LIFT}
                              color={color}
                              textAnchor="start"
                            >
                              {standardLabelText({ key, val })}
                            </ChartInlineLabel>
                          ),
                        }}
                      />
                    );
                  })}
                {/* Bodyweight multiples: use liftColor so lines feel tied to the chart area. */}
                {bodyweightMultipleLines.map(({ multiple, weightValue }) => (
                  <ReferenceLine
                    key={`bw-${multiple}`}
                    y={weightValue}
                    stroke={liftColor}
                    strokeWidth={1.5}
                    strokeDasharray="3 6"
                    strokeOpacity={0.7}
                    label={{
                      // Right edge, opposite the strength standards on the left.
                      // Bodyweight multiples often land within a kilo or two of a
                      // standard (0.5xBW vs Physically Active, say), so splitting
                      // the two families across the plot keeps them from
                      // colliding. These are short enough to cover very little of
                      // the recent line.
                      content: ({ viewBox }) => (
                        <ChartInlineLabel
                          x={viewBox.x + viewBox.width - 6}
                          y={viewBox.y - 5}
                          color={liftColor}
                        >
                          {`${multiple}xBW`}
                        </ChartInlineLabel>
                      ),
                    }}
                  />
                ))}
                {/* Last, so its label draws over the other markers. */}
                {latestPoint && (
                  <LatestSessionMarker
                    point={latestPoint}
                    value={latestPoint[liftType]}
                    color={liftColor}
                    solid={isE1rmSingle(liftType)(latestPoint)}
                    getLines={e1rmMarkerLines(liftType)}
                    isTopPoint={topPoints.some(
                      ({ point }) => point.date === latestPoint.date,
                    )}
                    rightEdgeLineValues={bodyweightMultipleLines.map(
                      ({ weightValue }) => weightValue,
                    )}
                  />
                )}
              </AreaChart>
            </ChartContainer>
          )
        )}
        <ChartShare
          demo={dataSource === "demo"}
          rows={plotData}
          title={liftType}
          subtitle={"Estimated 1RM · " + e1rmFormula}
          unit={chartData[0]?.displayUnit}
          series={[
            {
              key: liftType,
              label: "Estimated 1RM (" + chartData[0]?.displayUnit + ")",
            },
          ]}
        />{" "}
      </CardContent>
      <CardFooter>
        {/* One row at every width. A phone drops the prompt and the
            formula label to make the three controls fit. */}
        <div className="relative flex w-full flex-row items-center justify-between gap-2">
          <div className="order-1" data-copy-exclude>
            <MiniFeedbackWidget
              prompt="Useful chart?"
              hidePromptOnMobile
              contextId={feedbackContextId}
              page="/visualizer"
              analyticsExtra={{
                context: "visualizer_mini_card",
                lift_type: liftType,
              }}
            />
          </div>
          <div className="order-3" data-copy-exclude>
            <E1RMFormulaSelect
              e1rmFormula={e1rmFormula}
              setE1rmFormula={setE1rmFormula}
              compact
            />
          </div>
          <div className="order-2 md:absolute md:left-1/2 md:-translate-x-1/2">
            <AiReviewActions
              aiReviewLink={aiReviewLink}
              contentRef={cardRef}
              showText={false}
              stackOnMobile
            />
            <span
              className="text-muted-foreground hidden text-xs font-medium tracking-wide italic"
              data-copy-only
            >
              strengthjourneys.xyz
            </span>
          </div>
        </div>
      </CardFooter>
    </Card>
  );
}

function buildMiniChartSummary({
  chartData,
  liftType,
  e1rmFormula,
  topPoints,
}) {
  if (!chartData?.length) return [];

  const valueFor = (point) => point?.[liftType];
  const first = chartData[0];
  const latest = chartData[chartData.length - 1];
  const peak = chartData.reduce((best, point) =>
    valueFor(point) > valueFor(best) ? point : best,
  );
  const firstValue = valueFor(first);
  const latestValue = valueFor(latest);
  // Singles carry decimals, and subtracting those can leave 1.2000000000000028.
  const difference = Math.round((latestValue - firstValue) * 100) / 100;
  const change = firstValue
    ? `${difference >= 0 ? "+" : ""}${difference}${first.displayUnit || ""} (${(((latestValue - firstValue) / firstValue) * 100).toFixed(1)}%)`
    : "n/a";
  const pointText = (point) => {
    const value = valueFor(point);
    const reps = point[`${liftType}_reps`];
    const weight = point[`${liftType}_weight`];
    const unit = point.displayUnit || "";
    const sourceSet =
      reps && weight != null ? ` from ${reps}@${weight}${unit}` : "";
    return `${point.date}: ${value}${unit}${sourceSet}`;
  };

  return [
    `lift=${liftType}`,
    `formula=${e1rmFormula}`,
    `points=${chartData.length}`,
    `date_range=${first.date}..${latest.date}`,
    `first_point=${pointText(first)}`,
    `latest_point=${pointText(latest)}`,
    `peak_point=${pointText(peak)}`,
    `change_first_to_latest=${change}`,
    "selected_high_points:",
    ...topPoints.map(({ point }) => pointText(point)),
  ];
}
