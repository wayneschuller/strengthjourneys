import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ReferenceLine,
  ReferenceDot,
} from "recharts";
import { cn } from "@/lib/utils";
import { convertWeight, unitTypeFor } from "@/lib/weight-units";
import { ordinal } from "@/lib/format-utils";

const TIMELINE_COLORS = {
  "General Population": "var(--chart-1)",
  "Gym-Goers": "var(--chart-2)",
  "Barbell Lifters": "var(--chart-3)",
  "Powerlifting Culture": "var(--chart-4)",
};
// Ordered from broadest to most specialised — the same order as the rings,
// so the stacked lines read top-to-bottom as "the comparison gets tougher".
const TIMELINE_UNIVERSES = [
  "General Population",
  "Gym-Goers",
  "Barbell Lifters",
  "Powerlifting Culture",
];
const UNIVERSE_PROSE = {
  "General Population": "the general population",
  "Gym-Goers": "gym-goers",
  "Barbell Lifters": "barbell lifters",
  "Powerlifting Culture": "powerlifting culture",
};

function formatMonthYear(dateStr) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC", // dateStr parses as UTC midnight; avoids a local day-shift
  });
}

// ─── Timeline tooltip ────────────────────────────────────────────────────────
// One hover gives the date, the e1RM behind that point, and where it landed in
// all four groups — the vertical spread between them is the whole story.

function TimelineTooltip({
  windowDays,
  active,
  label,
  payload,
  activeUniverse,
  liftLabel,
  isMetric,
}) {
  if (!active || !payload?.length) return null;

  const point = payload[0].payload;
  const weight = convertWeight(point.e1rmKg, "kg", unitTypeFor(isMetric));

  return (
    <div className="border-border bg-popover text-popover-foreground rounded-lg border px-3 py-2 shadow-md">
      <p className="text-xs font-semibold">{formatMonthYear(label)}</p>
      <p className="text-muted-foreground mt-0.5 text-[11px]">
        Best {liftLabel.toLowerCase()} e1RM:{" "}
        <span className="text-foreground font-medium tabular-nums">
          {Math.round(weight)}
          {isMetric ? "kg" : "lb"}
        </span>{" "}
        (best in the prior {windowDays} days)
      </p>
      {point.bodyWeightKg != null && (
        <p className="text-muted-foreground text-[11px]">
          Bodyweight:{" "}
          <span className="text-foreground font-medium tabular-nums">
            {Math.round(
              convertWeight(point.bodyWeightKg, "kg", unitTypeFor(isMetric)),
            )}
            {isMetric ? "kg" : "lb"}
          </span>
        </p>
      )}
      <div className="mt-2 flex flex-col gap-1">
        {TIMELINE_UNIVERSES.map((universe) => {
          const isActive = universe === activeUniverse;
          return (
            <div
              key={universe}
              className={cn(
                "flex items-center justify-between gap-4 text-[11px]",
                isActive
                  ? "text-foreground font-semibold"
                  : "text-muted-foreground",
              )}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2 w-2 flex-shrink-0 rounded-full"
                  style={{
                    backgroundColor: TIMELINE_COLORS[universe],
                    opacity: isActive ? 1 : 0.55,
                  }}
                />
                {universe}
              </span>
              <span className="tabular-nums">
                {point[universe] != null
                  ? ordinal(Math.round(point[universe]))
                  : "—"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Timeline chart ──────────────────────────────────────────────────────────
// All four universes share one 0–100 axis. They are monotone re-mappings of the
// same underlying lift, so drawing them separately just repeated one shape four
// times; stacked together, the gaps between the lines *are* the point.

export default function SingleLiftPercentileTimelineChart({
  data,
  story,
  activeUniverse = "General Population",
  liftLabel,
  isMetric,
  usesWeighIns = false,
  windowDays,
}) {
  const liftSlug = liftLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  const firstDate = new Date(data[0].date);
  const lastDate = new Date(data[data.length - 1].date);
  const spanDays = (lastDate - firstDate) / 86400000;

  const formatTick = (dateStr) => {
    const date = new Date(dateStr);
    const tz = "UTC"; // dateStr parses as UTC midnight; format in UTC to avoid local day-shift
    if (spanDays <= 365) {
      return date.toLocaleDateString("en-US", { month: "short", timeZone: tz });
    }
    if (spanDays <= 365 * 4) {
      return date.toLocaleDateString("en-US", {
        month: "short",
        year: "2-digit",
        timeZone: tz,
      });
    }
    return `’${date.toLocaleDateString("en-US", { year: "2-digit", timeZone: tz })}`;
  };

  // Evenly spaced ticks that always include both ends. The old every-nth-plus-last
  // approach could land two ticks a fortnight apart, printing e.g. "’26 ’26".
  const maxTicks = spanDays <= 365 ? 6 : spanDays <= 365 * 4 ? 7 : 8;
  const tickCount = Math.max(2, Math.min(maxTicks, data.length));
  const tickStep = (data.length - 1) / (tickCount - 1);
  const ticks = [
    ...new Set(
      Array.from(
        { length: tickCount },
        (_, index) => data[Math.round(index * tickStep)].date,
      ),
    ),
  ];

  // Inactive universes render first so the highlighted line sits on top.
  const drawOrder = [
    ...TIMELINE_UNIVERSES.filter((universe) => universe !== activeUniverse),
    activeUniverse,
  ];

  const activeColor = TIMELINE_COLORS[activeUniverse] || "var(--chart-1)";
  const prose = UNIVERSE_PROSE[activeUniverse] ?? activeUniverse.toLowerCase();

  const journey = (() => {
    if (!story) return null;
    const { firstPercentile, firstDate: from, latestPercentile } = story;
    if (firstPercentile == null || latestPercentile == null) return null;

    const fromYear = new Date(from).getUTCFullYear();
    const change = latestPercentile - firstPercentile;

    if (change >= 2)
      return `up from ${ordinal(Math.round(firstPercentile))} in ${fromYear}`;
    if (change <= -2)
      return `down from ${ordinal(Math.round(firstPercentile))} in ${fromYear}`;
    return `holding around ${ordinal(Math.round(firstPercentile))} since ${fromYear}`;
  })();

  // Only worth drawing the peak marker when the athlete is meaningfully below
  // it — otherwise the line just hugs the current one and says nothing.
  const isOffPeak =
    story?.peakPercentile != null &&
    story.latestPercentile != null &&
    story.peakPercentile - story.latestPercentile >= 3;

  const peakNote = (() => {
    if (!story?.peakPercentile || story.latestPercentile == null) return null;
    if (!isOffPeak) return "your best stretch yet";
    return `peak ${ordinal(story.peakPercentile)} in ${formatMonthYear(story.peakDate)}`;
  })();

  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
          {liftLabel} percentile over time
        </p>
        {story?.latestPercentile != null && (
          <p className="mt-0.5 text-sm font-semibold">
            <span style={{ color: activeColor }}>
              {ordinal(story.latestPercentile)} percentile
            </span>{" "}
            among {prose}
          </p>
        )}
        {(journey || peakNote) && (
          <p className="text-muted-foreground text-xs">
            {[journey, peakNote].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      <div className="h-[240px] w-full sm:h-[280px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 6, right: 6, bottom: 0, left: -22 }}
          >
            <defs>
              <linearGradient
                id={`single-lift-pct-grad-${liftSlug}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="5%" stopColor={activeColor} stopOpacity={0.28} />
                <stop offset="95%" stopColor={activeColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <XAxis
              dataKey="date"
              tickFormatter={formatTick}
              ticks={ticks}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value) => `${value}`}
            />
            <RechartsTooltip
              cursor={{
                stroke: "var(--muted-foreground)",
                strokeOpacity: 0.35,
                strokeWidth: 1,
              }}
              content={
                <TimelineTooltip
                  windowDays={windowDays}
                  activeUniverse={activeUniverse}
                  liftLabel={liftLabel}
                  isMetric={isMetric}
                />
              }
            />
            {isOffPeak && (
              <ReferenceLine
                y={story.peakPercentile}
                stroke={activeColor}
                strokeDasharray="3 3"
                strokeOpacity={0.5}
                label={{
                  value: `peak ${ordinal(story.peakPercentile)} · ${formatMonthYear(story.peakDate)}`,
                  position: "insideTopLeft",
                  fontSize: 10,
                  fill: activeColor,
                  offset: 6,
                }}
              />
            )}
            {drawOrder.map((universe) => {
              const isActive = universe === activeUniverse;
              const color = TIMELINE_COLORS[universe] || "var(--chart-1)";

              return (
                <Area
                  key={universe}
                  type="monotone"
                  dataKey={universe}
                  stroke={color}
                  strokeWidth={isActive ? 2.4 : 1.4}
                  strokeOpacity={isActive ? 1 : 0.4}
                  fill={
                    isActive ? `url(#single-lift-pct-grad-${liftSlug})` : "none"
                  }
                  dot={false}
                  activeDot={
                    isActive ? { r: 3, strokeWidth: 0, fill: color } : false
                  }
                  isAnimationActive={false}
                />
              );
            })}
            {isOffPeak && (
              <ReferenceDot
                x={story.peakDate}
                y={story.peakPercentile}
                r={3.5}
                fill={activeColor}
                stroke="var(--card)"
                strokeWidth={1.5}
                isFront
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <p className="text-muted-foreground text-[11px] leading-snug">
        Each point is your best e1RM in the {windowDays} days before it, scored
        at your age at the time and{" "}
        {usesWeighIns
          ? "your bodyweight at the time, from your weigh-ins"
          : "your current bodyweight"}
        . Hover a group to bring its line forward.
      </p>
    </div>
  );
}
