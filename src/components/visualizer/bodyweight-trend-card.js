/**
 * Bodyweight over time, and strength against it.
 *
 * Two charts, one measure each, never two scales on one axis:
 *   1. Bodyweight: each weigh-in is a dot, joined by straight lines. A
 *      straight line is exactly how the app reads the days between weigh-ins
 *      (bodyweightAt in src/lib/bodyweight.js), so the chart shows the very
 *      number a past rating used.
 *   2. Strength for bodyweight: each big-four lift's best e1RM in a month,
 *      divided by what the lifter weighed that day. Losing weight while
 *      holding a squat shows as this line climbing, which is the story a
 *      lifter on a cut wants to see.
 *
 * Shown only once a lifter has two weigh-ins, since one dot is not a trend.
 * Lift colours come from useLiftColors, so each lift wears the colour it has
 * everywhere else.
 */
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Scale } from "lucide-react";

import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useLiftColors } from "@/hooks/use-lift-colors";
import { bodyweightAt } from "@/lib/bodyweight";
import { estimateEntryE1RM } from "@/lib/estimate-e1rm";
import { BIG_FOUR_LIFT_TYPES } from "@/lib/processing-utils";
import { convertWeight, unitTypeFor } from "@/lib/weight-units";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
} from "@/components/ui/chart";
import {
  CHART_AXIS_PROPS,
  CHART_GRID_PROPS,
  chartActiveDotProps,
  chartCursorProps,
} from "@/components/visualizer/chart-visuals";
import { Input } from "@/components/ui/input";
import { shiftYmd } from "@/lib/date-utils";

const BODYWEIGHT_COLOR = "var(--chart-1)";
// The ratio chart starts this long before the first weigh-in at most, so a
// decade of lifting is never divided by one weigh-in from last month.
const RATIO_LEAD_DAYS = 30;

/**
 * @param {Object} [props]
 * @param {Array} [props.series] The weigh-ins to chart, when the page holds
 *   its own view of them (the bodyweight page passes the sync queue's, so a
 *   new weigh-in shows at once). Defaults to the sheet's.
 */
export function BodyweightTrendCard({ series } = {}) {
  const {
    bodyweightSeries: sheetSeries,
    parsedData,
    dataSource,
  } = useUserLiftingData();
  const bodyweightSeries = series ?? sheetSeries;
  const { isMetric } = useAthleteBio();
  const { getColor } = useLiftColors();
  const unit = unitTypeFor(isMetric);

  const weightPoints = useMemo(
    () => buildWeightPoints(bodyweightSeries ?? [], unit),
    [bodyweightSeries, unit],
  );

  const { ratioPoints, ratioLifts } = useMemo(
    () => buildRatioPoints(parsedData, bodyweightSeries),
    [parsedData, bodyweightSeries],
  );

  if (dataSource !== "sheet" || weightPoints.length < 2) return null;

  const first = weightPoints[0];
  const last = weightPoints[weightPoints.length - 1];
  const change = round(last.bodyweight - first.bodyweight, 1);
  const showAverage = weightPoints.some((point) => point.average != null);
  const weightAxis = getBodyweightAxis(weightPoints);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Scale className="h-5 w-5" aria-hidden />
          Bodyweight
        </CardTitle>
        <CardDescription>
          {weightPoints.length} weigh-ins since {formatDate(first.date)}:{" "}
          {last.bodyweight} {unit} now,{" "}
          {change === 0
            ? "the same as the first"
            : `${change > 0 ? "+" : ""}${change} ${unit} since the first`}
          . The solid line connects your weigh-ins.
          {showAverage &&
            " The dashed line averages the last seven days where you have at least two readings."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-8 pr-2 pl-0">
        <ChartContainer className="!aspect-auto h-[240px] [&_.recharts-wrapper]:outline-none">
          <LineChart data={weightPoints} margin={{ left: 5, right: 20 }}>
            <CartesianGrid {...CHART_GRID_PROPS} />
            <XAxis
              {...CHART_AXIS_PROPS}
              dataKey="time"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={formatTick}
            />
            <YAxis
              {...CHART_AXIS_PROPS}
              width={48}
              domain={weightAxis.domain}
              ticks={weightAxis.ticks}
              tickFormatter={(value) => `${round(value, 0)}${unit}`}
            />
            <Tooltip
              cursor={chartCursorProps(BODYWEIGHT_COLOR)}
              content={({ active, payload }) => {
                const point = active ? payload?.[0]?.payload : null;
                if (!point) return null;
                return (
                  <TooltipBox title={formatDate(point.date)}>
                    <p className="font-semibold tabular-nums">
                      {point.bodyweight} {unit}
                    </p>
                    {point.average != null && (
                      <p>
                        7-day average: {point.average} {unit}
                      </p>
                    )}
                    {point.notes && (
                      <p className="text-muted-foreground max-w-[14rem] text-xs">
                        {point.notes}
                      </p>
                    )}
                  </TooltipBox>
                );
              }}
            />
            <Line
              type="linear"
              dataKey="bodyweight"
              stroke={BODYWEIGHT_COLOR}
              strokeWidth={2}
              dot={{ r: 4, fill: "var(--background)", strokeWidth: 2 }}
              activeDot={chartActiveDotProps(BODYWEIGHT_COLOR)}
              animationDuration={700}
            />
            {showAverage && (
              <Line
                dataKey="average"
                type="linear"
                stroke="var(--chart-2)"
                strokeDasharray="5 4"
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={false}
              />
            )}
          </LineChart>
        </ChartContainer>

        <StrengthComparison
          series={bodyweightSeries}
          entries={parsedData}
          unit={unit}
        />
        {ratioPoints.length > 1 && ratioLifts.length > 0 && (
          <div className="space-y-2">
            <p className="text-muted-foreground pl-5 text-sm">
              Strength for your bodyweight: each month&apos;s best e1RM as a
              multiple of what you weighed that day.
            </p>
            <ChartContainer className="!aspect-auto h-[260px] [&_.recharts-wrapper]:outline-none">
              <LineChart data={ratioPoints} margin={{ left: 5, right: 20 }}>
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis
                  {...CHART_AXIS_PROPS}
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={formatTick}
                />
                <YAxis
                  {...CHART_AXIS_PROPS}
                  width={48}
                  domain={["auto", "auto"]}
                  tickFormatter={(value) => `${round(value, 1)}x`}
                />
                <Tooltip
                  cursor={chartCursorProps("var(--muted-foreground)")}
                  content={({ active, payload }) => {
                    const point = active ? payload?.[0]?.payload : null;
                    if (!point) return null;
                    return (
                      <TooltipBox title={formatMonth(point.month)}>
                        {payload.map((item) =>
                          item.value == null ? null : (
                            <p
                              key={item.dataKey}
                              className="flex items-center gap-2 text-sm"
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ background: item.color }}
                              />
                              <span>{item.dataKey}</span>
                              <span className="ml-auto font-semibold tabular-nums">
                                {item.value.toFixed(2)}x
                              </span>
                            </p>
                          ),
                        )}
                      </TooltipBox>
                    );
                  }}
                />
                <ChartLegend content={<ChartLegendContent />} />
                {ratioLifts.map((liftType) => (
                  <Line
                    key={liftType}
                    type="monotone"
                    name={liftType}
                    dataKey={liftType}
                    stroke={getColor(liftType)}
                    strokeWidth={2}
                    dot={false}
                    activeDot={chartActiveDotProps(getColor(liftType))}
                    connectNulls
                    animationDuration={700}
                  />
                ))}
              </LineChart>
            </ChartContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * One point per month with any big-four lift: that month's best e1RM for
 * each, over the interpolated bodyweight on the day it was lifted.
 */
function buildRatioPoints(parsedData, series) {
  if (!series?.length || !Array.isArray(parsedData)) {
    return { ratioPoints: [], ratioLifts: [] };
  }
  const start = shiftYmd(series[0].date, -RATIO_LEAD_DAYS);
  const lifts = new Set(BIG_FOUR_LIFT_TYPES);
  const byMonth = new Map();
  const seenLifts = new Set();
  for (const entry of parsedData) {
    if (entry.date < start || !lifts.has(entry.liftType)) continue;
    if (!(entry.reps >= 1) || !(entry.weight > 0)) continue;
    const bodyweightKg = bodyweightAt(series, entry.date, "kg");
    if (!(bodyweightKg > 0)) continue;
    const ratio = estimateEntryE1RM(entry, undefined, "kg") / bodyweightKg;
    const month = entry.date.slice(0, 7);
    const point = byMonth.get(month) ?? { month, time: toTime(`${month}-15`) };
    if (!(point[entry.liftType] >= ratio)) point[entry.liftType] = ratio;
    byMonth.set(month, point);
    seenLifts.add(entry.liftType);
  }
  const ratioPoints = [...byMonth.values()]
    .sort((a, b) => a.time - b.time)
    .map((point) => {
      const rounded = { ...point };
      for (const liftType of seenLifts) {
        if (rounded[liftType] != null) {
          rounded[liftType] = round(rounded[liftType], 2);
        }
      }
      return rounded;
    });
  return {
    ratioPoints,
    ratioLifts: BIG_FOUR_LIFT_TYPES.filter((liftType) =>
      seenLifts.has(liftType),
    ),
  };
}

function TooltipBox({ title, children }) {
  return (
    <div className="bg-background border-border/50 grid min-w-[8rem] gap-1 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">{title}</p>
      {children}
    </div>
  );
}

function toTime(date) {
  return Date.parse(`${date}T00:00:00Z`);
}

// The axis never spans less than this share of the average weight, so a 1%
// wobble reads as a gentle ripple rather than a cliff. A full-size chart
// gets a wider floor than the home sparkline (6%). A real cut or bulk still
// fills the chart.
const MIN_RANGE_FRACTION = 0.15;

// Evenly spaced round-number ticks, so labels never crowd or repeat.
function getBodyweightAxis(points) {
  const values = points.map((point) => point.bodyweight);
  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const range = Math.max(dataMax - dataMin, mean * MIN_RANGE_FRACTION, 4);
  const middle = (dataMin + dataMax) / 2;
  const step = [1, 2, 5, 10, 20, 50].find((size) => range / size <= 5) ?? 100;
  const low = Math.floor((middle - range / 2) / step) * step;
  const high = Math.ceil((middle + range / 2) / step) * step;
  const ticks = [];
  for (let tick = low; tick <= high; tick += step) ticks.push(tick);
  return { domain: [low, high], ticks };
}

// "Nov 2019", not "Nov 19", which reads as a day of the month.
function formatTick(time) {
  return new Date(time).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatDate(date) {
  return new Date(toTime(date)).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatMonth(month) {
  return new Date(toTime(`${month}-01`)).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function round(value, places) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

// Average measured days only. Keep the interpolated numbers used for ratings
// out of the trend so infrequent weigh-ins never turn into invented data.
function buildWeightPoints(series, unit) {
  let start = 0,
    total = 0;
  return series.map(({ date, kg, notes }, index) => {
    const cutoff = shiftYmd(date, -6);
    total += kg;
    while (series[start].date < cutoff) total -= series[start++].kg;
    const count = index - start + 1;
    return {
      date,
      time: toTime(date),
      notes,
      bodyweight: round(convertWeight(kg, "kg", unit), 1),
      average:
        count >= 2 ? round(convertWeight(total / count, "kg", unit), 1) : null,
    };
  });
}

function StrengthComparison({ series, entries, unit }) {
  const earliest = series[0].date;
  const latest = series.at(-1).date;
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const start = from ?? earliest;
  const end = to ?? latest;
  const result = useMemo(
    () => compareTraining(series, entries, start, end, unit),
    [series, entries, start, end, unit],
  );
  if (shiftYmd(earliest, 27) > latest)
    return (
      <p className="text-muted-foreground px-5 text-sm">
        Once your weigh-ins span four weeks, you can compare strength at the
        start and end of a bulk or cut.
      </p>
    );
  return (
    <section className="mx-2 space-y-4 rounded-lg border p-3 sm:mx-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            Strength through a bulk or cut
          </h2>
          <p className="text-muted-foreground text-sm">
            Choose at least four weeks of training.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="text-xs font-medium">
            From
            <Input
              type="date"
              min={earliest}
              max={latest}
              value={start}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="text-xs font-medium">
            To
            <Input
              type="date"
              min={earliest}
              max={latest}
              value={end}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
      </div>
      {!result ? (
        <p role="status">
          Select 28 days or more within your weigh-in history.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            {formatDate(start)} – {formatDate(result.firstEnd)} vs{" "}
            {formatDate(result.lastStart)} – {formatDate(end)}. Each column uses
            the average of recorded weigh-ins and the best estimated one-rep max
            from sets of 1–10 reps.
          </p>
          <table className="w-full text-right text-xs tabular-nums sm:text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="text-left">{unit}</th>
                <th>First 14 days</th>
                <th>Last 14 days</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map(({ name, first, last }) => {
                const delta =
                  first && last ? round((last / first - 1) * 100, 1) : null;
                return (
                  <tr key={name} className="border-t">
                    <th scope="row" className="py-3 text-left font-medium">
                      {name}
                    </th>
                    <td>{first ? round(first, 1) : "—"}</td>
                    <td>{last ? round(last, 1) : "—"}</td>
                    <td className="font-semibold">
                      {delta == null
                        ? "—"
                        : (delta > 0 ? "+" : "") + delta + "%"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="bg-muted/60 rounded-md p-3 text-sm" role="status">
            {result.summary}
          </div>
          <p className="text-muted-foreground text-xs">
            A dash means no matching data. A lighter training block or a deload
            can lower these estimates even when your strength hasn’t changed.
          </p>
        </>
      )}
    </section>
  );
}

function compareTraining(series, entries, start, end, unit) {
  if (
    !start ||
    !end ||
    start < series[0].date ||
    end > series.at(-1).date ||
    start > end ||
    shiftYmd(start, 27) > end
  )
    return null;
  const firstEnd = shiftYmd(start, 13);
  const lastStart = shiftYmd(end, -13);
  const period = (date) =>
    date < start || date > end
      ? null
      : date <= firstEnd
        ? "first"
        : date >= lastStart
          ? "last"
          : null;
  const body = { name: "Bodyweight" };
  const counts = { first: 0, last: 0 };
  for (const point of series) {
    const side = period(point.date);
    if (!side) continue;
    counts[side]++;
    body[side] = (body[side] ?? 0) + convertWeight(point.kg, "kg", unit);
  }
  for (const side of ["first", "last"])
    if (counts[side]) body[side] /= counts[side];
  const lifts = new Map(BIG_FOUR_LIFT_TYPES.map((name) => [name, { name }]));
  for (const entry of entries ?? []) {
    const side = period(entry.date);
    const row = lifts.get(entry.liftType);
    if (
      !side ||
      !row ||
      !(entry.reps >= 1 && entry.reps <= 10 && entry.weight > 0)
    )
      continue;
    row[side] = Math.max(
      row[side] ?? 0,
      estimateEntryE1RM(entry, undefined, unit),
    );
  }
  const rows = [...lifts.values()].filter((row) => row.first || row.last);
  const paired = rows.filter((row) => row.first && row.last);
  let summary = "Log the same main lift in both windows to compare strength.";
  if (!body.first || !body.last)
    summary =
      "Choose dates with at least one weigh-in in each window to compare relative strength.";
  else if (paired.length) {
    const best = paired.reduce((a, b) =>
      a.last / a.first >= b.last / b.first ? a : b,
    );
    const ratio = best.last / best.first;
    summary = (
      <>
        <strong>{best.name}</strong> ended at {round(ratio * 100, 1)}% of its
        starting estimate, moving from {round(best.first / body.first, 2)}× to{" "}
        {round(best.last / body.last, 2)}× bodyweight.
      </>
    );
  }
  return { firstEnd, lastStart, rows: [body, ...rows], summary };
}
