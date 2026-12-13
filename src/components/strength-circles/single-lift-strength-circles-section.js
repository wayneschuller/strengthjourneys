/**
 * Lift-specific Strength Circles section for progress guide pages and calculators.
 * Can either use a provided live E1RM value or fall back to the user's best
 * logged E1RM for the target lift, which keeps the percentile UI reusable
 * across both the historical guide view and the live calculator flow.
 */

import { ChartShare, SharePreview } from "@/components/share-preview";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { differenceInCalendarYears } from "date-fns";
import { useReadLocalStorage } from "usehooks-ts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StrengthCirclesChart } from "@/components/strength-circles/strength-circles-chart";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { bodyweightAt } from "@/lib/bodyweight";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { findBestE1RMInWindow, sampleRollingBestE1RMs } from "@/lib/lift-bests";
import { convertWeight, toKg, unitTypeFor } from "@/lib/weight-units";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { cn } from "@/lib/utils";
import {
  UNIVERSES,
  getLiftPercentiles,
} from "@/lib/strength-circles/universe-percentiles";
import {
  LIFT_TYPE_TO_PERCENTILE_KEY,
  DEFAULT_E1RM_KG,
} from "@/lib/strength-circles/strength-score";

// Calculators only show the SVG rings. Load Recharts for a real history.
const SingleLiftPercentileTimelineChart = dynamic(
  () => import("./single-lift-percentile-timeline-chart"),
  {
    ssr: false,
    loading: () => <div aria-hidden className="h-[340px] sm:h-[380px]" />,
  },
);

// Rolling window each timeline point looks back over for a best e1RM.
const WINDOW_DAYS = 90;

export function SingleLiftStrengthCirclesSection({
  liftType,
  e1rmKgOverride = null,
  showTimeline = true,
  compact = false,
  compactClassName = "",
}) {
  const { age, sex, bodyWeight, isMetric } = useAthleteBio();
  const { parsedData, dataSource, bodyweightSeries } = useUserLiftingData();
  const hasWeighIns = bodyweightSeries?.length > 0;
  const e1rmFormula =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
      initializeWithValue: false,
    }) ?? "Brzycki";
  const [selectedUniverse, setSelectedUniverse] = useState("Gym-Goers");
  const [hoveredUniverse, setHoveredUniverse] = useState(null);

  const percentileKey = LIFT_TYPE_TO_PERCENTILE_KEY[liftType];
  const activeUniverse = hoveredUniverse ?? selectedUniverse;
  const showTimelinePanel = !compact && showTimeline && isOwnData(dataSource);

  // Progressive reveal: always show only the outer ring (General Population) until
  // thresholds are crossed (66th percentile). This creates better focus for all users.
  // Users can hover or click any group to see their result, even if locked.
  const revealProgressively = true;

  const bestE1rmKg = useMemo(() => {
    if (e1rmKgOverride > 0) return e1rmKgOverride;
    if (!isOwnData(dataSource) || !parsedData?.length || !liftType) {
      // Fall back to sensible defaults so anonymous/demo visitors see the circles
      return DEFAULT_E1RM_KG[liftType] ?? 0;
    }

    const best = findBestE1RMInWindow(parsedData, liftType, { e1rmFormula });
    return toKg(best.bestE1RMWeight, best.unitType);
  }, [e1rmFormula, e1rmKgOverride, dataSource, liftType, parsedData]);

  const currentPercentiles = useMemo(() => {
    if (!percentileKey || !bestE1rmKg || !age || !sex || bodyWeight == null) {
      return null;
    }

    const bodyWeightKg = toKg(bodyWeight, unitTypeFor(isMetric));
    return getLiftPercentiles(
      age,
      bodyWeightKg,
      sex === "female" ? "female" : "male",
      percentileKey,
      bestE1rmKg,
    );
  }, [age, bestE1rmKg, bodyWeight, isMetric, percentileKey, sex]);

  const percentileTimeline = useMemo(() => {
    if (
      !showTimelinePanel ||
      !parsedData?.length ||
      !liftType ||
      !percentileKey ||
      !age ||
      !sex ||
      bodyWeight == null
    ) {
      return null;
    }

    const bodyWeightKg = toKg(bodyWeight, unitTypeFor(isMetric));
    const gender = sex === "female" ? "female" : "male";
    const today = new Date();

    const samples = sampleRollingBestE1RMs(parsedData, [liftType], {
      windowDays: WINDOW_DAYS,
      e1rmFormula,
    });
    if (samples.length < 2) return null;

    const points = [];
    for (const { date, bests } of samples) {
      const best = bests[liftType];
      if (!best) continue;
      const bestSampleE1rmKg = toKg(best.bestE1RMWeight, best.unitType);
      const sampleDate = new Date(date);

      // Score each point against the athlete they were then, not the athlete
      // they are now — the strength standards are age-adjusted, so using
      // today's age quietly flatters (or punishes) the early years.
      const ageAtSample = Math.max(
        0,
        age - differenceInCalendarYears(today, sampleDate),
      );

      // Likewise the bodyweight: with weigh-ins in the sheet, each point uses
      // what they weighed that day (interpolated between weigh-ins), the same
      // rule as every other past rating. Without, today's bodyweight stands.
      const bodyWeightKgAtSample = hasWeighIns
        ? bodyweightAt(bodyweightSeries, String(date).slice(0, 10), "kg")
        : bodyWeightKg;

      const pointPercentiles = getLiftPercentiles(
        ageAtSample,
        bodyWeightKgAtSample,
        gender,
        percentileKey,
        bestSampleE1rmKg,
      );

      if (!pointPercentiles?.["General Population"]) continue;

      points.push({
        date,
        e1rmKg: bestSampleE1rmKg,
        bodyWeightKg: hasWeighIns ? bodyWeightKgAtSample : null,
        ...pointPercentiles,
      });
    }

    return points.length >= 2 ? points : null;
  }, [
    age,
    bodyWeight,
    bodyweightSeries,
    e1rmFormula,
    hasWeighIns,
    showTimelinePanel,
    isMetric,
    liftType,
    parsedData,
    percentileKey,
    sex,
  ]);

  // First / latest / peak for the universe currently highlighted, so the panel
  // can lead with the journey rather than restating the number in the rings.
  const timelineStory = useMemo(() => {
    if (!percentileTimeline) return null;

    const first = percentileTimeline[0];
    const latest = percentileTimeline[percentileTimeline.length - 1];
    let peak = first;
    for (const point of percentileTimeline) {
      if ((point[activeUniverse] ?? 0) > (peak[activeUniverse] ?? 0)) {
        peak = point;
      }
    }

    return {
      firstPercentile: first[activeUniverse],
      firstDate: first.date,
      latestPercentile: latest[activeUniverse],
      peakPercentile: peak[activeUniverse],
      peakDate: peak.date,
    };
  }, [activeUniverse, percentileTimeline]);

  if (!currentPercentiles) return null;

  if (compact) {
    return (
      <div
        className={cn(
          "w-full max-w-[360px] xl:max-w-[420px] 2xl:max-w-[500px]",
          compactClassName,
        )}
      >
        <StrengthCirclesChart
          percentiles={currentPercentiles}
          activeUniverse={activeUniverse}
          onUniverseChange={setSelectedUniverse}
          onUniverseHoverChange={setHoveredUniverse}
          showLegend={false}
          showTrustLine={false}
          revealProgressively={revealProgressively}
        />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{liftType} Strength Circles</CardTitle>
        <p className="text-muted-foreground text-sm">
          {e1rmKgOverride > 0
            ? "Your selected estimate"
            : isOwnData(dataSource) && parsedData?.length
              ? "Your lifetime best estimated 1RM"
              : "An example estimated 1RM"}{" "}
          for {liftType.toLowerCase()}, compared across four groups.
        </p>
      </CardHeader>
      <CardContent
        className={cn(
          "grid grid-cols-1 gap-6",
          showTimelinePanel
            ? "lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]"
            : "",
        )}
      >
        <div className="mx-auto w-full max-w-md">
          <StrengthCirclesChart
            percentiles={currentPercentiles}
            activeUniverse={activeUniverse}
            onUniverseChange={setSelectedUniverse}
            onUniverseHoverChange={setHoveredUniverse}
            showLegend={true}
            showTrustLine={true}
            revealProgressively={revealProgressively}
          />
          {showTimelinePanel && (
            <div className="mt-3 flex justify-end">
              <SharePreview
                label="Share circles"
                variant="ghost"
                getCard={() => ({
                  title: liftType,
                  group: selectedUniverse,
                  percentiles: currentPercentiles,
                  subtitle:
                    "Estimated 1RM · " +
                    Math.round(
                      convertWeight(bestE1rmKg, "kg", unitTypeFor(isMetric)),
                    ) +
                    unitTypeFor(isMetric),
                })}
              />
            </div>
          )}
        </div>
        {showTimelinePanel && (
          <div className="flex flex-col justify-start gap-4">
            {percentileTimeline ? (
              <>
                <SingleLiftPercentileTimelineChart
                  data={percentileTimeline}
                  story={timelineStory}
                  activeUniverse={activeUniverse}
                  liftLabel={liftType}
                  isMetric={isMetric}
                  usesWeighIns={hasWeighIns}
                  windowDays={WINDOW_DAYS}
                />
                <ChartShare
                  rows={percentileTimeline}
                  title={liftType}
                  subtitle="Strength percentiles over time"
                  unit="%"
                  series={UNIVERSES.map((key) => ({ key, label: key }))}
                  highlight={timelineStory.latestPercentile + "%"}
                  footer={activeUniverse}
                />
              </>
            ) : (
              <div className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
                Log more {liftType.toLowerCase()} sessions to unlock the
                long-term percentile chart.
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
