import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ReferenceLine,
} from "recharts";

import { cn } from "@/lib/utils";
import { getWeakestLiftHint } from "@/lib/thousand-club";
import { LB_PER_KG } from "@/lib/weight-units";

const KG_PER_LB = 1 / LB_PER_KG;

function TimelineTooltipContent({ active, payload, label, target }) {
  if (!active || !payload?.[0]) return null;
  const d = payload[0].payload;
  const above = d.total >= target;
  const dateStr = new Date(Number(label)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const hint = getWeakestLiftHint(d.squat, d.bench, d.deadlift);

  return (
    <div className="bg-popover rounded-lg border px-3 py-2 text-xs shadow-md">
      <div className="mb-1.5 font-medium">{dateStr}</div>
      <div className="space-y-0.5">
        <div>
          Squat: {d.squat} lbs ({Math.round(d.squat * KG_PER_LB)} kg)
        </div>
        <div>
          Bench: {d.bench} lbs ({Math.round(d.bench * KG_PER_LB)} kg)
        </div>
        <div>
          Deadlift: {d.deadlift} lbs ({Math.round(d.deadlift * KG_PER_LB)} kg)
        </div>
      </div>
      <div
        className={cn(
          "mt-1.5 border-t pt-1.5 font-semibold",
          above ? "text-green-600" : "text-amber-600",
        )}
      >
        Total: {d.total} lbs ({Math.round(d.total * KG_PER_LB)} kg)
        {above ? " \u2714" : ` \u2014 ${target - d.total} lbs to go`}
      </div>
      {hint && (
        <div className="text-muted-foreground mt-1 text-[10px] leading-tight">
          Biggest opportunity: {hint.lift} (~{hint.gapLbs} lbs below ideal
          ratio)
        </div>
      )}
    </div>
  );
}

export default function TotalTimelinePlot({ data, target }) {
  const spanDays =
    (new Date(data[data.length - 1].date) - new Date(data[0].date)) / 86400000;

  const segmentedData = buildSegmentedTimelineData(data, target);
  const xTicks = buildTimelineTicks(data, spanDays);

  const formatTick = (timestamp) => {
    const d = new Date(timestamp);
    if (spanDays <= 365) {
      return d.toLocaleDateString("en-US", { month: "short" });
    }
    if (spanDays <= 1095) {
      return d.toLocaleDateString("en-US", {
        month: "short",
        year: "2-digit",
      });
    }
    return d.toLocaleDateString("en-US", { year: "numeric" });
  };

  const minTotal = Math.min(...data.map((d) => d.total));
  const maxTotal = Math.max(...data.map((d) => d.total));
  const yMin = Math.floor(Math.min(minTotal, target - 50) / 50) * 50;
  const yMax = Math.ceil(Math.max(maxTotal, target + 50) / 50) * 50;
  const yTicks = buildYAxisTicks(yMin, yMax, target);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={segmentedData}
        margin={{ top: 8, right: 40, bottom: 0, left: -12 }}
      >
        <defs>
          <linearGradient id="timeline-fill-above" x1="0" y1="0" x2="0" y2="1">
            <stop offset={0} stopColor="#10B981" stopOpacity={0.24} />
            <stop offset={1} stopColor="#10B981" stopOpacity={0.06} />
          </linearGradient>
          <linearGradient id="timeline-fill-below" x1="0" y1="0" x2="0" y2="1">
            <stop offset={0} stopColor="#F59E0B" stopOpacity={0.22} />
            <stop offset={1} stopColor="#F59E0B" stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <XAxis
          dataKey="timestamp"
          type="number"
          scale="time"
          domain={["dataMin", "dataMax"]}
          ticks={xTicks}
          tickFormatter={formatTick}
          tick={{ fontSize: 11 }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          domain={[yMin, yMax]}
          ticks={yTicks}
          tick={{ fontSize: 11 }}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v) => `${v}`}
        />
        <RechartsTooltip content={<TimelineTooltipContent target={target} />} />
        <ReferenceLine
          y={target}
          stroke="#10B981"
          strokeDasharray="6 3"
          strokeWidth={2}
          label={{
            value: `${target} lbs`,
            position: "insideRight",
            offset: -6,
            dy: -10,
            fill: "#10B981",
            fontSize: 11,
            fontWeight: 600,
          }}
        />
        <Area
          type="monotone"
          dataKey="below"
          connectNulls
          stroke="#F59E0B"
          strokeWidth={2.5}
          fill="url(#timeline-fill-below)"
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: "#F59E0B" }}
        />
        <Area
          type="monotone"
          dataKey="above"
          connectNulls
          baseValue={target}
          stroke="#10B981"
          strokeWidth={2.5}
          fill="url(#timeline-fill-above)"
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: "#10B981" }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function buildSegmentedTimelineData(data, target) {
  const segmented = [];

  for (let i = 0; i < data.length; i += 1) {
    const point = data[i];
    segmented.push({
      ...point,
      above: point.total >= target ? point.total : null,
      below: point.total <= target ? point.total : null,
    });

    const next = data[i + 1];
    if (!next) continue;

    const prevDelta = point.total - target;
    const nextDelta = next.total - target;
    if (prevDelta === 0 || nextDelta === 0 || prevDelta * nextDelta > 0) {
      continue;
    }

    const ratio = (target - point.total) / (next.total - point.total);
    const crossingTimestamp = Math.round(
      point.timestamp + ratio * (next.timestamp - point.timestamp),
    );

    segmented.push({
      ...point,
      date: new Date(crossingTimestamp).toISOString().slice(0, 10),
      timestamp: crossingTimestamp,
      total: target,
      above: target,
      below: target,
    });
  }

  return segmented;
}

function buildTimelineTicks(data, spanDays) {
  if (!data.length) return [];

  if (spanDays > 1095) {
    const yearlyTicks = [];
    let previousYear = null;

    for (const point of data) {
      const year = new Date(point.timestamp).getFullYear();
      if (year !== previousYear) {
        yearlyTicks.push(point.timestamp);
        previousYear = year;
      }
    }

    const lastTick = data[data.length - 1].timestamp;
    if (yearlyTicks[yearlyTicks.length - 1] !== lastTick) {
      yearlyTicks.push(lastTick);
    }

    return yearlyTicks;
  }

  const desiredTickCount = spanDays > 365 ? 7 : 6;
  const step = Math.max(
    1,
    Math.ceil((data.length - 1) / (desiredTickCount - 1)),
  );
  const ticks = [];

  for (let i = 0; i < data.length; i += step) {
    ticks.push(data[i].timestamp);
  }

  const lastTick = data[data.length - 1].timestamp;
  if (ticks[ticks.length - 1] !== lastTick) {
    ticks.push(lastTick);
  }

  return ticks;
}

function buildYAxisTicks(yMin, yMax, target) {
  const ticks = [];

  for (let value = yMin; value <= yMax; value += 50) {
    ticks.push(value);
  }

  if (!ticks.includes(target)) {
    ticks.push(target);
    ticks.sort((a, b) => a - b);
  }

  return ticks;
}
