import { useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { getDisplayWeight } from "@/lib/processing-utils";
import { getReadableDateString } from "@/lib/date-utils";
import { e1rmFormulae } from "@/lib/estimate-e1rm";
import { formatSetText } from "@/lib/missed-sets";
import { getConsecutiveWorkoutGroups } from "@/components/home-dashboard/session-exercise-block";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useLiftColors } from "@/hooks/use-lift-colors";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { MeetTooltipLine } from "@/components/meet-medal";

/**
 * Renders a compact inline summary of a session's sets as "reps@weight" pairs, optionally
 * preceded by the session date.
 *
 * @param {Object} props
 * @param {string} [props.date] - ISO date string (YYYY-MM-DD) for the session; displayed only when showDate is true.
 * @param {Array} props.lifts - Array of lift objects to display (each must have reps, weight, and unitType).
 * @param {boolean} [props.isMetric] - When true, displays weights in kg; defaults to reading each lift's native unitType.
 * @param {boolean} [props.showDate] - Whether to prefix the row with the formatted date; defaults to true.
 */
export const SessionRow = ({ date, lifts, isMetric, showDate = true }) => {
  if (!lifts || lifts.length === 0) return null;

  const formattedDate = date ? getReadableDateString(date, true) : null;

  const groups = getConsecutiveWorkoutGroups(lifts);

  return (
    <div className="text-xs">
      {showDate && formattedDate && (
        <>
          <span className="font-semibold">{formattedDate}:</span>{" "}
        </>
      )}
      <span className="mr-1 font-semibold">Sets:</span>
      {groups.map((group, index) => {
        const firstLift = lifts[group[0]];
        const count = group.length;
        const { value, unit } = getDisplayWeight(firstLift, isMetric ?? false);
        const text = formatSetText({
          reps: firstLift.reps,
          weight: value,
          unit,
          count,
        });
        return (
          <span key={index}>
            {text}
            {index < groups.length - 1 && ", "}
          </span>
        );
      })}
    </div>
  );
};

// Shared function to create tooltip content for a lift
// tuple.displayUnit is set by processVisualizerData (already converted to user's preferred unit)
const createLiftTooltipContent = (liftType, tuple, color) => {
  const reps = tuple[`${liftType}_reps`];
  const weight = tuple[`${liftType}_weight`];
  const oneRepMax = tuple[`${liftType}`];
  const displayUnit = tuple.displayUnit || "";

  if (!reps || !weight || !oneRepMax) return null;

  const labelContent =
    reps === 1
      ? `Lifted ${reps}@${weight}${displayUnit}`
      : `Potential 1@${oneRepMax}${displayUnit} from lifting ${reps}@${weight}${displayUnit}`;

  return {
    liftType,
    label: labelContent,
    color: color,
    reps,
  };
};

/**
 * The meet line for a chart tooltip: the medal and the meet's name when the
 * hovered day was a meet, nothing otherwise. The date is left off because the
 * tooltip already leads with it.
 *
 * @param {Object} props
 * @param {string} props.date - The hovered day, "YYYY-MM-DD".
 */
export const ChartTooltipMeetLine = ({ date }) => {
  const { meetDays } = useUserLiftingData();
  const meetDay = date ? meetDays?.get(date) : null;
  if (!meetDay) return null;
  return <MeetTooltipLine meet={{ date, ...meetDay }} showDate={false} />;
};

const TOOLTIP_RESIZE_SPRING = { type: "spring", stiffness: 520, damping: 42 };

// The tooltip card, easing to its new size as the hovered day's rows change.
// The size is measured from the content because Motion's layout animations
// would also chase the Recharts wrapper's position as the tooltip follows the
// pointer. The card itself clips, so its own shadow still shows.
function ResizingTooltipCard({ children }) {
  const contentRef = useRef(null);
  const [size, setSize] = useState(null);
  const prefersReducedMotion = useReducedMotion();

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const observer = new ResizeObserver(([entry]) => {
      const [box] = entry.borderBoxSize;
      setSize({ width: box.inlineSize, height: box.blockSize });
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <motion.div
      className="border-border/50 bg-background box-content overflow-hidden rounded-lg border text-xs shadow-xl"
      initial={false}
      animate={size ?? undefined}
      transition={
        prefersReducedMotion ? { duration: 0 } : TOOLTIP_RESIZE_SPRING
      }
    >
      <div
        ref={contentRef}
        className="grid w-max max-w-[17rem] min-w-[8rem] items-start gap-1.5 px-2.5 py-1.5"
      >
        {children}
      </div>
    </motion.div>
  );
}

// Shared tooltip UI component
const TooltipUI = ({ date, dateLabel, tooltipsPerLift }) => (
  <ResizingTooltipCard>
    <p className="font-bold">{dateLabel}</p>
    <ChartTooltipMeetLine date={date} />
    {tooltipsPerLift.map(({ liftType, label, color, reps }) => (
      <div key={liftType}>
        <div className="flex flex-row items-center">
          <div
            className="mr-1 h-2.5 w-2.5 shrink-0 rounded-[2px]"
            style={{ backgroundColor: color }}
          />
          <div className="font-semibold">{liftType}</div>
        </div>
        <div className="">{label}</div>
      </div>
    ))}
  </ResizingTooltipCard>
);

/**
 * Recharts tooltip content for the multi-lift E1RM area chart, showing each selected lift's
 * date, lift type name, and estimated one-rep max for the hovered data point.
 *
 * @param {Object} props
 * @param {boolean} props.active - Whether the tooltip is currently active (provided by Recharts).
 * @param {Array} props.payload - Recharts payload array for the hovered data point.
 * @param {*} props.label - Recharts label value (unused; date is read from payload).
 * @param {string[]} props.selectedLiftTypes - List of lift type names currently displayed on the chart.
 * @param {Object} [props.row] - Chart data row to show instead of the hovered one (see useHoverSnap).
 */
export const MultiLiftTooltipContent = ({
  active,
  payload,
  label,
  selectedLiftTypes,
  row,
}) => {
  if (!active || !payload?.length) return null;

  const tuple = row ?? payload[0].payload;
  const dateLabel = getReadableDateString(tuple.date, true);
  const tooltipsPerLift = selectedLiftTypes
    .map((liftType) =>
      createLiftTooltipContent(liftType, tuple, payload[0].color),
    )
    .filter(Boolean);

  return (
    <TooltipUI
      date={tuple.date}
      dateLabel={dateLabel}
      tooltipsPerLift={tooltipsPerLift}
    />
  );
};

// Helper function to get session lifts grouped by lift type (reused from visualizer-tonnage.js)
function getSessionLiftsByType(parsedData, dateStr, chartLiftType) {
  if (!parsedData || !dateStr) return {};

  // Filter lifts for the given date
  const sessionLifts = parsedData.filter(
    (lift) =>
      lift.date === dateStr &&
      (!chartLiftType || lift.liftType === chartLiftType),
  );

  // Group by lift type
  const liftsByType = {};
  sessionLifts.forEach((lift) => {
    if (!liftsByType[lift.liftType]) {
      liftsByType[lift.liftType] = [];
    }
    liftsByType[lift.liftType].push(lift);
  });

  return liftsByType;
}

/**
 * Recharts tooltip content for a single-lift E1RM chart, showing the date, lift name, estimated
 * one-rep max, and the raw sets logged that session (fetched from parsedData).
 *
 * @param {Object} props
 * @param {boolean} props.active - Whether the tooltip is currently active (provided by Recharts).
 * @param {Array} props.payload - Recharts payload array for the hovered data point.
 * @param {*} props.label - Recharts label value (unused; date is read from payload).
 * @param {string} props.liftType - Display name of the lift being charted.
 * @param {Array} props.parsedData - Full parsed lifting dataset used to look up session sets.
 * @param {string} [props.liftColor] - Hex color for the lift's color swatch; falls back to the lift color from context.
 * @param {boolean} [props.isMetric] - When true, displays weights in kg; otherwise lb.
 * @param {string} [props.latestDate] - The latest session's date ("YYYY-MM-DD"); that day is tagged "Latest".
 */
export const SingleLiftTooltipContent = ({
  active,
  payload,
  label,
  liftType,
  parsedData,
  liftColor,
  isMetric,
  latestDate,
}) => {
  const { getColor } = useLiftColors();
  if (!active || !payload?.length) return null;

  const tuple = payload[0].payload;
  const dateStr = tuple.date; // "YYYY-MM-DD" format
  const dateLabel = getReadableDateString(tuple.date, true);
  const tooltipContent = createLiftTooltipContent(
    liftType,
    tuple,
    payload[0].color,
  );

  // Get session lifts for this date and lift type
  const sessionLiftsByType =
    parsedData && dateStr
      ? getSessionLiftsByType(parsedData, dateStr, liftType)
      : null;

  const lifts = sessionLiftsByType?.[liftType] || [];

  if (!tooltipContent) return null;

  return (
    <ResizingTooltipCard>
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">{dateLabel}</p>
        {dateStr === latestDate && (
          <span className="bg-muted text-foreground rounded px-1.5 font-semibold">
            Latest
          </span>
        )}
      </div>
      <ChartTooltipMeetLine date={dateStr} />
      <div className="flex flex-row items-center">
        <div
          className="mr-1 h-2.5 w-2.5 shrink-0 rounded-[2px]"
          style={{ backgroundColor: liftColor || getColor(liftType) }}
        />
        <div className="font-semibold">{liftType}</div>
      </div>
      <div className="">{tooltipContent.label}</div>
      {lifts.length > 0 && (
        <div className="mt-1">
          <SessionRow
            date={dateStr}
            lifts={lifts}
            isMetric={isMetric ?? false}
            showDate={false}
          />
        </div>
      )}
    </ResizingTooltipCard>
  );
};

/**
 * Dropdown that lets the user switch between available E1RM estimation algorithms
 * (e.g. Brzycki, Epley, etc.). Used in visualizer chart footers.
 *
 * @param {Object} props
 * @param {string} props.e1rmFormula - Currently selected formula name.
 * @param {function(string)} props.setE1rmFormula - Callback to update the selected formula.
 * @param {boolean} [props.compact] - On a phone, drop the label and narrow the control so it shares a row.
 */
export function E1RMFormulaSelect({
  e1rmFormula,
  setE1rmFormula,
  compact = false,
}) {
  return (
    <div className="flex flex-row items-center space-x-2">
      <div className={`text-sm font-light ${compact ? "hidden sm:block" : ""}`}>
        E1RM Algorithm
      </div>
      <Select value={e1rmFormula} onValueChange={setE1rmFormula}>
        <SelectTrigger
          className={`rounded-lg sm:ml-auto ${
            compact ? "w-[130px] sm:w-[160px]" : "w-[160px]"
          }`}
          aria-label="E1RM algorithm"
        >
          <SelectValue placeholder="Brzycki" />
        </SelectTrigger>
        <SelectContent className="rounded-xl">
          {e1rmFormulae.map((formula) => (
            <SelectItem key={formula} value={formula} className="rounded-lg">
              {formula}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Recharts custom label that renders a user-supplied text annotation (from the "label" column
 * in the Google Sheet) as a bordered badge below a chart data point.
 *
 * @param {Object} props
 * @param {number} props.x - SVG x coordinate provided by Recharts.
 * @param {number} props.y - SVG y coordinate provided by Recharts.
 * @param {string} [props.value] - Label text to display; truncated at 20 characters.
 */
export const SpecialHtmlLabel = ({ x, y, value }) => {
  if (!value) return null;

  const maxChars = 20;
  // Trim the label if it's longer than the specified max characters
  const trimmedValue =
    value.length > maxChars ? value.slice(0, maxChars) + "..." : value;

  return (
    <foreignObject x={x - 50} y={y + 220} width={100} height={50}>
      <div
        className="rounded-md border p-2 text-center text-xs tracking-tight shadow-lg"
        title={value}
      >
        {trimmedValue}
      </div>
    </foreignObject>
  );
};
