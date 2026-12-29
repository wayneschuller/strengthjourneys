/** @format */
// Strength-level bar: shows where a lifter's E1RM sits on the
// physically-active → elite spectrum for a given lift, what the next level asks
// for, and a readout for any point on it (hover, drag, tap or arrow keys).
//
// Reusable wherever a lift's current E1RM is visible (log page, analyzer,
// progress-guide, future AI coaching). StrengthLevelTooltipBody is the
// tooltip for the log's strength level badge.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  useAthleteBio,
  getStrengthRatingForE1RM,
  STRENGTH_LEVEL_EMOJI,
  getStandardForLiftDate,
  getStrengthLevelForWorkouts,
} from "@/hooks/use-athlete-biodata";
import { NEXT_TIER } from "@/lib/celebration";
import { estimateE1RM, estimateWeightForReps } from "@/lib/estimate-e1rm";
import { getReadableDateString } from "@/lib/date-utils";
import { buzz, HAPTIC } from "@/lib/haptics";
import { LIFT_TYPE_TO_PERCENTILE_KEY } from "@/lib/strength-circles/strength-score";
import {
  getLiftPercentiles,
  pickBestUniverse,
} from "@/lib/strength-circles/universe-percentiles";
import { cn } from "@/lib/utils";
import { toKg, unitTypeFor } from "@/lib/weight-units";

const LIFT_STRENGTH_SLUGS = {
  "Back Squat": "squat",
  "Bench Press": "bench-press",
  Deadlift: "deadlift",
  "Strict Press": "strict-press",
};

// The standard as of the session date when the bio allows it, so an old
// session is rated against the age the lifter was then.
export function getStrengthStandard({
  liftType,
  standards,
  age,
  sessionDate,
  bodyWeight,
  sex,
  isMetric,
  bodyweightSeries = null,
}) {
  return sessionDate && age && bodyWeight != null && sex != null
    ? getStandardForLiftDate(
        age,
        sessionDate,
        bodyWeight,
        sex,
        liftType,
        isMetric ?? false,
        bodyweightSeries,
      )
    : standards?.[liftType];
}

// Log rows and shared cards must use the same historical standard and label.
export function getSessionStrengthBadge({ workouts, formula, ...options }) {
  const standard = getStrengthStandard(options);
  if (!standard) return null;
  const { liftType, isMetric } = options;
  const result = getStrengthLevelForWorkouts(
    workouts,
    liftType,
    { [liftType]: standard },
    formula || "Brzycki",
    isMetric ?? false,
  );
  if (!result) return null;
  const { rating, bestE1RM } = result;
  return {
    ...result,
    standard,
    ratingEmoji: STRENGTH_LEVEL_EMOJI[rating] ?? "",
    ratingLabel:
      rating === "Elite" && bestE1RM > standard.elite ? "Beyond Elite" : rating,
  };
}

// The lightest weight on the plate grid whose e1RM at `reps` reaches the
// target. Starts from the formula's inverse and steps up past its rounding.
function getWeightToReach(targetE1rm, reps, formula, isMetric) {
  const step = isMetric ? 2.5 : 5;
  let weight =
    Math.floor(estimateWeightForReps(targetE1rm, reps, formula) / step) * step;
  for (let i = 0; i < 20; i += 1) {
    if (estimateE1RM(reps, weight, formula) >= targetE1rm) return weight;
    weight += step;
  }
  return null;
}

/**
 * Where an e1RM sits and what the next level asks for. With `reps` it also
 * names the set at that rep count that would get there.
 */
export function StrengthLevelTooltipBody({
  liftType,
  e1rmValue,
  standard,
  isMetric,
  reps = null,
  e1rmFormula = "Brzycki",
}) {
  if (!standard?.elite || !e1rmValue) return null;
  const rating = getStrengthRatingForE1RM(e1rmValue, standard);
  if (!rating) return null;

  const unit = isMetric ? "kg" : "lb";
  const emoji = STRENGTH_LEVEL_EMOJI[rating] ?? "";
  const nextTierInfo = NEXT_TIER[rating];
  const nextTierValue = nextTierInfo ? standard[nextTierInfo.key] : null;
  const diff = nextTierValue ? Math.ceil(nextTierValue - e1rmValue) : null;
  const nextEmoji = nextTierInfo
    ? (STRENGTH_LEVEL_EMOJI[nextTierInfo.name] ?? "")
    : "";
  const setToReach =
    nextTierValue && diff > 0 && reps >= 1 && reps <= 10
      ? getWeightToReach(nextTierValue, reps, e1rmFormula, isMetric)
      : null;

  return (
    <>
      <p className="font-semibold">{liftType}</p>
      <p>
        {emoji} {rating} · E1RM {Math.round(e1rmValue)}
        {unit}
      </p>
      {nextTierInfo && diff > 0 ? (
        <>
          <p className="text-muted-foreground">
            {nextEmoji} {nextTierInfo.name} at {Math.round(nextTierValue)}
            {unit}, {diff}
            {unit} to go
          </p>
          {setToReach && (
            <p className="text-muted-foreground">
              {reps === 1 ? "A single at " : `A set of ${reps}@`}
              {setToReach}
              {unit} would get you there
            </p>
          )}
        </>
      ) : nextTierInfo ? (
        <p className="text-muted-foreground">
          {nextEmoji} {nextTierInfo.name}, you&apos;re there!
        </p>
      ) : (
        <p className="text-muted-foreground">Top of the chart!</p>
      )}
    </>
  );
}

// How near the pointer must come to a landmark, in % of the bar, to land on it.
const SNAP_PCT = 1.5;
const BAR_GRADIENT = "linear-gradient(to right, #EAB308, #86EFAC, #166534)";

/**
 * The bar itself. Hover it, drag along it, tap it or use the arrow keys, and
 * a readout says what that e1RM would mean: its level, how far it is from
 * this session, the set that would get there and who it beats.
 *
 * `reps` is the rep count of the session's best set, so the set it suggests
 * is one the lifter is already doing. `bestSet` is the lift's best ever and
 * `yearBestSet` its best of the last 12 months, each as
 * `{ e1rm, reps, weight, date }` in the display unit, or null for no mark.
 */
export function StrengthBar({
  liftType,
  e1rmValue,
  standards,
  age,
  sessionDate,
  bodyWeight,
  sex,
  isMetric,
  reps = null,
  e1rmFormula = "Brzycki",
  bestSet = null,
  yearBestSet = null,
  showNextLevel = true,
}) {
  const { bodyweightSeries } = useAthleteBio();
  const trackRef = useRef(null);
  // The e1RM being explored, or null when the bar is at rest.
  const [explored, setExplored] = useState(null);
  const isExploring = explored != null;

  // A tap leaves the readout up, so the next tap elsewhere puts it away.
  useEffect(() => {
    if (!isExploring) return;
    const close = (event) => {
      if (!trackRef.current?.contains(event.target)) setExplored(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [isExploring]);

  const standard = getStrengthStandard({
    liftType,
    standards,
    age,
    sessionDate,
    bodyWeight,
    sex,
    isMetric,
    bodyweightSeries,
  });

  if (!standard?.elite || !e1rmValue) return null;

  const rating = getStrengthRatingForE1RM(e1rmValue, standard);
  if (!rating) return null;

  const unit = unitTypeFor(isMetric);
  const marks = getBestMarks({ e1rmValue, bestSet, yearBestSet });
  const markValues = marks.map((mark) => mark.e1rm);
  const { min, max, segments } = getBarScale(standard, [
    e1rmValue,
    ...markValues,
  ]);
  const toPct = (value) => ((value - min) / (max - min)) * 100;
  const pct = toPct(e1rmValue);

  const nextTier = NEXT_TIER[rating];
  const toNext = nextTier
    ? Math.ceil(standard[nextTier.key] - e1rmValue)
    : null;

  // Points worth landing on exactly; the pointer is drawn to them.
  const landmarks = [
    e1rmValue,
    ...markValues,
    ...segments.slice(1).map((segment) => segment.from),
  ];
  const step = isMetric ? 1 : 2;

  const explore = (value, { withBuzz = false } = {}) => {
    const next = Math.min(max, Math.max(min, value));
    if (
      withBuzz &&
      explored != null &&
      getStrengthRatingForE1RM(next, standard) !==
        getStrengthRatingForE1RM(explored, standard)
    ) {
      buzz(HAPTIC.page);
    }
    setExplored(next);
  };

  const exploreAt = (event) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect?.width) return;
    const raw = min + ((event.clientX - rect.left) / rect.width) * (max - min);
    const nearest = landmarks.reduce((a, b) =>
      Math.abs(b - raw) < Math.abs(a - raw) ? b : a,
    );
    const snaps = Math.abs(toPct(nearest) - toPct(raw)) <= SNAP_PCT;
    explore(snaps ? nearest : Math.round(raw / step) * step, {
      withBuzz: event.pointerType === "touch",
    });
  };

  const handleKeyDown = (event) => {
    const from = explored ?? e1rmValue;
    const moves = {
      ArrowRight: from + step,
      ArrowUp: from + step,
      ArrowLeft: from - step,
      ArrowDown: from - step,
      // To the next level up or down, rather than a longer blind jump.
      PageUp: landmarks.filter((l) => l > from).sort((a, b) => a - b)[0] ?? max,
      PageDown:
        landmarks.filter((l) => l < from).sort((a, b) => b - a)[0] ?? min,
      Home: min,
      End: max,
    };
    if (event.key === "Escape") {
      setExplored(null);
    } else if (event.key in moves) {
      event.preventDefault();
      explore(moves[event.key]);
    }
  };

  const strengthHref = LIFT_STRENGTH_SLUGS[liftType]
    ? `/strength-levels/${LIFT_STRENGTH_SLUGS[liftType]}`
    : "/strength-levels";
  const shownValue = explored ?? e1rmValue;
  const shownRating = getStrengthRatingForE1RM(shownValue, standard);

  return (
    <div>
      <div className="text-muted-foreground flex items-baseline justify-between gap-3 text-xs">
        <Link
          href={strengthHref}
          className="hover:text-foreground transition-colors"
        >
          <span className="text-foreground font-semibold">
            {STRENGTH_LEVEL_EMOJI[rating]} {rating}
          </span>{" "}
          <span className="tabular-nums">
            · E1RM {Math.round(e1rmValue)}
            {unit}
          </span>
        </Link>
        {/* To a new athlete, "46lb to Beginner" reads as the next weight to try. */}
        <span className="text-right tabular-nums">
          {!showNextLevel ? null : nextTier ? (
            <>
              <span className="text-foreground font-semibold">
                {toNext}
                {unit}
              </span>{" "}
              to {nextTier.name}
            </>
          ) : (
            "Top of the chart!"
          )}
        </span>
      </div>

      {/* Taller than the bar it draws, so a thumb can find it. pan-y leaves
          up-and-down drags to the page; role="slider" keeps sideways ones
          from turning the session (see useSessionSwipe). */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={`Explore ${liftType} strength levels`}
        aria-valuemin={Math.round(min)}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(shownValue)}
        aria-valuetext={`${Math.round(shownValue)}${unit}, ${shownRating}`}
        className="group focus-visible:ring-ring relative flex h-8 cursor-crosshair touch-pan-y items-center rounded-md outline-none select-none focus-visible:ring-2"
        onPointerDown={(event) => {
          if (event.pointerType === "touch") {
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          exploreAt(event);
        }}
        onPointerMove={exploreAt}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setExplored(null);
        }}
        onPointerCancel={() => setExplored(null)}
        onKeyDown={handleKeyDown}
        onBlur={() => setExplored(null)}
      >
        <div className="relative h-2.5 w-full transition-[height] duration-200 group-hover:h-3.5">
          {/* The whole scale, faint, with the part already earned lit over it. */}
          <div
            className="absolute inset-0 rounded-full opacity-25"
            style={{ background: BAR_GRADIENT }}
          />
          <div
            className="absolute inset-0 rounded-full transition-[clip-path] duration-500"
            style={{
              background: BAR_GRADIENT,
              clipPath: `inset(0 ${100 - pct}% 0 0)`,
            }}
          />
          {segments.slice(1).map((segment) => (
            <div
              key={segment.name}
              className="bg-card absolute inset-y-0 w-0.5 -translate-x-1/2"
              style={{ left: `${toPct(segment.from)}%` }}
            />
          ))}
          {marks.map((mark) => (
            <div
              key={mark.label}
              className={cn(
                "border-foreground bg-card absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 border-2",
                mark.shapeClass,
              )}
              style={{ left: `${toPct(mark.e1rm)}%` }}
            />
          ))}
          <div
            className="bg-foreground ring-card absolute top-1/2 h-5 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-md ring-2 transition-[left] duration-500"
            style={{ left: `${pct}%` }}
          />
          {isExploring && (
            <div
              className="border-foreground bg-foreground/20 pointer-events-none absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
              style={{ left: `${toPct(explored)}%` }}
            />
          )}
        </div>
        {isExploring && (
          <div
            aria-hidden="true"
            className="bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 pointer-events-none absolute bottom-full z-20 w-60 -translate-x-1/2 rounded-lg border px-3 py-2 text-xs shadow-lg"
            // Held inside the bar, because the card clips what leaves it.
            style={{
              left: `clamp(7.5rem, ${toPct(explored)}%, 100% - 7.5rem)`,
            }}
          >
            <StrengthReadout
              value={explored}
              e1rmValue={e1rmValue}
              mark={marks.find((mark) => mark.e1rm === explored)}
              standard={standard}
              liftType={liftType}
              age={age}
              bodyWeight={bodyWeight}
              sex={sex}
              isMetric={isMetric}
              reps={reps}
              e1rmFormula={e1rmFormula}
            />
          </div>
        )}
      </div>

      <div className="text-muted-foreground flex text-[10px] leading-4">
        {segments.map(({ name, from, to }) => {
          const isShown = name === shownRating;
          return (
            <div
              key={name}
              className={cn(
                "flex min-w-0 justify-center gap-1 whitespace-nowrap transition-colors",
                isShown && "text-foreground font-semibold",
              )}
              style={{ width: `${toPct(to) - toPct(from)}%` }}
            >
              <span>{STRENGTH_LEVEL_EMOJI[name]}</span>
              {/* On a phone the narrow levels only have room for the emoji. */}
              <span className="hidden md:inline">
                {name === "Physically Active" ? "Active" : name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// What the explored point on the bar means to this lifter.
function StrengthReadout({
  value,
  e1rmValue,
  mark,
  standard,
  liftType,
  age,
  bodyWeight,
  sex,
  isMetric,
  reps,
  e1rmFormula,
}) {
  const unit = unitTypeFor(isMetric);
  const rating = getStrengthRatingForE1RM(value, standard);
  const isSession = value === e1rmValue;
  const diff = Math.round(value) - Math.round(e1rmValue);
  const setToReach =
    value > e1rmValue && !mark && reps >= 1 && reps <= 10
      ? getWeightToReach(value, reps, e1rmFormula, isMetric)
      : null;

  const percentileKey = LIFT_TYPE_TO_PERCENTILE_KEY[liftType];
  const percentilesFor = (e1rm) =>
    percentileKey && age && bodyWeight && sex
      ? getLiftPercentiles(
          age,
          toKg(bodyWeight, unit),
          sex === "female" ? "female" : "male",
          percentileKey,
          toKg(e1rm, unit),
        )
      : null;
  // One crowd for the whole bar, the one LiftPercentileLine quotes under it.
  // Picking the best crowd at each point would make the number drop as the
  // weight goes up.
  const crowd = pickBestUniverse(percentilesFor(e1rmValue)) ?? {
    universe: "General Population",
    label: "the general population",
  };
  const percentile = percentilesFor(value)?.[crowd.universe];

  return (
    <div className="space-y-0.5 tabular-nums">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold">
          {Math.round(value)}
          {unit}
        </span>
        <span className="font-medium">
          {STRENGTH_LEVEL_EMOJI[rating]} {rating}
        </span>
      </div>
      <p className="text-muted-foreground">
        {isSession
          ? "This session's best E1RM"
          : mark
            ? `${mark.label}: ${mark.reps}@${mark.weight}${unit}, ${getReadableDateString(mark.date)}`
            : diff === 0
              ? "Level with this session"
              : `${Math.abs(diff)}${unit} ${diff > 0 ? "above" : "below"} this session`}
      </p>
      {setToReach && (
        <p className="text-muted-foreground">
          {reps === 1 ? "A single at " : `A set of ${reps}@`}
          {setToReach}
          {unit} would get you there
        </p>
      )}
      {percentile != null && (
        <p className="text-muted-foreground">
          Stronger than {percentile}% of {crowd.label}
        </p>
      )}
    </div>
  );
}

// The lifter's own bests to mark on the bar. A best this session already
// reached sits under its thumb and needs no mark. The 12-month best can also
// fall below the session, when the log is open on an old, stronger day.
function getBestMarks({ e1rmValue, bestSet, yearBestSet }) {
  const marks = [];
  if (
    yearBestSet &&
    yearBestSet.e1rm !== e1rmValue &&
    yearBestSet.e1rm !== bestSet?.e1rm
  ) {
    marks.push({
      ...yearBestSet,
      label: "12-month best",
      shapeClass: "rounded-full",
    });
  }
  if (bestSet?.e1rm > e1rmValue) {
    marks.push({
      ...bestSet,
      label: "Your best ever",
      shapeClass: "rotate-45 rounded-[2px]",
    });
  }
  return marks;
}

// The levels as stretches of the bar. It runs past Elite so that level has
// some width too, and stretches at either end to keep the lifter's own marks
// on it.
function getBarScale(standard, marks) {
  const { physicallyActive, beginner, intermediate, advanced, elite } =
    standard;
  const range = elite - physicallyActive;
  const lowest = Math.min(...marks);
  const min =
    lowest < physicallyActive
      ? Math.max(0, lowest - range * 0.05)
      : physicallyActive;
  const max = Math.max(elite + range * 0.12, Math.max(...marks) + range * 0.05);
  const starts = [
    ["Physically Active", min],
    ["Beginner", beginner],
    ["Intermediate", intermediate],
    ["Advanced", advanced],
    ["Elite", elite],
  ];
  return {
    min,
    max,
    segments: starts.map(([name, from], i) => ({
      name,
      from,
      to: starts[i + 1]?.[1] ?? max,
    })),
  };
}
