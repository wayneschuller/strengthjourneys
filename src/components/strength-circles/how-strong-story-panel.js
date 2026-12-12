/**
 * First-person story panel for How Strong Am I.
 * Drag a slider or tap a step button and
 * the weights and rings move together. Deliberately no typed number fields —
 * every other tool here is slider-and-toggle because that is what works on a
 * phone. Bench leads; squat and deadlift follow. Lives on the same surface as
 * the rings — no nested card — so the two columns read as one instrument.
 * Weights arrive already converted to the displayed unit, so this file only
 * ever formats and echoes back display values.
 */

import { useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { Copy, Minus, Plus, RotateCcw, Sparkles, Upload } from "lucide-react";

import { LiftArtwork } from "@/components/lift-artwork";
import { GoogleLogo } from "@/components/onboarding/google-sign-in";
import { QUICK_ENTRY_FORMAT_ID } from "@/components/onboarding/quick-lifts-entry";
import { CompactAthleteBio } from "@/components/strength-levels/compact-athlete-bio";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { getLocalYmdDaysAgo } from "@/lib/date-utils";
import { getUniverseOfLabel } from "@/components/strength-circles/strength-circles-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  getStrengthRatingForE1RM,
  STRENGTH_LEVEL_EMOJI,
  useAthleteBio,
} from "@/hooks/use-athlete-biodata";
import { getStrengthLevelsPath } from "@/lib/lifts/lift-registry";
import { getRatingBadgeVariant } from "@/lib/strength-level-ui";
import { cn } from "@/lib/utils";
import { LB_PER_KG, toKg, unitTypeFor } from "@/lib/weight-units";
import { ordinal } from "@/lib/format-utils";

const STORY_LIFTS = [
  {
    key: "bench",
    label: "Bench Press",
    linkText: "bench press",
    href: "/calculator/bench-press-1rm-calculator",
  },
  {
    key: "squat",
    label: "Back Squat",
    linkText: "squat",
    href: "/calculator/squat-1rm-calculator",
  },
  {
    key: "deadlift",
    label: "Deadlift",
    linkText: "deadlift",
    href: "/calculator/deadlift-1rm-calculator",
  },
];

const STORY_LINK_CLASSES =
  "font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline";

export function HowStrongStoryPanel({
  liftWeights,
  onLiftChange,
  onReset,
  onResetTo90d,
  onUnitChange,
  usingUserData,
  queryHydrated = false,
  hasArrivalLiftQuery = false,
  arrivalLifts = {},
  prWeights,
  recent90d,
  results,
  activeUniverse,
  chartPercentiles,
  onCopyResult,
  firstName,
  showImportTeaser,
  historySlot,
}) {
  const {
    age,
    sex,
    bodyWeight,
    isMetric,
    bioDataIsDefault,
    bioDataIsInitialized,
  } = useAthleteBio();
  const prefersReducedMotion = useReducedMotion();

  // Calling a stranger's example numbers "Beginner" on arrival is a verdict on
  // someone we know nothing about, so without a log to read from each lift waits
  // until its own slider has been set — or until a shared URL already named it.
  const [movedLifts, setMovedLifts] = useState({});
  // Details open on arrival for a visitor who has not given them, folded to
  // the story sentence once they have. Decided once, never mid-typing; see
  // CompactAthleteBio for when it folds itself.
  const [bioOpenChoice, setBioOpenChoice] = useState(null);
  const [draggingLift, setDraggingLift] = useState(null);
  if (bioOpenChoice === null && bioDataIsInitialized) {
    setBioOpenChoice(bioDataIsDefault);
  }
  const bioOpen = bioOpenChoice ?? bioDataIsDefault;

  // No log, no arrival URL, no saved bio: invite play. Wait until the URL has
  // been read so a shared link cannot flash a pulse then snatch it away.
  // Bio thumbs stay still when this browser already has a profile, or when the
  // URL already supplied lift numbers — both count as engagement.
  const invitePlay =
    queryHydrated &&
    !usingUserData &&
    !hasArrivalLiftQuery &&
    !prefersReducedMotion;
  const hintBench = invitePlay && !movedLifts.bench;

  const unit = isMetric ? "kg" : "lb";
  const min = isMetric ? 20 : 45;
  const max = isMetric ? 300 : 660;
  const step = isMetric ? 2.5 : 5;

  const hasMovedFromPR =
    usingUserData &&
    prWeights &&
    STORY_LIFTS.some(
      ({ key }) =>
        prWeights[key] != null && liftWeights[key] !== prWeights[key],
    );

  const hasMovedFrom90d =
    usingUserData &&
    recent90d &&
    STORY_LIFTS.some(
      ({ key }) =>
        recent90d[key] != null && liftWeights[key] !== recent90d[key],
    );

  // The sliders become a typed-in preview, the same as lifts entered from
  // memory on a strength standards page: the page reads them as the athlete's
  // own data and offers one sign-in, with Drive, to keep them.
  const { loadImportedEntries, importedFormatId } = useUserLiftingData();
  const fromTypedLifts = importedFormatId === QUICK_ENTRY_FORMAT_ID;
  // The starting numbers are an example, not the athlete's, so there is
  // nothing of theirs to save until a lift has been set or a link named one.
  const hasSetALift =
    Object.keys(movedLifts).length > 0 || Boolean(hasArrivalLiftQuery);
  const handleSaveLifts = () => {
    const date = getLocalYmdDaysAgo(0);
    loadImportedEntries(
      STORY_LIFTS.map(({ key, label }) => ({
        date,
        liftType: label,
        reps: 1,
        weight: liftWeights[key],
        unitType: unit,
        notes: "Estimated max entered on How Strong Am I",
      })),
      {
        formatId: QUICK_ENTRY_FORMAT_ID,
        formatName: "Lifts entered from memory",
      },
    );
  };

  const total = liftWeights.squat + liftWeights.bench + liftWeights.deadlift;
  // Same number the rings show: mean of the three lifts, not the SBD-total
  // percentile, so this card cannot disagree with the centre label.
  const displayPercentile = chartPercentiles?.[activeUniverse];
  // 1000lb club is a pounds milestone even when the page is showing kg.
  const thousandClubLabel = getThousandClubLabel(
    Math.round(isMetric ? total * LB_PER_KG : total),
  );
  const showStoryHeader = hasMovedFromPR || hasMovedFrom90d || usingUserData;

  return (
    <div className="flex flex-col gap-4 sm:gap-7">
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          !showStoryHeader && "hidden sm:flex",
        )}
      >
        <h2 className="text-lg font-semibold">My strength story</h2>
        <div className="flex flex-wrap items-center gap-2">
          {hasMovedFromPR && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground h-7 gap-1 px-2 text-xs"
              onClick={onReset}
            >
              <RotateCcw className="h-3 w-3" />
              Reset to PRs
            </Button>
          )}
          {hasMovedFrom90d && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground h-7 gap-1 px-2 text-xs"
              onClick={onResetTo90d}
            >
              <RotateCcw className="h-3 w-3" />
              Reset to 90-day bests
            </Button>
          )}
          {usingUserData && !hasMovedFromPR && !hasMovedFrom90d && (
            <Badge variant="outline" className="gap-1 font-normal">
              <Sparkles className="h-3 w-3" />
              {fromTypedLifts ? "Your entered lifts" : "From your log"}
            </Badge>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-lg leading-snug sm:text-xl sm:leading-relaxed">
          I am a <StoryValue>{age}</StoryValue> year-old{" "}
          <StoryValue>{sex}</StoryValue> weighing{" "}
          <StoryValue className="whitespace-nowrap">
            {bodyWeight}
            {unit}
          </StoryValue>
          .
          {!bioOpen && (
            <>
              {" "}
              <button
                type="button"
                onClick={() => setBioOpenChoice(true)}
                className="text-primary align-baseline text-sm underline underline-offset-2"
              >
                Edit
              </button>
            </>
          )}
        </p>
        {bioOpen && (
          <CompactAthleteBio
            onUnitChange={onUnitChange}
            onDone={() => setBioOpenChoice(false)}
          />
        )}
      </div>

      <div className="divide-border divide-y">
        {STORY_LIFTS.map(({ key, label, linkText, href }, index) => {
          const prWeight = prWeights?.[key];
          const r90Weight = recent90d?.[key];
          const prPercent =
            prWeight != null ? ((prWeight - min) / (max - min)) * 100 : null;
          const r90Percent =
            r90Weight != null ? ((r90Weight - min) / (max - min)) * 100 : null;
          const showPrMarker =
            usingUserData &&
            prPercent != null &&
            prPercent >= 0 &&
            prPercent <= 100;
          const showR90Marker =
            usingUserData &&
            r90Percent != null &&
            r90Percent >= 0 &&
            r90Percent <= 100 &&
            r90Weight !== prWeight;

          const liftResult = results?.lifts?.[key];
          const showRating =
            usingUserData || movedLifts[key] || arrivalLifts[key];
          const rating =
            showRating && liftResult?.standard
              ? getStrengthRatingForE1RM(
                  toKg(liftWeights[key], unitTypeFor(isMetric)),
                  liftResult.standard,
                )
              : null;
          const strengthLevelsPath = getStrengthLevelsPath(label);

          const commitLift = (value) => {
            setMovedLifts((previous) =>
              previous[key] ? previous : { ...previous, [key]: true },
            );
            onLiftChange(key, normalizeLiftWeight(value, isMetric));
          };

          return (
            <motion.div
              key={key}
              className="group @container py-3 first:pt-0 last:pb-0"
              initial={
                prefersReducedMotion ? undefined : { opacity: 0, x: -16 }
              }
              animate={prefersReducedMotion ? undefined : { opacity: 1, x: 0 }}
              transition={{
                type: "spring",
                stiffness: 260,
                damping: 22,
                delay: 0.08 + index * 0.08,
              }}
            >
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 @min-[390px]:flex @min-[390px]:gap-2">
                <Link
                  prefetch={false}
                  href={href}
                  tabIndex={-1}
                  aria-hidden
                  className="row-span-2 flex min-w-0 shrink-0 justify-center @min-[390px]:w-20"
                >
                  <LiftArtwork
                    liftType={label}
                    size="md"
                    animate={false}
                    className="h-24! motion-safe:transition-transform motion-safe:group-hover:scale-105 @min-[390px]:h-12!"
                  />
                </Link>
                <div className="min-w-0 flex-1 text-center @min-[390px]:text-left">
                  <Link
                    prefetch={false}
                    href={href}
                    className={cn(
                      STORY_LINK_CLASSES,
                      "block capitalize sm:text-lg",
                    )}
                  >
                    {linkText}
                  </Link>
                  <div className="flex min-h-6 items-center justify-center @min-[390px]:justify-start">
                    {rating ? (
                      <RatingBadge
                        rating={rating}
                        href={strengthLevelsPath}
                        liftLabel={label}
                      />
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        One-rep max
                      </span>
                    )}
                  </div>
                </div>
                <div className="bg-muted/50 flex shrink-0 items-center rounded-full border p-0.5">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="rounded-full"
                    disabled={liftWeights[key] <= min}
                    aria-label={`Decrease ${linkText} by ${step} ${unit}`}
                    onClick={() => commitLift(liftWeights[key] - step)}
                  >
                    <Minus aria-hidden />
                  </Button>
                  <StoryValue
                    className={cn(
                      "w-20 text-center text-lg motion-safe:transition-transform",
                      draggingLift === key && "text-primary scale-110",
                    )}
                  >
                    {liftWeights[key]}
                    <span className="text-muted-foreground ml-1 text-sm font-normal">
                      {unit}
                    </span>
                  </StoryValue>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="rounded-full"
                    disabled={liftWeights[key] >= max}
                    aria-label={`Increase ${linkText} by ${step} ${unit}`}
                    onClick={() => commitLift(liftWeights[key] + step)}
                  >
                    <Plus aria-hidden />
                  </Button>
                </div>
              </div>
              <div
                className={cn(
                  "relative mt-1",
                  (showPrMarker || showR90Marker) && "pb-4",
                )}
                onPointerDown={() => setDraggingLift(key)}
                onPointerUp={() => setDraggingLift(null)}
                onPointerCancel={() => setDraggingLift(null)}
              >
                <Slider
                  onValueCommit={() => setDraggingLift(null)}
                  value={[liftWeights[key]]}
                  tooltip={`${liftWeights[key]} ${unit}`}
                  className={cn(
                    "h-9",
                    key === "bench" &&
                      hintBench &&
                      "slider-thumb-hint slider-thumb-hint-delay-2",
                  )}
                  onValueChange={([value]) => {
                    // Snap to a PR or 90-day marker when within one step
                    if (
                      prWeight != null &&
                      Math.abs(value - prWeight) <= step
                    ) {
                      commitLift(prWeight);
                    } else if (
                      r90Weight != null &&
                      Math.abs(value - r90Weight) <= step
                    ) {
                      commitLift(r90Weight);
                    } else {
                      commitLift(value);
                    }
                  }}
                  min={min}
                  max={max}
                  step={step}
                  aria-label={`${label} one rep max slider`}
                />
                {showPrMarker && (
                  <SliderMarker percent={prPercent} label="PR" />
                )}
                {showR90Marker && (
                  <SliderMarker percent={r90Percent} label="90d" tone="amber" />
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {results?.hasAllThree && results.total && (
        <>
          <div className="bg-primary/5 border-primary/20 rounded-xl border px-4 py-3">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-muted-foreground text-sm">
                  Squat + bench + deadlift
                </p>
                <p className="text-2xl font-bold tabular-nums">
                  {Math.round(total)}
                  <span className="text-muted-foreground ml-1 text-base font-normal">
                    {unit}
                  </span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-muted-foreground text-xs font-medium">
                  Stronger than
                </p>
                <p className="text-primary text-3xl leading-none font-extrabold tabular-nums">
                  {displayPercentile ?? "—"}
                  {displayPercentile != null && (
                    <span className="text-xl font-bold">%</span>
                  )}
                </p>
                <p className="text-muted-foreground mt-1 text-xs">
                  {getUniverseOfLabel(activeUniverse)}
                </p>
              </div>
            </div>
            {thousandClubLabel && (
              <p className="mt-2 text-sm">
                <Link
                  prefetch={false}
                  href={getThousandClubHref(liftWeights, isMetric)}
                  className={cn(STORY_LINK_CLASSES, "underline")}
                >
                  {thousandClubLabel}
                </Link>
              </p>
            )}
            {onCopyResult && (
              <Button
                variant="outline"
                size="sm"
                onClick={onCopyResult}
                className="mt-3 w-full gap-2 lg:hidden"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy result
              </Button>
            )}
          </div>

          <PercentileConclusion
            percentile={displayPercentile}
            universe={activeUniverse}
            allPercentiles={chartPercentiles}
            firstName={firstName}
          />
        </>
      )}

      {historySlot}

      {showImportTeaser && !historySlot && (
        <div className="rounded-xl border p-4">
          <p className="text-base font-semibold">Keep These Lifts</p>
          <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
            Save your squat, bench and deadlift to your own free training log, a
            Google Sheet you own, and watch your percentile move as you get
            stronger. Got a Hevy, Strong or spreadsheet export? Import it to
            fill in your real PRs.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            {hasSetALift ? (
              <Button
                size="sm"
                className="gap-2"
                data-journey="save"
                data-placement="how_strong"
                onClick={handleSaveLifts}
              >
                <GoogleLogo size={14} />
                Save these lifts
              </Button>
            ) : (
              <p className="text-muted-foreground text-sm">
                Set your lifts above to save them.
              </p>
            )}
            <Button asChild size="sm" variant="outline" className="gap-2">
              <Link href="/import" prefetch={false}>
                <Upload className="h-3.5 w-3.5" />
                Import a file
              </Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Strength level for one lift, linking to that lift's own standards page. */
function RatingBadge({ rating, href, liftLabel }) {
  const badge = (
    <Badge variant={getRatingBadgeVariant(rating)} className="text-xs">
      {STRENGTH_LEVEL_EMOJI[rating]} {rating}
    </Badge>
  );

  if (!href) return badge;

  return (
    <Link
      prefetch={false}
      href={href}
      title={`See all ${liftLabel} strength levels`}
      className="focus-visible:ring-ring rounded-full transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
    >
      {badge}
    </Link>
  );
}

/** A value inside the prose. Bold and nothing else — the control below it is the affordance. */
function StoryValue({ children, className }) {
  return (
    <strong className={cn("font-bold tabular-nums", className)}>
      {children}
    </strong>
  );
}

function SliderMarker({ percent, label, tone = "primary" }) {
  return (
    <div
      className="pointer-events-none absolute bottom-0 flex flex-col items-center"
      style={{ left: `${percent}%`, transform: "translateX(-50%)" }}
    >
      <div
        className={cn(
          "h-3 w-px",
          tone === "amber" ? "bg-amber-500/40" : "bg-primary/40",
        )}
      />
      <span
        className={cn(
          "text-[9px] leading-none font-medium",
          tone === "amber" ? "text-amber-600/60" : "text-primary/60",
        )}
      >
        {label}
      </span>
    </div>
  );
}

function PercentileConclusion({
  percentile,
  universe,
  allPercentiles,
  firstName,
}) {
  if (percentile == null) return null;

  const name = firstName || "You";
  const namePos = firstName ? `${firstName}'s` : "Your";
  const u = universe.toLowerCase();

  let headline;
  let detail;

  if (percentile >= 95) {
    headline = `Elite territory${firstName ? `, ${firstName}` : ""}.`;
    detail = `Stronger than ${percentile}% of ${u}. Very few people reach this level \u2014 years of serious, consistent training got ${name.toLowerCase() === "you" ? "you" : firstName} here.`;
  } else if (percentile >= 85) {
    headline = "Seriously strong.";
    const whoIs = firstName
      ? `${firstName}'${firstName.endsWith("s") ? "" : "s"}`
      : "You're";
    detail = `${whoIs} stronger than ${percentile}% of ${u}. Well past the point where people notice \u2014 this is dedicated-lifter strength.`;
  } else if (percentile >= 70) {
    headline = "Above average, clearly trained.";
    detail = `Stronger than ${percentile}% of ${u}. ${namePos} training is paying off \u2014 most people who lift don\u2019t reach this range.`;
  } else if (percentile >= 50) {
    headline = "Solid foundation.";
    detail = `Stronger than ${percentile}% of ${u}. Right in the middle of the pack, with real room to grow. Consistency will move this number.`;
  } else if (percentile >= 30) {
    headline = "Building momentum.";
    detail = `Stronger than ${percentile}% of ${u}. Everyone starts somewhere, and the biggest jumps happen in this range. Keep showing up.`;
  } else {
    headline = "Early days \u2014 big gains ahead.";
    detail = `Stronger than ${percentile}% of ${u}. The good news? Beginners progress faster than anyone. A few months of consistent work will change this dramatically.`;
  }

  const extras = [];
  if (allPercentiles) {
    if (
      universe !== "General Population" &&
      allPercentiles["General Population"] != null
    ) {
      extras.push(
        `${ordinal(allPercentiles["General Population"])} percentile in the general population`,
      );
    }
    if (
      universe !== "Barbell Lifters" &&
      allPercentiles["Barbell Lifters"] != null
    ) {
      extras.push(
        `${ordinal(allPercentiles["Barbell Lifters"])} among barbell lifters`,
      );
    }
  }

  return (
    <div className="bg-card rounded-xl border px-4 py-3 shadow-sm">
      <p className="text-base font-semibold">{headline}</p>
      <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
        {detail}
        {extras.length > 0 && ` ${extras.join(", ")}.`}
      </p>
    </div>
  );
}

function normalizeLiftWeight(weight, isMetric) {
  const min = isMetric ? 20 : 45;
  const max = isMetric ? 300 : 660;
  const step = isMetric ? 2.5 : 5;
  const rounded = Math.round(weight / step) * step;
  return Math.min(Math.max(rounded, min), max);
}

function getThousandClubLabel(totalLb) {
  if (totalLb >= 1000) return "In the 1000lb club";
  if (totalLb >= 900) return "You are approaching the 1000lb club!";
  return null;
}

// The club calculator is pound-native and auto-fills all-time PRs unless the
// URL already names the lifts. Always pass the current sliders so a 90-day
// total (or a mixed PR/90d set) survives the hop instead of snapping to PRs.
function getThousandClubHref(liftWeights, isMetric) {
  const keys = ["squat", "bench", "deadlift"];
  const exactLb = Object.fromEntries(
    keys.map((key) => [
      key,
      isMetric ? liftWeights[key] * LB_PER_KG : liftWeights[key],
    ]),
  );
  const clubLb = Object.fromEntries(
    keys.map((key) => [
      key,
      Math.min(700, Math.max(0, Math.round(exactLb[key] / 5) * 5)),
    ]),
  );

  // The calculator's sliders move in 5 lb steps, so rounding three lifts can
  // drift the total by up to 7.5 lb and land on the other side of 1000 from
  // the label that sent the lifter here. Nudge the lift that rounding moved
  // furthest until both pages agree about the club.
  const inClub =
    Math.round(keys.reduce((sum, key) => sum + exactLb[key], 0)) >= 1000;
  const clubTotal = () => keys.reduce((sum, key) => sum + clubLb[key], 0);
  const drift = (key) => clubLb[key] - exactLb[key];
  while (inClub ? clubTotal() < 1000 : clubTotal() >= 1000) {
    const step = inClub ? 5 : -5;
    const candidates = keys.filter((key) =>
      inClub ? clubLb[key] + step <= 700 : clubLb[key] + step >= 0,
    );
    if (candidates.length === 0) break;
    const key = candidates.reduce((best, candidate) =>
      inClub
        ? drift(candidate) < drift(best)
          ? candidate
          : best
        : drift(candidate) > drift(best)
          ? candidate
          : best,
    );
    clubLb[key] += step;
  }

  const params = new URLSearchParams(
    Object.fromEntries(keys.map((key) => [key, String(clubLb[key])])),
  );
  return `/1000lb-club-calculator?${params}`;
}
