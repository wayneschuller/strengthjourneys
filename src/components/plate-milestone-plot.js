import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ReferenceLine,
  ReferenceDot,
  Tooltip as RechartsTooltip,
} from "recharts";

// --- Sparkline tooltip ---
function SparklineTooltipContent({ active, payload, unit }) {
  if (!active || !payload?.[0]) return null;
  const { timestamp, displayE1rm } = payload[0].payload;
  const dateStr = new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return (
    <div className="bg-popover rounded-lg border px-2 py-1.5 text-xs shadow-md">
      <div className="font-medium">{dateStr}</div>
      <div>
        E1RM: {displayE1rm} {unit}
      </div>
    </div>
  );
}

export default function MilestonePlot({
  displayData,
  liftKey,
  unit,
  yMin,
  yMax,
  targetLabel,
  targetDisplay,
  crossingDots,
}) {
  const spanDays =
    (displayData[displayData.length - 1].timestamp - displayData[0].timestamp) /
    86400000;

  const formatXTick = (ts) => {
    const d = new Date(ts);
    if (spanDays <= 365)
      return d.toLocaleDateString("en-US", { month: "short" });
    if (spanDays <= 1095)
      return d.toLocaleDateString("en-US", {
        month: "short",
        year: "2-digit",
      });
    return d.toLocaleDateString("en-US", { year: "numeric" });
  };

  return (
    <div className="h-[110px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={displayData}
          margin={{ top: 14, right: 8, bottom: 0, left: 8 }}
        >
          <defs>
            <linearGradient id={`spark-${liftKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366F1" stopOpacity={0.15} />
              <stop offset="100%" stopColor="#6366F1" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="timestamp"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={formatXTick}
            tick={{ fontSize: 10 }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis domain={[yMin, yMax]} hide />
          <ReferenceLine
            y={targetDisplay}
            stroke="#10B981"
            strokeDasharray="4 3"
            strokeWidth={1.5}
            label={{
              value: targetLabel,
              // Sits the text on top of the line; insideTop* hangs it below.
              position: "insideBottomRight",
              offset: 3,
              fill: "#10B981",
              fontSize: 10,
              fontWeight: 600,
            }}
          />
          <RechartsTooltip content={<SparklineTooltipContent unit={unit} />} />
          <Area
            type="monotone"
            dataKey="displayE1rm"
            stroke="#6366F1"
            strokeWidth={2}
            fill={`url(#spark-${liftKey})`}
            dot={false}
            activeDot={{ r: 3, strokeWidth: 1.5 }}
          />
          {crossingDots.map((dot) => (
            <ReferenceDot
              key={dot.n}
              x={dot.x}
              y={dot.y}
              shape={({ cx, cy }) => (
                <g>
                  <title>{dot.title}</title>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={7}
                    fill="#2563eb"
                    stroke="#fff"
                    strokeWidth={1.5}
                  />
                  <text
                    x={cx}
                    y={cy}
                    dy="0.35em"
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={700}
                    fill="#fff"
                  >
                    {dot.n}
                  </text>
                </g>
              )}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
