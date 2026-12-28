/**
 * Warm-up sets calculator page. A static Pages Router page that keeps the
 * calculator state shareable while preserving explicit local bar preferences.
 */

import { useMemo } from "react";
import { useRouter } from "next/router";
import { NextSeo } from "next-seo";
import { Flame, Minus, Plus } from "lucide-react";

import { RelatedArticles } from "@/components/articles/article-cards";
import { UnitChooser } from "@/components/unit-type-chooser";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MiniFeedbackWidget } from "@/components/feedback";
import {
  PageContainer,
  PageHeader,
  PageHeaderHeading,
  PageHeaderDescription,
} from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { LB_PER_KG } from "@/lib/weight-units";
import { useStateFromQueryOrLocalStorage } from "@/hooks/use-state-from-query-or-localStorage";
import { useCalculatorQuerySync } from "@/hooks/use-calculator-query-sync";
import { useTransientSuccess } from "@/hooks/use-transient-success";
import { ShareCopyButton } from "@/components/share-copy-button";
import {
  getDefaultBarbellWeight,
  getDefaultBarType,
} from "@/lib/barbell-defaults";
import {
  generateSessionSets,
  getDefaultPlatePreference,
  getPlateChange,
  getPlateDimensions,
  FULL_PLATE_DIAMETER,
  PLATE_SETS,
} from "@/lib/warmups";
import { displayColor, PlateDiagram } from "@/components/plate-diagram";
import { cn } from "@/lib/utils";
import { buildShareUrl } from "@/lib/share-url";

import { getRelatedArticles } from "@/lib/articles";

// The set count that leaves the choice to the calculator.
const AUTO_SET_COUNT = 0;

export async function getStaticProps() {
  const RELATED_ARTICLES_CATEGORY = "Warm Ups";
  const relatedArticles = getRelatedArticles(RELATED_ARTICLES_CATEGORY);

  return {
    props: {
      relatedArticles: relatedArticles || [],
    },
  };
}

/**
 * Barbell Warm Up Sets Calculator page. Renders SEO metadata and delegates rendering to WarmUpSetsCalculatorMain.
 * @param {Object} props
 * @param {Array} props.relatedArticles - Articles related to the Warm Ups topic.
 */
export default function WarmUpSetsCalculator({ relatedArticles }) {
  const title =
    "Barbell Warm Up Sets Calculator | Free tool, no login required";
  const description =
    "Generate warmup sets for your barbell workouts using progressive warmup methodology. Calculate warmup weights, reps, and see plate breakdowns with visual diagrams.";
  const keywords =
    "warmup sets calculator, barbell warmup calculator, progressive warmup, warmup sets generator, barbell warmup sets, strength training warmup, powerlifting warmup calculator, workout warmup calculator, warmup reps calculator";
  const canonicalURL =
    "https://www.strengthjourneys.xyz/warm-up-sets-calculator";
  const ogImageURL = "https://www.strengthjourneys.xyz/og/warm-up-sets.png";

  return (
    <>
      <NextSeo
        title={title}
        description={description}
        canonical={canonicalURL}
        openGraph={{
          url: canonicalURL,
          title: "Barbell Warm Up Calculator",
          description:
            "Enter your top set and get warm up sets with the plates to load for each one. Free, no sign-in.",
          type: "website",
          images: [
            {
              url: ogImageURL,
              alt: "Warm up sets climbing from the empty bar to a top set of 5@225lb, with the plates to load for each",
            },
          ],
          site_name: "Strength Journeys",
        }}
        twitter={{
          handle: "@wayneschuller",
          site: "@wayneschuller",
          cardType: "summary_large_image",
        }}
        additionalMetaTags={[
          {
            name: "keywords",
            content: keywords,
          },
        ]}
      />
      <WarmUpSetsCalculatorMain relatedArticles={relatedArticles} />
    </>
  );
}

/**
 * Inner client component for the Warm Up Sets Calculator page. Provides target weight/reps sliders,
 * bar type and plate preference options, and renders progressive warmup sets with plate diagrams.
 * @param {Object} props
 * @param {Array} props.relatedArticles - Articles to display in the related articles section.
 */
function WarmUpSetsCalculatorMain({ relatedArticles }) {
  const router = useRouter();
  const { isSuccess: isCopied, triggerSuccess: triggerCopied } =
    useTransientSuccess();
  const { sex, bioDataIsInitialized } = useAthleteBio();
  const [isMetric, setIsMetric, , , isMetricIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.CALC_IS_METRIC,
      false,
      false,
    );
  const [barType, setBarType, barTypeIsDefault, , barTypeIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.WARMUPS_BAR_TYPE,
      "standard",
      false,
      null,
      (value) => value === "standard" || value === "womens",
    );
  const explicitBarType = barTypeIsDefault ? null : barType;
  const effectiveBarType = getDefaultBarType({
    sex,
    storedBarType: explicitBarType,
  });
  const [
    storedPlatePreference,
    setPlatePreference,
    ,
    ,
    platePreferenceIsInitialized,
  ] = useStateFromQueryOrLocalStorage(
    LOCAL_STORAGE_KEYS.WARMUPS_PLATE_PREFERENCE,
    "",
    false,
    null,
    (value) => value === "red" || value === "blue",
  );
  const platePreference =
    storedPlatePreference || getDefaultPlatePreference(isMetric);
  const [warmupSetCount, setWarmupSetCount, , , warmupSetCountIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.WARMUPS_SET_COUNT,
      AUTO_SET_COUNT,
      false,
      null,
      (value) =>
        value === AUTO_SET_COUNT ||
        (Number.isInteger(value) && value >= 2 && value <= 6),
    );
  const [reps, setReps, , , repsIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.WARMUP_REPS,
      5,
      false,
      null,
      (value) => Number.isInteger(value) && value >= 1 && value <= 12,
    );
  const [storedWeight, setWeight, weightIsDefault, , weightIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.WARMUP_WEIGHT,
      100,
      false,
      null,
      (value) => Number.isFinite(value) && value > 0,
    );
  // Open on a bar most lifters know: two plates, or a round hundred.
  const weight = weightIsDefault ? (isMetric ? 100 : 225) : storedWeight;
  const warmupQuery = useMemo(
    () => ({
      [LOCAL_STORAGE_KEYS.CALC_IS_METRIC]: String(isMetric),
      [LOCAL_STORAGE_KEYS.WARMUPS_BAR_TYPE]: effectiveBarType,
      // Left out until chosen, so the default can still follow the unit.
      ...(storedPlatePreference && {
        [LOCAL_STORAGE_KEYS.WARMUPS_PLATE_PREFERENCE]: storedPlatePreference,
      }),
      [LOCAL_STORAGE_KEYS.WARMUPS_SET_COUNT]: String(warmupSetCount),
      [LOCAL_STORAGE_KEYS.WARMUP_REPS]: String(reps),
      [LOCAL_STORAGE_KEYS.WARMUP_WEIGHT]: String(weight),
    }),
    [
      effectiveBarType,
      isMetric,
      storedPlatePreference,
      reps,
      warmupSetCount,
      weight,
    ],
  );
  useCalculatorQuerySync({
    router,
    query: warmupQuery,
    isInitialized:
      isMetricIsInitialized &&
      barTypeIsInitialized &&
      platePreferenceIsInitialized &&
      warmupSetCountIsInitialized &&
      repsIsInitialized &&
      weightIsInitialized &&
      bioDataIsInitialized,
  });

  const barWeight = getDefaultBarbellWeight({
    isMetric,
    sex,
    storedBarType: explicitBarType,
  });

  /**
   * Generate all sets (warmups + top set) with plate breakdowns
   * @type {Array<{weight: number, reps: number, percentage: number, plateBreakdown: {platesPerSide: Array, remainder: number, closestWeight: number}, isBarOnly?: boolean, isTopSet?: boolean}>}
   * sessionSets - Array of all set objects (warmups and top set):
   *   - weight: Weight for this set (number)
   *   - reps: Number of reps for this set (number)
   *   - percentage: Percentage of top set weight (number, 0 for bar-only sets, 100 for top set)
   *   - plateBreakdown: Plate breakdown calculated during generation (includes platesPerSide, remainder, closestWeight)
   *   - isBarOnly: Optional flag indicating this is just the empty bar (boolean)
   *   - isTopSet: Optional flag indicating this is the top set (boolean, true for last set)
   */
  const sessionSets = useMemo(
    () =>
      generateSessionSets(
        // Half-typed weights fall back to the bar rather than emptying the page.
        Math.max(barWeight, Number(weight) || 0),
        Number(reps),
        barWeight,
        isMetric,
        platePreference,
        warmupSetCount || null,
      ),
    [barWeight, isMetric, platePreference, reps, warmupSetCount, weight],
  );
  const shownSetCount = sessionSets.length - 1;
  // A light top set has no room for more, however many were asked for.
  const isFull = shownSetCount >= 6 || warmupSetCount > shownSetCount;

  const handleWeightSliderChange = (value) => {
    let newWeight = value[0];
    const minIncrement = isMetric ? 2.5 : 5;
    newWeight = minIncrement * Math.ceil(newWeight / minIncrement);
    setWeight(newWeight);
  };

  const maxWeight = isMetric ? 300 : 700;
  const normalizeWeight = (
    value,
    metric = isMetric,
    minimum = barWeight,
    maximum = maxWeight,
  ) => {
    const numericWeight = Number(value);
    if (!Number.isFinite(numericWeight) || numericWeight <= 0) {
      return minimum;
    }

    const minIncrement = metric ? 2.5 : 5;
    const roundedWeight =
      minIncrement * Math.ceil(numericWeight / minIncrement);
    return Math.min(maximum, Math.max(minimum, roundedWeight));
  };

  const handleWeightBlur = () => {
    setWeight(normalizeWeight(weight));
  };

  const handleKeyPress = (event) => {
    if (event.key === "Enter") {
      event.target.blur();
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.target.blur();
    }
  };

  const toggleIsMetric = (newIsMetric) => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.UNIT_PREFERENCE_SET, "1");
    if (weightIsDefault) {
      setIsMetric(newIsMetric);
      return;
    }
    let newWeight;
    if (!newIsMetric) {
      // Going from kg to lb
      newWeight = Math.round(Number(weight) * LB_PER_KG);
      setIsMetric(false);
    } else {
      // Going from lb to kg
      newWeight = Math.round(Number(weight) / LB_PER_KG);
      setIsMetric(true);
    }
    const newBarWeight = getDefaultBarbellWeight({
      isMetric: newIsMetric,
      sex,
      storedBarType: explicitBarType,
    });
    setWeight(
      normalizeWeight(
        newWeight,
        newIsMetric,
        newBarWeight,
        newIsMetric ? 300 : 700,
      ),
    );
  };

  const unit = isMetric ? "kg" : "lb";

  // Changes whenever the loading changes; the diagram debounces it and then
  // replays the whole bar, so watching the plates go back on is the reward
  // for moving a slider.
  const animationKey = useMemo(
    () =>
      `${weight}-${reps}-${warmupSetCount}-${effectiveBarType}-${platePreference}-${isMetric}`,
    [weight, reps, warmupSetCount, effectiveBarType, platePreference, isMetric],
  );

  const handleCopyResult = async () => {
    try {
      await navigator.clipboard.writeText(
        `Warm-up for ${reps}@${weight}${unit}: ${sessionSets
          .slice(0, -1)
          .map((set) => `${set.reps}@${set.weight}`)
          .join(", ")}\n${buildShareUrl(
          "/warm-up-sets-calculator",
          warmupQuery,
        )}`,
      );
      triggerCopied();
    } catch {
      // The share button remains non-blocking when clipboard permissions fail.
    }
  };

  return (
    <PageContainer>
      <PageHeader className="xl:pb-6">
        <PageHeaderHeading icon={Flame}>
          Barbell Warm Ups Calculator
        </PageHeaderHeading>
        <PageHeaderDescription>
          Enter your top set and get the warm up sets to reach it, with the
          plates to load for each one. Big jumps while the bar is light, fewer
          reps as it gets heavy, so you arrive fresh.
        </PageHeaderDescription>
      </PageHeader>

      {/* On desktop the controls sit beside the ladder, so the sets stay in view
          while they are being changed. */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <Card className="xl:sticky xl:top-4">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle>Target Top Set</CardTitle>
              <CardDescription>
                Enter the weight and reps for your working set/s
              </CardDescription>
            </div>
            <ShareCopyButton
              label="Share"
              successLabel="Copied"
              isSuccess={isCopied}
              onClick={handleCopyResult}
            />
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-12 xl:grid-cols-1 xl:gap-6">
              <div className="space-y-4">
                <div className="flex h-12 items-center justify-between gap-4">
                  <Label htmlFor="weightInput" className="text-base">
                    Weight
                  </Label>
                  <div className="flex items-center gap-1">
                    <Input
                      className="h-12 w-28 text-right text-2xl font-semibold tabular-nums md:text-2xl"
                      type="number"
                      min={barWeight}
                      step={isMetric ? "2.5" : "5"}
                      id="weightInput"
                      value={weight}
                      onChange={(event) => setWeight(event.target.value)}
                      onBlur={handleWeightBlur}
                      onKeyPress={handleKeyPress}
                      onKeyDown={handleKeyDown}
                    />
                    <UnitChooser
                      isMetric={isMetric}
                      onSwitchChange={toggleIsMetric}
                    />
                  </div>
                </div>
                <Slider
                  value={[Number(weight)]}
                  min={barWeight}
                  max={maxWeight}
                  step={isMetric ? 2.5 : 5}
                  onValueChange={handleWeightSliderChange}
                  aria-label="Weight"
                />
              </div>
              <div className="space-y-4">
                <div className="flex h-12 items-center justify-between gap-4">
                  <span className="text-base font-medium">Reps</span>
                  <span className="text-2xl font-semibold tabular-nums">
                    {reps}
                  </span>
                </div>
                <Slider
                  value={[Number(reps)]}
                  min={1}
                  max={12}
                  step={1}
                  onValueChange={(values) => setReps(values[0])}
                  aria-label="Reps"
                />
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 border-t pt-6 md:grid-cols-2 lg:grid-cols-3 xl:mt-6 xl:grid-cols-1 xl:gap-5">
              <OptionGroup
                label="Barbell"
                value={effectiveBarType}
                onValueChange={setBarType}
                options={[
                  {
                    value: "standard",
                    name: "Standard",
                    detail: isMetric ? "20kg" : "45lb",
                  },
                  {
                    value: "womens",
                    name: "Women\u2019s",
                    detail: isMetric ? "15kg" : "35lb",
                  },
                ]}
              />
              <OptionGroup
                label="Heaviest Plate"
                value={platePreference}
                onValueChange={setPlatePreference}
                options={["blue", "red"].map((value) => {
                  const plate = (isMetric ? PLATE_SETS.kg : PLATE_SETS.lb)[
                    value === "red" ? 0 : 1
                  ];
                  return {
                    value,
                    name: value === "red" ? "Red" : "Blue",
                    detail: plate.name,
                    color: plate.color,
                  };
                })}
              />
              <div className="flex items-end justify-between gap-4 xl:items-center">
                <div className="flex h-11 flex-col items-start justify-center gap-0.5">
                  <span className="text-sm font-medium">Warm-Up Sets</span>
                  {warmupSetCount === AUTO_SET_COUNT ? (
                    <span className="text-muted-foreground text-xs">
                      Picked for you
                    </span>
                  ) : (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-5 p-0 text-xs"
                      onClick={() => setWarmupSetCount(AUTO_SET_COUNT)}
                    >
                      Pick for me
                    </Button>
                  )}
                </div>
                <div className="flex h-11 w-32 shrink-0 items-center justify-between rounded-md border px-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={shownSetCount <= 2}
                    onClick={() => setWarmupSetCount(shownSetCount - 1)}
                    aria-label="Fewer warm-up sets"
                  >
                    <Minus />
                  </Button>
                  <span className="text-lg font-semibold tabular-nums">
                    {shownSetCount}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={isFull}
                    onClick={() =>
                      setWarmupSetCount(Math.max(2, shownSetCount + 1))
                    }
                    aria-label="More warm-up sets"
                  >
                    <Plus />
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Session Sets Output */}
        <WarmupSetsDisplayCard
          sessionSets={sessionSets}
          unit={unit}
          barWeight={barWeight}
          isMetric={isMetric}
          animationKey={animationKey}
        />
      </div>

      {relatedArticles && relatedArticles.length > 0 && (
        <RelatedArticles articles={relatedArticles} />
      )}
    </PageContainer>
  );
}

/**
 * A labelled pair of choices shown side by side.
 */
function OptionGroup({ label, value, onValueChange, options }) {
  return (
    <div>
      <div className="mb-2 h-5 text-sm font-medium">{label}</div>
      <RadioGroup
        value={value}
        onValueChange={onValueChange}
        aria-label={label}
        className="grid grid-cols-2 gap-2"
      >
        {options.map((option) => (
          <Label
            key={option.value}
            className={cn(
              "flex h-11 cursor-pointer items-center gap-2 rounded-md border px-3 transition-colors",
              option.value === value
                ? "border-primary bg-primary/5"
                : "hover:bg-muted/50",
            )}
          >
            <RadioGroupItem value={option.value} className="sr-only" />
            {option.color && (
              <span
                aria-hidden="true"
                className="size-3.5 shrink-0 rounded-full"
                style={{ backgroundColor: option.color }}
              />
            )}
            {option.name}
            <span className="text-muted-foreground ml-auto text-xs font-normal">
              {option.detail}
            </span>
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}

/**
 * The whole session as a ladder: one row per set, each filled to its share of
 * the top set, so the climb reads at a glance.
 * @param {Object} props
 * @param {Array} props.sessionSets - Sets from generateSessionSets, top set last
 * @param {string} props.unit - Unit string ("kg" or "lb")
 * @param {number} props.barWeight - Weight of the barbell
 * @param {boolean} props.isMetric - Whether using metric (kg) or imperial (lb)
 * @param {string} props.animationKey - Changes when the loading changes
 */
function WarmupSetsDisplayCard({
  sessionSets,
  unit,
  barWeight,
  isMetric,
  animationKey,
}) {
  const topSet = sessionSets.at(-1);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          Your Warm-Up to {topSet.reps}@{topSet.weight}
          {unit}
        </CardTitle>
        <CardDescription>
          Plates are listed for one side of the bar, biggest first.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-3 sm:px-6">
        <ol className="space-y-2">
          {sessionSets.map((set, idx) => (
            <WarmupSetRow
              key={idx}
              set={set}
              previousPlates={
                sessionSets[idx - 1]?.plateBreakdown.platesPerSide
              }
              topWeight={topSet.weight}
              unit={unit}
              barWeight={barWeight}
              isMetric={isMetric}
              animationDelay={idx * 0.12}
              animationKey={animationKey}
            />
          ))}
        </ol>
      </CardContent>
      <CardFooter className="pt-0">
        <MiniFeedbackWidget
          prompt="Useful calculator?"
          contextId="warmup_sets_calculator"
          page="/warm-up-sets-calculator"
          analyticsExtra={{ context: "warmup_sets_display_card" }}
        />
      </CardFooter>
    </Card>
  );
}

function WarmupSetRow({
  set,
  previousPlates,
  topWeight,
  unit,
  barWeight,
  isMetric,
  animationDelay,
  animationKey,
}) {
  const { platesPerSide, remainder, closestWeight } = set.plateBreakdown;
  const { isTopSet } = set;

  return (
    <li
      className={cn(
        "relative overflow-hidden rounded-lg border",
        isTopSet && "border-primary border-2",
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-y-0 left-0 bg-linear-to-r transition-[width] duration-500 ease-out motion-reduce:transition-none",
          isTopSet
            ? "from-primary/5 to-primary/20"
            : "border-primary/25 from-primary/0 to-primary/10 border-r",
        )}
        style={{ width: `${Math.min(100, (set.weight / topWeight) * 100)}%` }}
      />
      <div className="relative grid grid-cols-[minmax(0,1fr)_8.5rem] items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:grid-cols-[13rem_minmax(0,1fr)_14rem] sm:px-5 xl:py-1">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span
              className={cn(
                "font-semibold tracking-tight tabular-nums",
                isTopSet ? "text-3xl" : "text-2xl",
              )}
            >
              {set.reps}@{set.weight}
              <span className="text-muted-foreground text-base font-normal">
                {unit}
              </span>
            </span>
            <span className="text-muted-foreground text-sm whitespace-nowrap tabular-nums">
              {isTopSet
                ? "Top set"
                : `${Math.round((set.weight / topWeight) * 100)}%`}
            </span>
          </div>
          <div className="text-muted-foreground text-sm">
            {describePlateChange(previousPlates, platesPerSide)}
          </div>
          {remainder !== 0 && (
            <div className="text-muted-foreground text-xs">
              Closest load: {closestWeight}
              {unit}
            </div>
          )}
        </div>
        <PlateDiscs
          platesPerSide={platesPerSide}
          isMetric={isMetric}
          unit={unit}
        />
        {/* On a phone the unloaded end of the bar is cropped, never the plates. */}
        <div className="col-start-2 row-span-2 row-start-1 flex justify-end overflow-hidden py-1 sm:col-start-3 sm:row-span-1">
          <div className="shrink-0">
            <PlateDiagram
              platesPerSide={platesPerSide}
              previousPlatesPerSide={previousPlates}
              barWeight={barWeight}
              isMetric={isMetric}
              className="mt-0"
              hideLabels
              animationDelay={animationDelay}
              animationKey={animationKey}
            />
          </div>
        </div>
      </div>
    </li>
  );
}

/** The plates on one side, face on, with their weights on them. */
function PlateDiscs({ platesPerSide, isMetric, unit }) {
  if (platesPerSide.length === 0) return <div className="hidden sm:block" />;

  return (
    <ul
      className="flex flex-wrap items-center gap-1"
      aria-label="Plates per side"
    >
      {platesPerSide.flatMap((plate) =>
        Array.from({ length: plate.count }, (_, idx) => {
          const { diameter } = getPlateDimensions(plate.weight, isMetric);
          const size = Math.round(16 + 20 * (diameter / FULL_PLATE_DIAMETER));
          const color = displayColor(plate.color);
          const isPale = ["#FFFFFF", "#FFD100", "#B6B8BA"].includes(
            plate.color,
          );
          return (
            <li
              key={`${plate.weight}-${idx}`}
              className={cn(
                "flex shrink-0 items-center justify-center rounded-full border border-black/20 font-bold tabular-nums shadow-sm dark:border-white/25",
                isPale ? "text-slate-900" : "text-white",
                size > 30 ? "text-xs" : "text-[9px]",
              )}
              style={{
                width: size,
                height: size,
                // A raised rim around a flat face, like the real thing.
                background: `radial-gradient(circle, ${color} 0 56%, rgb(0 0 0 / 0.18) 57% 61%, transparent 62%), ${color}`,
              }}
            >
              {plate.weight}
              <span className="sr-only">{unit}</span>
            </li>
          );
        }),
      )}
    </ul>
  );
}

function describePlateChange(previousPlates, platesPerSide) {
  if (platesPerSide.length === 0) return "Empty bar";
  const { remove, add } = getPlateChange(previousPlates, platesPerSide);
  const list = (plates) =>
    plates
      .map(({ weight, count }) => (count > 1 ? `${count}×${weight}` : weight))
      .join(" + ");
  if (remove.length === 0) return `Add ${list(add)} a side`;
  if (add.length === 0) return `Take off ${list(remove)} a side`;
  return `Swap ${list(remove)} for ${list(add)} a side`;
}
