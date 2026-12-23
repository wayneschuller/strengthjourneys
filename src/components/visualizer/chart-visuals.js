/**
 * Shared visual language for the time-series lifting charts (E1RM and tonnage).
 *
 * Gradients, glow layers, axis styling and tick rules live here so the charts
 * read as one family instead of drifting apart, and so a polish tweak lands on
 * every chart at once. Everything is expressed with theme tokens or the caller's
 * lift color because the app ships twelve themes (light/dark plus blueprint,
 * retro-arcade, evergreen, starry-night and neo-brutalism variants).
 */
import { useCallback } from "react";
import {
  DefaultZIndexes,
  ReferenceDot,
  ReferenceLine,
  ZIndexLayer,
  matchByDataKey,
  useActiveTooltipDataPoints,
  useIsTooltipActive,
  usePlotArea,
  useXAxisScale,
  useYAxisScale,
} from "recharts";

import { MEET_GOLD } from "@/components/meet-medal";

// Muted token rather than a hardcoded grey so axis furniture stays legible in every theme.
const AXIS_TEXT_COLOR = "var(--muted-foreground)";

// Line spacing for multi-line inline labels, exported so callers can offset a
// stacked label upward by the right amount.
export const LABEL_LINE_HEIGHT = 14;

// Where a label anchored to the left end of a horizontal reference line sits:
// inset from the plot edge, with its baseline lifted off the line. Shared so
// TopPointMarkers can work out the space such a label takes up.
export const EDGE_LABEL_INSET = 6;
export const EDGE_LABEL_LIFT = 5;

/**
 * Pairs an area's points across a data change by session date, so changing the
 * time range or the lifts reads as the same history moving, not the line
 * reshaping point by point. Use with interpolateDatedAreaPoints.
 */
export const MATCH_AREA_POINTS_BY_DATE = matchByDataKey("rechartsDate");

const lerpWhenFinite = (from, to, progress) =>
  Number.isFinite(from) && Number.isFinite(to)
    ? from + (to - from) * progress
    : to;

/**
 * Animation frames for an area matched by date. Recharts' default draws a newly
 * visible session at its final spot straight away while the known sessions are
 * still sliding across from the old scale, so widening the time range zigzags
 * the line across the plot. Here a new session grows out of its nearest known
 * neighbour instead, which keeps every frame in date order.
 *
 * @param {Array|null} items - Tagged points from Recharts' matchAnimationItems.
 * @param {number} progress - Eased animation progress, 0 to 1.
 * @returns {Array} The points to draw for this frame.
 */
export function interpolateDatedAreaPoints(items, progress) {
  if (!items) return [];
  const live = items.filter((item) => item.status !== "removed");
  if (progress === 1) return live.map((item) => item.next);

  // Only a point that was actually drawn can anchor a new one. A row with no
  // value for this lift has no height to grow from.
  const wasDrawn = (item) =>
    item.status === "matched" && Number.isFinite(item.prev.y);
  let anchor = live.find(wasDrawn)?.prev ?? null;

  return live.map((item) => {
    if (wasDrawn(item)) anchor = item.prev;
    const from = item.status === "matched" ? item.prev : anchor;
    if (!from) return item.next;
    return {
      ...item.next,
      x: lerpWhenFinite(from.x, item.next.x, progress),
      y: lerpWhenFinite(from.y, item.next.y, progress),
    };
  });
}

/**
 * Vertical fill gradient for an area series. Three stops instead of two: a
 * punchy band just under the line, then a quick fade to nothing at the baseline.
 * The fast falloff matters on the E1RM chart, where a heavy fill would smother
 * the strength-standard bands behind it.
 */
export function ChartAreaGradient({ id, color }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={color} stopOpacity={0.5} />
      <stop offset="30%" stopColor={color} stopOpacity={0.1} />
      <stop offset="100%" stopColor={color} stopOpacity={0} />
    </linearGradient>
  );
}

/**
 * Soft halo for a series: a blurred copy of the shape merged underneath the
 * crisp original, so the line reads sharp but bleeds light into the background.
 *
 * Applied straight to the series' own `filter` prop. Note a second stroke-only
 * <Area> can't be used for this — Recharts keys series by dataKey, so a
 * duplicate key silently replaces the real series instead of layering under it.
 */
export function ChartGlowFilter({ id, blur = 3 }) {
  return (
    <filter id={id} x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation={blur} result="glowBlur" />
      <feMerge>
        <feMergeNode in="glowBlur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  );
}

/**
 * Horizontal gradient for strength-standard background bands. The tint builds
 * toward the right so the band's own label anchors it and the left side of the
 * plot stays clean instead of a flat wash of color.
 */
export function ChartBandGradient({ id, color }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stopColor={color} stopOpacity={0.03} />
      <stop offset="100%" stopColor={color} stopOpacity={0.16} />
    </linearGradient>
  );
}

// Dotted rather than solid so the grid recedes behind the data. Opacity is left
// alone — the shadcn chart CSS already strokes gridlines with --border, and
// fading that further made the lines vanish in the light themes.
export const CHART_GRID_PROPS = {
  vertical: false,
  strokeDasharray: "2 6",
};

// Shared axis furniture: no axis lines or tick ticks, muted small labels.
export const CHART_AXIS_PROPS = {
  axisLine: false,
  tickLine: false,
  tickMargin: 8,
  tick: { fill: AXIS_TEXT_COLOR, fontSize: 11 },
};

/**
 * Hover crosshair tinted with the series color instead of the Recharts default
 * purple, which clashed with every theme.
 */
export function chartCursorProps(color) {
  return {
    stroke: color,
    strokeOpacity: 0.45,
    strokeWidth: 1.5,
    strokeDasharray: "4 4",
  };
}

/**
 * Hover dot for a series: filled with the series color and ringed in the card
 * background so it stays visible over the area fill.
 */
export function chartActiveDotProps(color) {
  return {
    r: 5,
    fill: color,
    stroke: "var(--background)",
    strokeWidth: 2,
  };
}

// How far, in screen pixels, a marked day pulls the hover towards itself.
const HOVER_MAGNET_REACH_PX = 7;

/**
 * Hover snapping for dense charts. Twelve years of sessions pack several days
 * into each pixel, so landing on one exact day (a meet, a labelled peak) is
 * luck. The marked days act as magnets: hovering within a few pixels of one
 * reads as hovering it. The neighbours it swallows are still a chevron click
 * away in the session card.
 *
 * Measured in pixels rather than days so it switches itself off on short time
 * ranges, where days sit further apart than the reach.
 *
 * Must be called inside a Recharts chart (tooltip content counts).
 *
 * @param {Array} magnets - Chart data rows to snap to; a stable reference.
 * @returns {function(Object): Object} Maps a hovered row to the row to show.
 */
export function useHoverSnap(magnets) {
  const xScale = useXAxisScale();
  return useCallback(
    (row) => {
      if (!row || !xScale || !magnets?.length) return row;
      const x = xScale(row.rechartsDate);
      let snapped = row;
      let nearest = HOVER_MAGNET_REACH_PX;
      for (const magnet of magnets) {
        const distance = Math.abs(xScale(magnet.rechartsDate) - x);
        if (distance <= nearest) {
          snapped = magnet;
          nearest = distance;
        }
      }
      return snapped;
    },
    [xScale, magnets],
  );
}

/**
 * The hover crosshair and series dots, drawn at the snapped row instead of the
 * raw hovered one so they agree with a tooltip that uses useHoverSnap. Stands
 * in for the Tooltip's cursor and each series' activeDot, which Recharts can
 * only draw at the raw row: turn both off on a chart that renders this.
 *
 * @param {Object} props
 * @param {Array} props.magnets - Same rows the tooltip snaps to.
 * @param {Array<{dataKey: string, color: string}>} props.series - A dot is
 *   drawn for each series the snapped row has a value for.
 * @param {string} props.cursorColor - Crosshair colour.
 */
export function SnappedHoverMarks({ magnets, series, cursorColor }) {
  const isActive = useIsTooltipActive();
  const activeRows = useActiveTooltipDataPoints();
  const plotArea = usePlotArea();
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  const snap = useHoverSnap(magnets);

  const row = isActive ? snap(activeRows?.[0]) : null;
  if (!row || !plotArea || !xScale || !yScale) return null;
  const x = xScale(row.rechartsDate);
  if (!Number.isFinite(x)) return null;

  return (
    <>
      <ZIndexLayer zIndex={DefaultZIndexes.cursorLine}>
        <line
          x1={x}
          x2={x}
          y1={plotArea.y}
          y2={plotArea.y + plotArea.height}
          pointerEvents="none"
          {...chartCursorProps(cursorColor)}
        />
      </ZIndexLayer>
      <ZIndexLayer zIndex={DefaultZIndexes.activeDot}>
        <g pointerEvents="none">
          {series.map(({ dataKey, color }) => {
            const y = yScale(row[dataKey]);
            if (row[dataKey] == null || !Number.isFinite(y)) return null;
            return (
              <circle
                key={dataKey}
                cx={x}
                cy={y}
                {...chartActiveDotProps(color)}
              />
            );
          })}
        </g>
      </ZIndexLayer>
    </>
  );
}

/**
 * Time axis configuration chosen from how much time the chart covers.
 *
 * Beyond a few months we place ticks on month boundaries ourselves rather than
 * letting Recharts pick from session dates. Session-derived ticks gave uneven,
 * arbitrary labels ("Aug 23 Sep 24 Oct 19 Nov 11..."), and twenty of them
 * crowded the axis. Month starts at a computed step read as a deliberate ruler.
 *
 * Returns the axis props separately from `axisShowsYears`, because the caller
 * spreads the props straight onto <XAxis> and Recharts should not be handed keys
 * it doesn't understand.
 *
 * @param {Array} chartData - Rows carrying a `rechartsDate` epoch ms field.
 * @returns {{axisProps: Object, axisShowsYears: boolean}} `axisShowsYears` is
 *   true once the step is a year or more and the tick labels are years
 *   themselves — the year dividers must then drop their own labels to avoid
 *   printing every year twice.
 */
export function getDateTickProps(chartData) {
  const first = chartData?.[0]?.rechartsDate;
  const last = chartData?.[chartData.length - 1]?.rechartsDate;
  const spanDays = first && last ? (last - first) / (1000 * 60 * 60 * 24) : 0;

  // Short ranges keep day-level detail — every session still reads distinctly.
  if (spanDays <= 120) {
    return {
      axisShowsYears: false,
      axisProps: {
        minTickGap: 36,
        tickFormatter: (tickItem) =>
          new Date(tickItem).toLocaleString("en-US", {
            month: "short",
            day: "numeric",
          }),
      },
    };
  }

  // Smallest month step that keeps the axis to roughly a dozen labels. Twelve
  // rather than ten so a five- or six-year view still gets month names (Jan/Jul)
  // instead of jumping straight to bare years; minTickGap thins them further on
  // narrow screens anyway.
  const spanMonths = spanDays / 30.44;
  const monthStep =
    [1, 2, 3, 6, 12, 24, 60].find((step) => spanMonths / step <= 12) ?? 60;

  // Past about five years the step reaches a whole year, and a month name would
  // repeat ("Jan Jan Jan"), so the ticks become years instead.
  const axisShowsYears = monthStep >= 12;

  const ticks = [];
  const cursor = new Date(first);
  cursor.setDate(1);
  cursor.setHours(0, 0, 0, 0);
  // Anchor multi-month steps to January so the labels land on the same months
  // each year instead of drifting with wherever the data happens to start.
  cursor.setMonth(Math.floor(cursor.getMonth() / monthStep) * monthStep);
  while (cursor.getTime() <= last) {
    if (cursor.getTime() >= first) ticks.push(cursor.getTime());
    cursor.setMonth(cursor.getMonth() + monthStep);
  }

  return {
    axisShowsYears,
    axisProps: {
      ticks,
      minTickGap: 24,
      tickFormatter: (tickItem) =>
        new Date(tickItem).toLocaleString(
          "en-US",
          axisShowsYears ? { year: "numeric" } : { month: "short" },
        ),
    },
  };
}

/**
 * Weight axis formatter that switches to "12k" style above 10,000 so big
 * tonnage numbers don't crowd the axis.
 */
export function formatWeightTick(value, unit = "") {
  if (Math.abs(value) >= 10000) return `${Math.round(value / 1000)}k${unit}`;
  return `${value}${unit}`;
}

/**
 * Small coloured label that sits inside the plot area — strength standards,
 * bodyweight multiples, the peak marker.
 *
 * These float over the area fill, the tinted bands and their own dashed line,
 * where plain coloured text at 11px was hard to read. The background-coloured
 * stroke drawn underneath the glyphs (paint-order: stroke) knocks out whatever
 * is behind each letter, so the label keeps its colour and still reads cleanly.
 *
 * @param {Object} props
 * @param {number} props.x - Text anchor x in chart coordinates.
 * @param {number} props.y - Baseline y of the first line, in chart coordinates.
 * @param {string} props.color - Fill colour for the glyphs.
 * @param {string} [props.textAnchor] - SVG text-anchor, defaults to "end".
 * @param {number} [props.fontWeight] - Bump it to mark a label as the important
 *   one in a set of otherwise identical labels.
 * @param {string[]} [props.lines] - Renders one tspan per entry, stacked
 *   downward. Callers stacking lines above a point need to raise `y` themselves
 *   by LABEL_LINE_HEIGHT per extra line.
 */
export function ChartInlineLabel({
  x,
  y,
  color,
  textAnchor = "end",
  fontWeight = 600,
  lines,
  children,
}) {
  const rows = lines ?? [children];

  return (
    <text
      x={x}
      y={y}
      textAnchor={textAnchor}
      fontSize={12}
      fontWeight={fontWeight}
      stroke="var(--background)"
      strokeWidth={3.5}
      strokeLinejoin="round"
      paintOrder="stroke"
      style={{ fill: color }}
    >
      {rows.length > 1
        ? rows.map((line, i) => (
            <tspan
              key={`${i}-${line}`}
              x={x}
              dy={i === 0 ? 0 : LABEL_LINE_HEIGHT}
            >
              {line}
            </tspan>
          ))
        : rows[0]}
    </text>
  );
}

/**
 * Picks the best few points in a series, spread out so they read as separate
 * climbs rather than one crowded summit — this is what replaced the old dense
 * "Show Values" toggle. Labelling every session was fine for a few months but
 * buried the line over years of data; labelling only the largest few is
 * useless too, since a plain "N largest values" pick lands on neighbouring
 * points of the same peak week.
 *
 * Each candidate must clear a minimum separation from the points already
 * chosen before it can be added. Separation is a slice of the visible time
 * span — clamped to a week at the short end and six months at the long end —
 * so the marks stay spread on a 3-month view without demanding years of gap on
 * an all-time view.
 *
 * @param {Array} data - Chart rows in chronological order, each carrying a
 *   `rechartsDate` epoch ms field.
 * @param {function} getValue - (row) => number|null|undefined
 * @param {Object} [options]
 * @param {boolean} [options.spread] - Space peaks across the whole history.
 * @param {number} [options.count] - Maximum number of points to return. A
 *   ceiling, not a guarantee — a short range with few sessions, or one
 *   dominated by a single spike, simply returns fewer.
 * @returns {Array<{point: Object, index: number, value: number, rank: number}>}
 *   Ranked highest (rank 0) to lowest.
 */
export function selectTopPoints(
  data,
  getValue,
  { count = 5, spread = false } = {},
) {
  if (!data?.length) return [];

  const DAY_MS = 24 * 60 * 60 * 1000;
  const spanMs = data[data.length - 1].rechartsDate - data[0].rechartsDate;
  // Progress guides can span decades. Keep their peaks spread across the
  // plot even when six months amounts to only a handful of pixels.
  const separationMs = spread
    ? Math.max(spanMs / (count + 1), 7 * DAY_MS)
    : Math.min(Math.max(spanMs / 12, 7 * DAY_MS), 180 * DAY_MS);

  const ranked = data
    .map((point, index) => ({ point, index, value: getValue(point) }))
    .filter((candidate) => candidate.value != null)
    // Ties break towards the earlier session — that's the day it was earned.
    .sort((a, b) => b.value - a.value || a.index - b.index);

  const chosen = [];
  for (const candidate of ranked) {
    if (chosen.length === count) break;
    const clear = chosen.every(
      (taken) =>
        Math.abs(candidate.point.rechartsDate - taken.point.rechartsDate) >=
        separationMs,
    );
    if (clear) chosen.push(candidate);
  }

  return chosen.map((candidate, rank) => ({ ...candidate, rank }));
}

/**
 * Turns the available viewport width into a conservative annotation budget.
 * Recharts does not expose plot dimensions until render time, but the window
 * width is a close enough proxy for these full-width cards. Reserving a fixed
 * amount per label lets wide charts tell more of the progression story without
 * making narrower layouts inherit a crowded desktop label count.
 *
 * @param {number} width - Current viewport width.
 * @param {Object} [options]
 * @param {number} [options.min] - Smallest useful label count.
 * @param {number} [options.max] - Hard ceiling on very wide screens.
 * @param {number} [options.labelWidth] - Approximate horizontal room each
 *   annotation needs, including breathing space around it.
 * @returns {number}
 */
export function getResponsiveLabelCount(
  width,
  { min = 3, max = 10, labelWidth = 150 } = {},
) {
  if (!Number.isFinite(width) || width <= 0) return min;

  // Account for the card edge, chart margins, and (on desktop) the y axis.
  const usableWidth = Math.max(0, width - 120);
  return Math.max(min, Math.min(max, Math.floor(usableWidth / labelWidth)));
}

/**
 * Renders the ranked markers from selectTopPoints. The winner gets a filled pin
 * with a breathing halo; the rest get smaller open rings, so the hierarchy is
 * readable at a glance. ReferenceDot sits at a zIndex above the series, so
 * these always draw over the area fill and any reference bands.
 *
 * @param {Object} props
 * @param {Array} props.topPoints - Output of selectTopPoints.
 * @param {string} props.color - Marker colour, and the winner's label colour;
 *   runners-up render their ring in this colour but drop their label to muted
 *   foreground so the winner stays visually dominant.
 * @param {function} props.getLines - ({ point, value, rank, isWinner }) =>
 *   string[]. One or more lines to stack above the marker — e.g. a rep@weight
 *   line above the E1RM estimate it produced.
 * @param {number[]} [props.labelOffsets] - Extra px each label is lifted above
 *   its marker, by rank, on top of the usual clearance. Single-series charts
 *   can ignore this; a multi-series chart should render through
 *   StaggeredTopPointMarkers, which works the offsets out.
 * @param {string} [props.labelColor] - Overrides the default foreground/muted
 *   label colour with `color` (or any colour the caller passes). A chart with
 *   one series doesn't need this — foreground already reads as "the" line —
 *   but once several series share a plot, same-coloured labels can't be
 *   traced back to their line. Pass the series' own colour there so a label
 *   matches its marker the same way the line and legend already do.
 * @param {Array<{value: number, text: string}>} [props.edgeLabels] - Labels
 *   the caller draws at the left end of horizontal reference lines (the
 *   strength standards), placed with EDGE_LABEL_INSET and EDGE_LABEL_LIFT. A
 *   session label that would land on one is left out; its marker still draws
 *   and the tooltip still has the numbers.
 * @param {function} [props.isSolid] - (point) => boolean, to fill or hollow
 *   each marker by what it is rather than by rank (see isE1rmSingle). The
 *   winner keeps its halo and foreground ring either way.
 */
export function TopPointMarkers({
  topPoints,
  color,
  getLines,
  labelOffsets,
  labelColor,
  edgeLabels,
  isSolid,
}) {
  const xScale = useXAxisScale();
  const plotArea = usePlotArea();
  const yScale = useYAxisScale();

  if (!topPoints?.length) return null;

  // Screen-pixel boxes of the edge labels, estimated the same way the stagger
  // below sizes a label, since SVG text can't be measured before it is drawn.
  const edgeBoxes = plotArea
    ? (edgeLabels ?? [])
        .map(({ value, text }) => {
          const lineY = yScale?.(value);
          if (!Number.isFinite(lineY)) return null;
          const left = plotArea.x + EDGE_LABEL_INSET;
          const bottom = lineY - EDGE_LABEL_LIFT + 4;
          return {
            left,
            right: left + String(text).length * LABEL_CHAR_WIDTH_PX,
            top: bottom - LABEL_LINE_HEIGHT,
            bottom,
          };
        })
        .filter(Boolean)
    : [];

  // On single-series charts reserve real plot space in rank order. Keep
  // crowded markers hoverable even when there is no room for their text.
  const labels = topPoints.map(({ point, value, rank }) => {
    const lines = getLines({ point, value, rank, isWinner: rank === 0 });
    const halfWidth =
      (Math.max(...lines.map((line) => String(line).length)) *
        LABEL_CHAR_WIDTH_PX) /
      2;
    const x = xScale?.(point.rechartsDate);
    if (!plotArea || !Number.isFinite(x) || labelOffsets) return { lines };
    const cx = Math.max(
      plotArea.x + halfWidth,
      Math.min(x, plotArea.x + plotArea.width - halfWidth),
    );
    const bottom = yScale?.(value) - (rank === 0 ? 12 : 10) + 4;
    const top = bottom - lines.length * LABEL_LINE_HEIGHT;
    const hidden = edgeBoxes.some(
      (box) =>
        cx + halfWidth > box.left - LABEL_GAP_PX &&
        cx - halfWidth < box.right + LABEL_GAP_PX &&
        bottom > box.top - LABEL_GAP_PX &&
        top < box.bottom + LABEL_GAP_PX,
    );
    if (!hidden)
      edgeBoxes.push({
        left: cx - halfWidth,
        right: cx + halfWidth,
        top,
        bottom,
      });
    return { lines, cx, hidden };
  });

  return (
    <>
      <ReferenceDot
        x={topPoints[0].point.rechartsDate}
        y={topPoints[0].value}
        r={9}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeOpacity={0.45}
        className="animate-pulse"
      />
      {topPoints.map(({ point, value, rank }) => {
        const isWinner = rank === 0;
        const { lines, cx, hidden } = labels[rank];
        return (
          <ReferenceDot
            key={`top-${rank}`}
            x={point.rechartsDate}
            y={value}
            r={isWinner ? 4.5 : 3.5}
            // The winner is filled and ringed in the foreground so it reads as a
            // pin in every theme; the runners-up are open circles, present but
            // clearly secondary.
            fill={
              (isSolid ? isSolid(point) : isWinner)
                ? color
                : "var(--background)"
            }
            stroke={isWinner ? "var(--foreground)" : color}
            strokeWidth={isWinner ? 1.5 : 2}
            label={{
              content: ({ viewBox }) => {
                if (hidden) return null;
                const lastBaseline =
                  viewBox.y -
                  (isWinner ? 12 : 10) -
                  (labelOffsets?.[rank] ?? 0);
                return (
                  <ChartInlineLabel
                    x={cx ?? viewBox.x + viewBox.width / 2}
                    // Stacked labels grow downward from the first line, so lift the
                    // whole block to keep the last line clear of the marker.
                    y={lastBaseline - (lines.length - 1) * LABEL_LINE_HEIGHT}
                    textAnchor="middle"
                    // Foreground rather than the series colour, which is too dark
                    // to read against the dark themes. Runners-up drop to muted to
                    // keep the winner dominant. labelColor overrides both when the
                    // caller needs labels traceable back to their series.
                    color={
                      labelColor ??
                      (isWinner
                        ? "var(--foreground)"
                        : "var(--muted-foreground)")
                    }
                    fontWeight={isWinner ? 700 : 600}
                    lines={lines}
                  />
                );
              },
            }}
          />
        );
      })}
    </>
  );
}

// Rough width of one 12px semibold label character, and the gap kept between
// two label stacks. Estimates: SVG text can't be measured before it is drawn.
const LABEL_CHAR_WIDTH_PX = 7;
const LABEL_GAP_PX = 3;

// Room a bodyweight-multiple label ("1.5xBW") takes at the plot's right edge.
const RIGHT_EDGE_LABEL_WIDTH_PX = 48;

/**
 * Where the latest session's label goes: below its point, because the labels
 * of the best sessions own the space above the line. Kept inside the plot, and
 * moved below any right-edge label it would otherwise print over.
 *
 * @param {Object} args
 * @param {number} args.cx - The point's x in chart coordinates.
 * @param {number} args.cy - The point's y in chart coordinates.
 * @param {string[]} args.lines - The label's lines.
 * @param {{x: number, y: number, width: number, height: number}} args.plotArea
 * @param {number[]} [args.rightEdgeLineYs] - Screen y of each horizontal line
 *   carrying a label at the right edge.
 * @returns {{x: number, y: number}} Centre x and first baseline for the label.
 */
export function placeLatestSessionLabel({
  cx,
  cy,
  lines,
  plotArea,
  rightEdgeLineYs = [],
}) {
  const halfWidth =
    (Math.max(...lines.map((line) => line.length)) * LABEL_CHAR_WIDTH_PX) / 2;
  const height = lines.length * LABEL_LINE_HEIGHT;
  const plotRight = plotArea.x + plotArea.width;
  const x = Math.max(
    plotArea.x + halfWidth,
    Math.min(cx, plotRight - halfWidth),
  );

  let top = cy + 10;
  if (x + halfWidth > plotRight - RIGHT_EDGE_LABEL_WIDTH_PX) {
    for (const lineY of [...rightEdgeLineYs].sort((a, b) => a - b)) {
      const edgeTop = lineY - EDGE_LABEL_LIFT - LABEL_LINE_HEIGHT;
      const edgeBottom = lineY - EDGE_LABEL_LIFT + 4;
      if (top < edgeBottom && top + height > edgeTop) {
        top = edgeBottom + LABEL_GAP_PX;
      }
    }
  }
  top = Math.min(top, plotArea.y + plotArea.height - height);

  // Baseline of the first line, about one cap height below the label's top.
  return { x, y: top + 11 };
}

// "Oct 28", with the year once the session is from another year. UTC because
// chart dates are UTC midnights, which local time would show a day early in
// the Americas.
function formatLatestSessionDate(rechartsDate) {
  const date = new Date(rechartsDate);
  const otherYear = date.getUTCFullYear() !== new Date().getUTCFullYear();
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: otherYear ? "numeric" : undefined,
    timeZone: "UTC",
  });
}

/**
 * Marks the most recent session, the point to find first when reviewing today's
 * work or planning the next one. When that session is already one of the best
 * in range, its marker and numbers are drawn by TopPointMarkers, so this only
 * adds the date. Being the rightmost mark already says it is the latest.
 *
 * @param {Object} props
 * @param {Object} props.point - The latest chart row.
 * @param {number} props.value - The point's plotted value.
 * @param {string} props.color - Marker colour.
 * @param {function} props.getLines - ({ point, value }) => string[], the set and
 *   estimate lines shown under the date.
 * @param {boolean} [props.isTopPoint] - The point already has a top-point marker.
 * @param {number[]} [props.rightEdgeLineValues] - Values of horizontal lines
 *   with a label at the plot's right edge.
 * @param {boolean} [props.solid] - False draws an open ring, for an estimate.
 */
export function LatestSessionMarker({
  point,
  value,
  color,
  getLines,
  isTopPoint = false,
  rightEdgeLineValues = [],
  solid = true,
}) {
  const plotArea = usePlotArea();
  const yScale = useYAxisScale();
  if (!point || !plotArea) return null;

  const date = formatLatestSessionDate(point.rechartsDate);
  const lines = isTopPoint ? [date] : [date, ...getLines({ point, value })];

  return (
    <ReferenceDot
      x={point.rechartsDate}
      y={value}
      // Larger than the runners-up, and without the winner's foreground
      // outline. A top point keeps the marker it already has.
      r={isTopPoint ? 0 : 5}
      fill={solid ? color : "var(--background)"}
      stroke={solid ? "var(--background)" : color}
      strokeWidth={2}
      label={{
        content: ({ viewBox }) => {
          const { x, y } = placeLatestSessionLabel({
            cx: viewBox.x + viewBox.width / 2,
            cy: viewBox.y + viewBox.height / 2,
            lines,
            plotArea,
            rightEdgeLineYs: rightEdgeLineValues
              .map((lineValue) => yScale?.(lineValue))
              .filter(Number.isFinite),
          });
          return (
            <ChartInlineLabel
              x={x}
              y={y}
              textAnchor="middle"
              color="var(--foreground)"
              lines={lines}
            />
          );
        },
      }}
    />
  );
}

/**
 * TopPointMarkers for several series sharing one plot. selectTopPoints keeps a
 * series' own points apart but has no view of the other series, so two lifts
 * peaking the same week would print their labels on top of each other. Each
 * label here sits just above its marker unless a label already placed is in
 * the way, in which case it rises only far enough to clear it. Earlier series
 * get first pick, so their labels stay put.
 *
 * Must be rendered inside a Recharts chart: it reads the axis scales to work
 * in screen pixels.
 *
 * @param {Object} props
 * @param {Array<{key: string, topPoints: Array, color: string, getLines: function, labelColor?: string}>} props.series
 *   One entry per series, each the props TopPointMarkers takes.
 */
export function StaggeredTopPointMarkers({ series }) {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();

  const placed = [];
  const offsetsBySeries = series.map(({ topPoints, getLines }) =>
    (topPoints ?? []).map(({ point, value, rank }) => {
      const isWinner = rank === 0;
      const cx = xScale?.(point.rechartsDate);
      const cy = yScale?.(value);
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return 0;

      const lines = getLines({ point, value, rank, isWinner });
      const halfWidth =
        (Math.max(...lines.map((line) => String(line).length)) *
          LABEL_CHAR_WIDTH_PX) /
        2;
      const height = lines.length * LABEL_LINE_HEIGHT;
      const restingBottom = cy - (isWinner ? 12 : 10) + 4;

      // Rise past whichever placed label is in the way, then look again: the
      // new spot may sit on a different one. Bounded by the label count.
      let offset = 0;
      for (let pass = 0; pass <= placed.length; pass++) {
        const bottom = restingBottom - offset;
        const blocker = placed.find(
          (box) =>
            Math.abs(box.cx - cx) < box.halfWidth + halfWidth + LABEL_GAP_PX &&
            bottom > box.top - LABEL_GAP_PX &&
            bottom - height < box.bottom + LABEL_GAP_PX,
        );
        if (!blocker) break;
        offset = restingBottom - (blocker.top - LABEL_GAP_PX);
      }

      const bottom = restingBottom - offset;
      placed.push({ cx, halfWidth, top: bottom - height, bottom });
      return offset;
    }),
  );

  return series.map(({ key, ...markerProps }, index) => (
    <TopPointMarkers
      key={key}
      {...markerProps}
      labelOffsets={offsetsBySeries[index]}
    />
  ));
}

/**
 * XAxis `domain` padding: a [minFn, maxFn] pair that extends the visible range
 * a few days past the first/last session, so the edge points don't draw flush
 * against the plot border. Every time-series chart here pads identically, but
 * each had grown its own copy — one written as Date arithmetic, one as raw
 * milliseconds — so this is the one to reach for instead of a third variant.
 *
 * @param {number} [days] - Padding on each side, in days.
 * @returns {[function, function]} Recharts domain functions: (dataMin) => …,
 *   (dataMax) => ….
 */
export function paddedDateDomain(days = 2) {
  const paddingMs = days * 24 * 60 * 60 * 1000;
  return [(dataMin) => dataMin - paddingMs, (dataMax) => dataMax + paddingMs];
}

/**
 * Builds the `getLines` callback TopPointMarkers needs for an E1RM chart series
 * — shared because the single-lift and multi-lift E1RM charts both mark their
 * ranked sessions the same way and had copied this verbatim between them.
 *
 * A multi-rep session only ever charted an *estimate*, so the line above the
 * marker names the actual set that produced it (e.g. "5@115kg"), with the
 * estimate itself on the line below. A single is already its own estimate, so
 * it gets one line.
 *
 * @param {string} liftType - Which lift's `${liftType}_reps` / `_weight`
 *   fields to read off each chart point (set by processVisualizerData).
 * @returns {function} ({ point, value }) => string[]
 */
export function e1rmMarkerLines(liftType) {
  return ({ point, value }) => {
    const unit = point.displayUnit || "";
    const reps = point[`${liftType}_reps`];
    const weight = point[`${liftType}_weight`];
    return reps > 1 && weight != null
      ? [`${reps}@${weight}${unit}`, `${value}${unit}`]
      : [`${value}${unit}`];
  };
}

/**
 * Whether a session's plotted value was a single: weight actually lifted, where
 * every other point is a formula's estimate. The E1RM charts draw singles solid
 * and estimates hollow. Pass it as `isSolid`.
 *
 * @param {string} liftType
 * @returns {function} (point) => boolean
 */
export function isE1rmSingle(liftType) {
  return (point) => point?.[`${liftType}_reps`] === 1;
}

/**
 * An Area's `dot` renderer for the E1RM charts' short ranges, where every
 * session gets a dot: solid for a single, hollow for an estimate.
 *
 * @param {string} liftType
 * @param {string} color - The lift's colour.
 * @returns {function} Recharts dot renderer.
 */
export function e1rmSessionDot(liftType, color) {
  const isSingle = isE1rmSingle(liftType);
  return function E1rmSessionDot({ key, cx, cy, payload }) {
    // Days without this lift, and training breaks, have nothing to mark.
    if (
      payload?.[liftType] == null ||
      !Number.isFinite(cx) ||
      !Number.isFinite(cy)
    )
      return <g key={key} />;
    const solid = isSingle(payload);
    return (
      <circle
        key={key}
        cx={cx}
        cy={cy}
        // A touch larger, or a solid dot sinks into a line of its own colour.
        r={solid ? 3.5 : 3}
        fill={solid ? color : "var(--background)"}
        stroke={color}
        strokeWidth={2}
      />
    );
  };
}

/**
 * Chooses which points get a value label when "Show Values" is on. Used by the
 * standalone all-lifts tonnage page, which has no natural "ranked peaks" reading
 * across different lift types the way a single-lift chart does — see
 * selectTopPoints for that alternative, used on the per-lift charts instead.
 *
 * Labelling every point is fine for a few months of sessions but unreadable over
 * years — a thousand overlapping numbers bury the very line they annotate. Past a
 * threshold we spend a fixed budget of labels on the points that carry the most
 * information, in priority order:
 *
 *   1. the latest session, the number people look for first
 *   2. every new running best, which is the progression story
 *   3. evenly spaced fill, so a flat or declining stretch still gets numbers
 *
 * Every candidate has to clear a minimum spacing from the labels already placed,
 * so nothing stacks.
 *
 * @param {Array} data - Chart rows in chronological order.
 * @param {function} getValue - (row) => number|null|undefined
 * @param {number} [maxDense] - Above this many points, switch to selective mode.
 * @param {Iterable<number>} [reservedIndices] - Points that already carry their
 *   own annotation and should never get a value label, though neighbouring
 *   labels still keep clear of them.
 * @returns {Set<number>} Indices of rows that should be labelled.
 */
export function selectValueLabelIndices(
  data,
  getValue,
  maxDense = 24,
  reservedIndices = [],
) {
  const n = data?.length ?? 0;
  if (!n) return new Set();

  const values = data.map((row) => getValue(row));
  const reserved = new Set([...reservedIndices].filter((i) => i >= 0 && i < n));

  // Small datasets keep labelling everything, which is what the toggle has
  // always done and is still readable at a few months of sessions.
  if (n <= maxDense) {
    const all = new Set();
    values.forEach((value, i) => {
      if (value != null && !reserved.has(i)) all.add(i);
    });
    return all;
  }

  // Spacing is counted in points rather than pixels: real pixel positions only
  // exist inside the label renderer. Both charts plot one point per session, so
  // point spacing tracks the time axis closely enough for this.
  const minGap = Math.ceil(n / maxDense);

  // Reserved points are seeded into the placed list so the spacing rule keeps
  // other labels away from their annotations, then dropped from the result.
  const chosen = [...reserved];
  const fits = (i) =>
    values[i] != null && chosen.every((j) => Math.abs(i - j) >= minGap);

  // 1. Latest session.
  for (let i = n - 1; i >= 0; i--) {
    if (values[i] == null) continue;
    if (fits(i)) chosen.push(i);
    break;
  }

  // 2. Running bests, walked newest first so that when records cluster the
  //    surviving label is the later, higher one.
  const records = [];
  let runningMax = -Infinity;
  values.forEach((value, i) => {
    if (value == null || value <= runningMax) return;
    runningMax = value;
    records.push(i);
  });
  for (let k = records.length - 1; k >= 0 && chosen.length < maxDense; k--) {
    if (fits(records[k])) chosen.push(records[k]);
  }

  // 3. Sweep left to right filling any remaining gap that clears the spacing
  //    rule, until the budget runs out. A fixed stride was tempting here, but it
  //    lands next to the labels already placed and gets rejected, leaving a flat
  //    stretch with half the labels it has room for.
  for (let i = 0; i < n && chosen.length < maxDense; i++) {
    if (fits(i)) chosen.push(i);
  }

  const result = new Set(chosen);
  reserved.forEach((i) => result.delete(i));
  return result;
}

/**
 * Faint dashed verticals at each January 1, with the year beneath them. Turns the
 * old floating year text into a deliberate timeline divider.
 *
 * Returned as an array (not a component) because Recharts only recognises
 * ReferenceLine as a direct child of the chart.
 *
 * @param {Array} yearLabels - [{ date, label }] from getYearLabels.
 * @param {boolean} [showLabels] - Pass false when the x axis is already printing
 *   years (see getDateTickProps' axisShowsYears). The lines still divide the
 *   decade, but a second row of identical years is just clutter.
 */
export function renderYearDividers(yearLabels, showLabels = true) {
  if (!yearLabels?.length) return null;

  return yearLabels.map(({ date, label }) => (
    <ReferenceLine
      key={`year-${date}`}
      x={date}
      stroke={AXIS_TEXT_COLOR}
      strokeOpacity={0.25}
      strokeDasharray="3 7"
      label={
        showLabels
          ? {
              value: label,
              position: "insideBottom",
              fontSize: 12,
              fill: AXIS_TEXT_COLOR,
              opacity: 0.8,
            }
          : undefined
      }
    />
  ));
}

// The same gold as every other meet mark in the app (components/meet-medal.js).
const MEET_MARKER_COLOR = MEET_GOLD;

/**
 * Progress guides keep just the medal above each meet. The full charts
 * also draw a vertical guide. Both use the same date anchor and tooltip.
 *
 * Returned as an array for the same reason as renderYearDividers: Recharts
 * only recognises ReferenceLine as a direct child of the chart. Meets outside
 * the chart's time range are discarded by Recharts, not drawn at the edge.
 *
 * @param {Map|null} meetDays - From the data provider (lib/meet-detection.js).
 * @param {Object} [options]
 * @param {string|string[]} [options.liftTypes] - Only mark meets where one of
 *   these lifts was lifted (a squat chart skips a bench-only meet). Omit to
 *   mark every meet.
 * @param {boolean} [options.compact] - Small standalone medal for progress guides.
 */
export function renderMeetMarkers(
  meetDays,
  { liftTypes, compact = false } = {},
) {
  if (!meetDays?.size) return null;
  const wanted = liftTypes
    ? new Set(Array.isArray(liftTypes) ? liftTypes : [liftTypes])
    : null;

  const markers = [];
  for (const [date, { topSets }] of meetDays) {
    const sets = Object.values(topSets).filter(
      (set) => !wanted || wanted.has(set.liftType),
    );
    if (wanted && sets.length === 0) continue;

    const [y, m, d] = date.split("-").map(Number);

    markers.push(
      <ReferenceLine
        key={`meet-${date}`}
        x={Date.UTC(y, m - 1, d)}
        stroke={compact ? "none" : MEET_MARKER_COLOR}
        strokeOpacity={0.55}
        strokeWidth={1.25}
        ifOverflow="discard"
        label={{
          content: ({ viewBox }) => (
            <MeetBadge x={viewBox.x} y={viewBox.y} compact={compact} />
          ),
        }}
      />,
    );
  }
  return markers;
}

// A medal on a ribbon inside a ringed disc, at the top of the plot.
// Drawn in SVG so it scales with the chart and takes the theme's
// background, and fades in after the series has drawn.
function MeetBadge({ x, y, compact }) {
  const radius = compact ? 7 : 9;
  const scale = compact ? 0.78 : 1;
  const cy = y + radius + 2;
  return (
    <g style={{ cursor: "default" }} opacity={0}>
      <animate
        attributeName="opacity"
        from="0"
        to="1"
        begin="0.6s"
        dur="0.5s"
        fill="freeze"
      />
      <circle
        cx={x}
        cy={cy}
        r={radius}
        fill="var(--background)"
        stroke={MEET_MARKER_COLOR}
        strokeWidth={1.5}
      />
      <g transform={`translate(${x} ${cy}) scale(${scale})`}>
        <path
          d="M -3.2 -5.5 L 0 -0.8 L 3.2 -5.5"
          fill="none"
          stroke={MEET_MARKER_COLOR}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={0} cy={2.2} r={3} fill={MEET_MARKER_COLOR} />
      </g>
    </g>
  );
}

// A session between two breaks has no line segment. Keep it visible even
// on long ranges where rendering a dot for every session is too expensive.
// isSolid works as on TopPointMarkers.
export function IsolatedSessions({ rows, dataKey, color, isSolid }) {
  return rows
    .filter(
      (row, i) =>
        !row.gap &&
        (!i || rows[i - 1].gap) &&
        (i === rows.length - 1 || rows[i + 1].gap),
    )
    .map((row) => (
      <ReferenceDot
        key={row.date}
        x={row.rechartsDate}
        y={row[dataKey]}
        r={3}
        fill={!isSolid || isSolid(row) ? color : "var(--background)"}
        stroke={!isSolid || isSolid(row) ? "var(--background)" : color}
      />
    ));
}
