/**
 * Strength percentile calculator page.
 * Keeps the interactive comparison client-side while exposing stable SEO metadata
 * and crawlable FAQ answers. The right column is a first-person story the visitor
 * customizes (bio, then bench/squat/deadlift); the rings react live.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { useReadLocalStorage } from "usehooks-ts";
import { NextSeo } from "next-seo";
import dynamic from "next/dynamic";
import {
  Copy,
  CircleDashed,
  Calculator,
  BicepsFlexed,
  Trophy,
  LineChart as LineChartIcon,
  Anvil,
} from "lucide-react";

import { RelatedArticles } from "@/components/articles/article-cards";
import { ImportDataOwnershipPromo } from "@/components/import-data-ownership-promo";
import {
  PageContainer,
  PageHeader,
  PageHeaderDescription,
  PageHeaderHeading,
  PageHeaderRight,
} from "@/components/page-header";
import { HowStrongStoryPanel } from "@/components/strength-circles/how-strong-story-panel";
import {
  StrengthCirclesChart,
  getUniverseOfLabel,
} from "@/components/strength-circles/strength-circles-chart";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import {
  QUICK_ENTRY_FORMAT_ID,
  QuickLiftsSavePrompt,
} from "@/components/onboarding/quick-lifts-entry";
import { useToast } from "@/hooks/use-toast";
import { getRelatedArticles } from "@/lib/articles";
import { findBestE1RM } from "@/lib/processing-utils";
import { getLocalYmdDaysAgo } from "@/lib/date-utils";
import { findBestE1RMInWindow, sampleRollingBestE1RMs } from "@/lib/lift-bests";
import { convertWeight, toKg, unitTypeFor } from "@/lib/weight-units";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { useCalculatorQuerySync } from "@/hooks/use-calculator-query-sync";
import {
  buildShareUrl,
  getFirstQueryValue,
  parseQueryNumber,
} from "@/lib/share-url";
import { cn } from "@/lib/utils";
import {
  computeStrengthResults,
  UNIVERSES,
} from "@/lib/strength-circles/universe-percentiles";
import { clamp } from "@/lib/format-utils";

export async function getStaticProps() {
  const relatedArticles = getRelatedArticles("How Strong Am I?");
  return { props: { relatedArticles } };
}

const LIFTS = [
  {
    key: "squat",
    label: "Back Squat",
    standardKey: "Back Squat",
  },
  {
    key: "bench",
    label: "Bench Press",
    standardKey: "Bench Press",
  },
  {
    key: "deadlift",
    label: "Deadlift",
    standardKey: "Deadlift",
  },
];

const NEXT_TOOL_LINKS = [
  {
    href: "/strength-levels",
    title: "Strength Levels",
    description: "Check beginner-to-elite benchmarks for each lift.",
    IconComponent: BicepsFlexed,
  },
  {
    href: "/calculator",
    title: "E1RM Calculator",
    description: "Estimate your one-rep max from a recent work set.",
    IconComponent: Calculator,
  },
  {
    href: "/1000lb-club-calculator",
    title: "1000lb Club Calculator",
    description: "See how your squat, bench, and deadlift total stacks up.",
    IconComponent: Anvil,
  },
  {
    href: "/lift-explorer",
    title: "Lift Explorer",
    description:
      "Review PRs, consistency, and milestones across your training.",
    IconComponent: Trophy,
  },
  {
    href: "/visualizer",
    title: "Strength Visualizer",
    description: "Chart each lift over time and spot long-term trends.",
    IconComponent: LineChartIcon,
  },
];

// Recharts is the heaviest dependency this page can reach, and the timeline only
// appears for signed-in lifters with enough history to plot. Loading it on demand
// keeps it out of the bundle for everyone arriving from search.
const PercentileTimelineChart = dynamic(
  () => import("@/components/strength-circles/percentile-timeline-chart"),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground text-xs">&nbsp;</p>
        <div className="h-28 w-full" />
      </div>
    ),
  },
);

const CANONICAL = "https://www.strengthjourneys.xyz/how-strong-am-i";
// SEO change, 2026-11-01: lead with "strength calculator", the phrase searchers
// use (~85x the impressions of "strength percentile calculator").
// Baseline, Oct 1-29 2026 (clicks / imp / CTR / pos):
//   page                 722 / 37,730 / 1.9% / 5.8
//   strength calculator   98 /  7,824 / 1.3% / 5.0
//   percentile calculator 18 /     94 / 19.1% / 4.2
// The page was already sliding in rank, so judge CTR at similar positions, not
// raw clicks. Review about four weeks after this reaches production.
const TITLE = "How Strong Am I? Free Strength Calculator";
const DESCRIPTION =
  "Enter your squat, bench press, and deadlift to see how you stack up against gym-goers, barbell lifters, and powerlifters. Free, with no login required.";

export default function HowStrongAmIPage({ relatedArticles }) {
  // GSC review 2026-05-24: this top-click page already has visible FAQ content;
  // keep JSON-LD generated from the same source so schema stays aligned.
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: TITLE,
        applicationCategory: "HealthApplication",
        operatingSystem: "Any",
        description: DESCRIPTION,
        url: CANONICAL,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: "https://www.strengthjourneys.xyz",
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "How Strong Am I?",
            item: CANONICAL,
          },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ_ITEMS.map(({ q, a }) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: {
            "@type": "Answer",
            text: a,
          },
        })),
      },
    ],
  };

  return (
    <>
      <Head>
        <script type="application/ld+json">
          {JSON.stringify(structuredData)}
        </script>
      </Head>
      <NextSeo
        title={TITLE}
        description={DESCRIPTION}
        canonical={CANONICAL}
        openGraph={{
          url: CANONICAL,
          title: TITLE,
          description: DESCRIPTION,
          type: "website",
          images: [
            {
              url: "https://www.strengthjourneys.xyz/strength_journeys_how_strong_am_i_og.png",
              alt: "How Strong Am I strength percentile calculator",
            },
          ],
        }}
        additionalMetaTags={[
          {
            name: "keywords",
            content:
              "how strong am i, how strong am i calculator, strength percentile calculator, e1rm percentile, strength ranking, strength standards percentile, powerlifting percentile",
          },
        ]}
      />
      <HowStrongAmIPageMain />
      {relatedArticles?.length > 0 && (
        <RelatedArticles articles={relatedArticles} />
      )}
    </>
  );
}

function HowStrongAmIPageMain() {
  const router = useRouter();
  const {
    age,
    sex,
    bodyWeight,
    isMetric,
    toggleIsMetric,
    bioDataIsDefault,
    bioDataIsInitialized,
  } = useAthleteBio();
  const { toast } = useToast();
  const { data: session, status: authStatus } = useSession();
  const {
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    parsedData,
    dataSource,
    importedFormatId,
  } = useUserLiftingData();

  // The lifter's chosen e1RM formula. Every number on this page that comes
  // from the log uses it, so the markers, the story and the timeline agree
  // with each other and with the calculator.
  const storedFormula = useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
    initializeWithValue: false,
  });
  const e1rmFormula = storedFormula ?? "Brzycki";

  const [liftWeightsKg, setLiftWeightsKg] = useState(() => ({
    squat: toKg(225, "lb"),
    bench: toKg(155, "lb"),
    deadlift: toKg(265, "lb"),
  }));
  const [queryHydrated, setQueryHydrated] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [selectedUniverse, setSelectedUniverse] =
    useState("General Population");
  const [hoveredUniverse, setHoveredUniverse] = useState(null);
  const hasExplicitQueryRef = useRef(false);
  const chartRef = useRef(null);
  const queryHydratedRef = useRef(false);
  const previousBioSignatureRef = useRef(null);
  const [arrivalLifts, setArrivalLifts] = useState({});
  const hasArrivalLiftQuery = Object.keys(arrivalLifts).length > 0;

  // URL values are stored in the displayed unit so shared links remain readable.
  // Explicit URL values take precedence over logged-in auto-population.
  // Hydrate once only: the canonical weights live in kg, so re-reading the URL
  // after a unit switch would re-read 225lb as 225kg instead of converting it.
  useEffect(() => {
    if (!router.isReady || !bioDataIsInitialized) return;
    if (queryHydratedRef.current) return;
    queryHydratedRef.current = true;

    const queryWeights = {};
    for (const lift of LIFTS) {
      const value = parseQueryNumber(router.query[lift.key], { min: 1 });
      if (value !== null)
        queryWeights[lift.key] = toKg(value, unitTypeFor(isMetric));
    }

    if (Object.keys(queryWeights).length > 0) {
      hasExplicitQueryRef.current = true;
      setArrivalLifts(
        Object.fromEntries(Object.keys(queryWeights).map((key) => [key, true])),
      );
      setLiftWeightsKg((previous) => ({ ...previous, ...queryWeights }));
    }

    const requestedUniverse = getFirstQueryValue(router.query.universe);
    if (UNIVERSES.includes(requestedUniverse)) {
      setSelectedUniverse(requestedUniverse);
    }

    setQueryHydrated(true);
  }, [bioDataIsInitialized, isMetric, router.isReady, router.query]);

  // Bio controls are shared context, so detect explicit edits here and include
  // those values in the next shareable URL snapshot.
  useEffect(() => {
    if (!bioDataIsInitialized) return;
    const signature = JSON.stringify({ age, sex, bodyWeight });
    if (previousBioSignatureRef.current === null) {
      previousBioSignatureRef.current = signature;
      return;
    }
    if (signature !== previousBioSignatureRef.current) {
      previousBioSignatureRef.current = signature;
      if (!bioDataIsDefault) setHasInteracted(true);
    }
  }, [age, bioDataIsDefault, bioDataIsInitialized, bodyWeight, sex]);

  // All-time best E1RM per lift from the log, in kg. Deliberately independent of
  // whether we auto-populate the sliders: a shared or previously-synced URL
  // supplies the slider values, but it must not cost a logged-in lifter their PR
  // markers, their 90-day markers, or the reset buttons that get back to them.
  const prWeightsKg = useMemo(() => {
    if (!topLiftsByTypeAndReps || dataSource === "demo") return null;

    const best = {};
    for (const { key, label } of LIFTS) {
      const found = findBestE1RM(label, topLiftsByTypeAndReps, e1rmFormula);
      best[key] = found.bestE1RMWeight
        ? toKg(found.bestE1RMWeight, found.unitType)
        : null;
    }

    return LIFTS.some(({ key }) => best[key] != null) ? best : null;
  }, [topLiftsByTypeAndReps, dataSource, e1rmFormula]);

  // True once the log has given us real PRs to compare against, which is what
  // every "from your log" affordance on this page keys off.
  const usingUserData = prWeightsKg !== null;
  const typedInLifts = importedFormatId === QUICK_ENTRY_FORMAT_ID;

  // Auto-populate the sliders from those PRs, unless the URL already said otherwise
  const hasAutoPopulatedRef = useRef(false);
  useEffect(() => {
    if (
      hasExplicitQueryRef.current ||
      hasAutoPopulatedRef.current ||
      !prWeightsKg
    )
      return;

    hasAutoPopulatedRef.current = true;
    setLiftWeightsKg((previous) => ({
      squat: prWeightsKg.squat ?? previous.squat,
      bench: prWeightsKg.bench ?? previous.bench,
      deadlift: prWeightsKg.deadlift ?? previous.deadlift,
    }));
  }, [prWeightsKg]);

  // PR weights in display units for slider markers
  const prWeightsDisplay = useMemo(() => {
    if (!prWeightsKg) return null;
    const display = {};
    for (const { key } of LIFTS) {
      display[key] =
        prWeightsKg[key] != null
          ? normalizeLiftWeight(
              convertWeight(prWeightsKg[key], "kg", unitTypeFor(isMetric)),
              isMetric,
            )
          : null;
    }
    return display;
  }, [isMetric, prWeightsKg]);

  // Recent 90-day best E1RM per lift, in kg, for the second slider marker
  const recent90dKg = useMemo(() => {
    if (!prWeightsKg || !parsedData?.length || dataSource === "demo")
      return null;

    const sinceDate = getLocalYmdDaysAgo(90);
    const recent = {};
    for (const { key, label } of LIFTS) {
      const found = findBestE1RMInWindow(parsedData, label, {
        sinceDate,
        e1rmFormula,
      });
      recent[key] = found.bestE1RMWeight
        ? toKg(found.bestE1RMWeight, found.unitType)
        : null;
    }
    return recent;
  }, [prWeightsKg, parsedData, dataSource, e1rmFormula]);

  // Only worth a marker when a recent best sits somewhere other than the PR
  const recent90dDisplay = useMemo(() => {
    if (!recent90dKg || !prWeightsKg) return null;

    const result = {};
    let hasDistinct = false;
    for (const { key } of LIFTS) {
      if (recent90dKg[key] == null) {
        result[key] = null;
        continue;
      }
      const displayVal = normalizeLiftWeight(
        convertWeight(recent90dKg[key], "kg", unitTypeFor(isMetric)),
        isMetric,
      );
      const prDisplay =
        prWeightsKg[key] != null
          ? normalizeLiftWeight(
              convertWeight(prWeightsKg[key], "kg", unitTypeFor(isMetric)),
              isMetric,
            )
          : null;
      if (displayVal !== prDisplay) hasDistinct = true;
      result[key] = displayVal;
    }

    return hasDistinct ? result : null;
  }, [isMetric, prWeightsKg, recent90dKg]);

  // Compute enriched user story data (career span, last-year comparison)
  const userStoryData = useMemo(() => {
    if (!usingUserData || !topLiftsByTypeAndReps) return null;

    const allTimeLookup = {
      squat: "Back Squat",
      bench: "Bench Press",
      deadlift: "Deadlift",
    };
    const liftStories = {};

    for (const [key, liftType] of Object.entries(allTimeLookup)) {
      const allTime = findBestE1RM(
        liftType,
        topLiftsByTypeAndReps,
        e1rmFormula,
      );
      const lastYear = topLiftsByTypeAndRepsLast12Months
        ? findBestE1RM(liftType, topLiftsByTypeAndRepsLast12Months, e1rmFormula)
        : null;

      if (!allTime.bestE1RMWeight) continue;

      liftStories[key] = {
        allTimeE1RM: Math.round(allTime.bestE1RMWeight),
        lastYearE1RM: lastYear?.bestE1RMWeight
          ? Math.round(lastYear.bestE1RMWeight)
          : null,
        unitType: allTime.unitType,
        prDate: allTime.bestLift?.date,
      };
    }

    // Career span from parsedData
    let careerYears = null;
    if (parsedData?.length > 1) {
      const oldest = parsedData[0]?.date;
      const newest = parsedData[parsedData.length - 1]?.date;
      if (oldest && newest) {
        const diffMs = new Date(newest) - new Date(oldest);
        const diffYears = diffMs / (1000 * 60 * 60 * 24 * 365.25);
        careerYears = diffYears;
      }
    }

    // Total sessions (unique dates)
    let totalSessions = null;
    if (parsedData?.length) {
      const dates = new Set(parsedData.map((d) => d.date));
      totalSessions = dates.size;
    }

    return {
      liftStories,
      careerYears,
      totalSessions,
      liftCount: Object.keys(liftStories).length,
    };
  }, [
    usingUserData,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    parsedData,
    e1rmFormula,
  ]);

  const liftWeights = useMemo(
    () => convertLiftWeights(liftWeightsKg, true, isMetric),
    [liftWeightsKg, isMetric],
  );

  const handleLiftChange = (key, value) => {
    setHasInteracted(true);
    setLiftWeightsKg((prev) => ({
      ...prev,
      [key]: toKg(value, unitTypeFor(isMetric)),
    }));
  };

  const handleUniverseChange = (value) => {
    setHasInteracted(true);
    setSelectedUniverse(value);
  };

  const handleResetToPRs = () => {
    if (!prWeightsKg) return;
    setHasInteracted(true);
    setLiftWeightsKg((prev) => ({
      squat: prWeightsKg.squat ?? prev.squat,
      bench: prWeightsKg.bench ?? prev.bench,
      deadlift: prWeightsKg.deadlift ?? prev.deadlift,
    }));
  };

  const handleResetTo90d = () => {
    if (!recent90dKg) return;
    setHasInteracted(true);
    setLiftWeightsKg((prev) => ({
      squat: recent90dKg.squat ?? prev.squat,
      bench: recent90dKg.bench ?? prev.bench,
      deadlift: recent90dKg.deadlift ?? prev.deadlift,
    }));
  };

  const handleUnitSwitch = (nextIsMetric) => {
    setHasInteracted(true);
    toggleIsMetric(nextIsMetric);
  };

  const strengthQuery = useMemo(
    () => ({
      squat: String(liftWeights.squat),
      bench: String(liftWeights.bench),
      deadlift: String(liftWeights.deadlift),
      universe: selectedUniverse,
      [LOCAL_STORAGE_KEYS.CALC_IS_METRIC]: String(isMetric),
      ...(bioDataIsDefault
        ? {}
        : {
            [LOCAL_STORAGE_KEYS.ATHLETE_AGE]: String(age),
            [LOCAL_STORAGE_KEYS.ATHLETE_SEX]: sex,
            [LOCAL_STORAGE_KEYS.ATHLETE_BODY_WEIGHT]: String(bodyWeight),
          }),
    }),
    [
      age,
      bioDataIsDefault,
      bodyWeight,
      isMetric,
      liftWeights,
      selectedUniverse,
      sex,
    ],
  );
  useCalculatorQuerySync({
    router,
    query: strengthQuery,
    isInitialized: queryHydrated && bioDataIsInitialized,
    hasInteracted,
  });

  const activeUniverse = hoveredUniverse ?? selectedUniverse;
  const bodyWeightKg = toKg(bodyWeight, unitTypeFor(isMetric));

  const results = useMemo(
    () => computeStrengthResults({ age, sex, bodyWeightKg }, liftWeightsKg),
    [age, sex, bodyWeightKg, liftWeightsKg],
  );

  const chartPercentiles = useMemo(() => {
    const out = {};

    for (const universe of UNIVERSES) {
      const values = LIFTS.map(
        ({ key }) => results.lifts[key]?.percentiles?.[universe],
      ).filter((value) => value != null);

      out[universe] = values.length
        ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
        : 0;
    }

    return out;
  }, [results]);

  // Compute percentile timeline from training history
  const percentileTimeline = useMemo(() => {
    if (!usingUserData || !parsedData?.length || dataSource === "demo")
      return null;

    const samples = sampleRollingBestE1RMs(
      parsedData,
      LIFTS.map(({ label }) => label),
      { e1rmFormula },
    );
    if (samples.length < 2) return null;

    const bio = { age, sex, bodyWeightKg };
    const points = [];

    for (const { date, bests } of samples) {
      // Need all 3 lifts for SBD total percentile
      if (LIFTS.some(({ label }) => !bests[label])) continue;

      const bestE1rmKg = {};
      for (const { key, label } of LIFTS) {
        bestE1rmKg[key] = toKg(
          bests[label].bestE1RMWeight,
          bests[label].unitType,
        );
      }

      const result = computeStrengthResults(bio, bestE1rmKg);
      const allPcts = result.total?.percentiles;
      if (!allPcts?.["General Population"]) continue;

      points.push({ date, ...allPcts });
    }

    return points.length >= 2 ? points : null;
  }, [
    usingUserData,
    parsedData,
    dataSource,
    age,
    sex,
    bodyWeightKg,
    e1rmFormula,
  ]);

  const handleShare = () => {
    const percentile = chartPercentiles[activeUniverse];
    const shareQuery = {
      ...strengthQuery,
      universe: activeUniverse,
    };
    const shareUrl = buildShareUrl("/how-strong-am-i", shareQuery);
    // Reads like a message to a training partner: the result, the lifts
    // behind it, then the link that opens this exact result for them.
    const unit = unitTypeFor(isMetric);
    const text = `I'm stronger than ${percentile}% ${getUniverseOfLabel(activeUniverse).toLowerCase()}. Squat ${liftWeights.squat} ${unit}, bench ${liftWeights.bench} ${unit}, deadlift ${liftWeights.deadlift} ${unit}. How strong are you? ${shareUrl}`;

    navigator.clipboard
      .writeText(text)
      .then(() =>
        toast({ title: "Copied!", description: "Result copied to clipboard." }),
      )
      .catch(() =>
        toast({
          title: "Copy failed",
          description: "Try selecting the text manually.",
          variant: "destructive",
        }),
      );
  };

  return (
    <PageContainer>
      <PageHeader className="pb-0 md:pb-8">
        <PageHeaderHeading icon={CircleDashed}>
          How Strong Am I?
        </PageHeaderHeading>
        <PageHeaderDescription>
          Strength Percentile Calculator — see how you rank across four groups,
          from the general population to competitive powerlifters.
        </PageHeaderDescription>
        <PageHeaderRight className="hidden md:flex">
          <div className="text-muted-foreground flex flex-col gap-2 xl:flex-row">
            <Link
              prefetch={false}
              href="/strength-levels"
              className="hover:bg-muted block rounded-lg border p-4 shadow-sm transition-shadow hover:shadow-md"
            >
              <h3 className="text-base font-semibold">Strength Levels</h3>
              <p className="text-sm">
                Check beginner-to-elite benchmarks per lift.
              </p>
            </Link>
            <Link
              prefetch={false}
              href="/calculator"
              className="hover:bg-muted block rounded-lg border p-4 shadow-sm transition-shadow hover:shadow-md"
            >
              <h3 className="text-base font-semibold">E1RM Calculator</h3>
              <p className="text-sm">Estimate your one rep max from any set.</p>
            </Link>
          </div>
        </PageHeaderRight>
      </PageHeader>

      <Card className="mt-0 md:mt-4">
        <CardContent className="px-3 pt-0 pb-4 sm:p-6 sm:pt-5">
          <div className="flex flex-col items-center gap-3 lg:flex-row lg:items-start lg:gap-10">
            <div className="flex w-full max-w-md flex-col items-center gap-4 lg:order-1 lg:max-w-none lg:flex-1">
              <div ref={chartRef} className="w-full max-w-xl xl:max-w-2xl">
                <StrengthCirclesChart
                  percentiles={chartPercentiles}
                  activeUniverse={activeUniverse}
                  onUniverseChange={handleUniverseChange}
                  onUniverseHoverChange={setHoveredUniverse}
                  revealProgressively={
                    !usingUserData &&
                    !hasArrivalLiftQuery &&
                    dataSource !== "restoring"
                  }
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleShare}
                className="hidden gap-2 lg:inline-flex"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy result
              </Button>
            </div>

            <div className="w-full shrink-0 lg:order-2 lg:max-w-lg xl:max-w-xl">
              <HowStrongStoryPanel
                liftWeights={liftWeights}
                onLiftChange={handleLiftChange}
                onReset={handleResetToPRs}
                onResetTo90d={handleResetTo90d}
                onUnitChange={handleUnitSwitch}
                usingUserData={usingUserData}
                queryHydrated={queryHydrated}
                hasArrivalLiftQuery={hasArrivalLiftQuery}
                arrivalLifts={arrivalLifts}
                // Lifts typed in from memory are the slider values themselves,
                // so a PR or 90-day notch would only mark where the thumb sits.
                // Notches need a real log: a signed-in sheet or an imported file.
                prWeights={typedInLifts ? null : prWeightsDisplay}
                recent90d={typedInLifts ? null : recent90dDisplay}
                results={results}
                activeUniverse={activeUniverse}
                chartPercentiles={chartPercentiles}
                onCopyResult={handleShare}
                firstName={session?.user?.name?.split(" ")[0]}
                showImportTeaser={
                  authStatus === "unauthenticated" && dataSource !== "restoring"
                }
                historySlot={
                  typedInLifts ? (
                    <QuickLiftsSavePrompt cta="how_strong_lifts_saved" />
                  ) : isOwnData(dataSource) && userStoryData ? (
                    <StrengthStorySummary
                      storyData={userStoryData}
                      chartPercentiles={chartPercentiles}
                      isMetric={isMetric}
                      percentileTimeline={percentileTimeline}
                      activeUniverse={activeUniverse}
                      firstName={session?.user?.name?.split(" ")[0]}
                    />
                  ) : null
                }
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <MobileResultBar
        watchRef={chartRef}
        show={Boolean(results?.hasAllThree)}
        percentile={chartPercentiles?.[activeUniverse]}
        universe={activeUniverse}
      />

      <section className="mx-auto mt-10 w-full max-w-6xl">
        <ExplainerSection />
        <FAQSection />
      </section>

      <ImportDataOwnershipPromo
        className="mx-auto mt-10 w-full max-w-6xl"
        title="Find out how strong you are across your whole training history."
        description="A single manual estimate is useful. Your full archive is better. Import Hevy, Strong, Wodify, BTWB, or spreadsheet exports, merge them into one Google Sheet you own, and use that timeline to track PRs, percentiles, and long-term strength."
      />

      <NextToolsSection />
    </PageContainer>
  );
}

/**
 * On a phone the circles sit above the lift sliders, so dragging a slider
 * scrolls the answer out of view. While the chart is off screen, this pill
 * keeps the result in sight and updates live; a tap goes back to the chart.
 */
function MobileResultBar({ watchRef, show, percentile, universe }) {
  const [chartVisible, setChartVisible] = useState(true);
  useEffect(() => {
    const element = watchRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setChartVisible(entry.isIntersecting),
      { threshold: 0.15 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [watchRef]);

  if (!show || chartVisible || percentile == null) return null;

  return (
    <button
      type="button"
      onClick={() =>
        watchRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        })
      }
      className="bg-background/95 fixed inset-x-3 z-40 flex min-h-11 items-center justify-between gap-3 rounded-full border px-4 py-2 text-sm shadow-lg backdrop-blur lg:hidden"
      style={{ bottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      aria-label={`Stronger than ${percentile}% ${getUniverseOfLabel(universe)}. Show the chart.`}
    >
      <span>
        Stronger than{" "}
        <strong className="text-base tabular-nums">{percentile}%</strong>
      </span>
      <span className="text-muted-foreground min-w-0 truncate text-xs">
        {getUniverseOfLabel(universe)}
      </span>
    </button>
  );
}

function roundToStep(value, step) {
  return Math.round(value / step) * step;
}

function normalizeLiftWeight(weight, isMetric) {
  const min = isMetric ? 20 : 44;
  const max = isMetric ? 300 : 660;
  const step = isMetric ? 2.5 : 5;

  return clamp(roundToStep(weight, step), min, max);
}

function convertLiftWeights(liftWeights, fromMetric, toMetric) {
  return {
    squat: normalizeLiftWeight(
      convertWeight(
        liftWeights.squat,
        unitTypeFor(fromMetric),
        unitTypeFor(toMetric),
      ),
      toMetric,
    ),
    bench: normalizeLiftWeight(
      convertWeight(
        liftWeights.bench,
        unitTypeFor(fromMetric),
        unitTypeFor(toMetric),
      ),
      toMetric,
    ),
    deadlift: normalizeLiftWeight(
      convertWeight(
        liftWeights.deadlift,
        unitTypeFor(fromMetric),
        unitTypeFor(toMetric),
      ),
      toMetric,
    ),
  };
}

function StrengthStorySummary({
  storyData,
  chartPercentiles,
  isMetric,
  percentileTimeline,
  activeUniverse,
  firstName,
}) {
  const { careerYears, totalSessions, liftCount, liftStories } = storyData;

  const genPop = chartPercentiles["General Population"];
  const activePercentile = chartPercentiles[activeUniverse] ?? genPop;

  let careerLabel = null;
  if (careerYears != null) {
    if (careerYears >= 1) {
      const years = Math.floor(careerYears);
      careerLabel = `${years}yr${years !== 1 ? "s" : ""}`;
    } else {
      const months = Math.max(1, Math.round(careerYears * 12));
      careerLabel = `${months}mo`;
    }
  }

  // Three-lift total in display units
  let threeLiftTotal = null;
  if (liftCount >= 3) {
    const unit = isMetric ? "kg" : "lb";
    const total = Object.values(liftStories).reduce((sum, ls) => {
      return sum + Math.round(convertWeight(ls.allTimeE1RM, ls.unitType, unit));
    }, 0);
    threeLiftTotal = `${total}${unit}`;
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border-t pt-5">
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium tracking-wider uppercase">
        <Trophy className="h-3.5 w-3.5 text-yellow-500" />
        {firstName
          ? `${firstName}\u2019s Strength Story`
          : "Your Strength Story"}
      </p>

      {/* Career headline */}
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {careerLabel && (
            <span className="text-2xl font-bold tracking-tight">
              {careerLabel}
            </span>
          )}
          {totalSessions && (
            <span className="text-muted-foreground text-lg font-semibold">
              {totalSessions.toLocaleString()} sessions
            </span>
          )}
          {threeLiftTotal && (
            <span className="text-muted-foreground text-lg font-semibold">
              {threeLiftTotal} total
            </span>
          )}
        </div>
      </div>

      {/* Percentile timeline chart */}
      {percentileTimeline && (
        <PercentileTimelineChart
          data={percentileTimeline}
          currentPercentile={activePercentile}
          activeUniverse={activeUniverse}
        />
      )}
    </div>
  );
}

function ExplainerSection() {
  return (
    <div className="bg-muted/30 rounded-lg border p-6 shadow-sm">
      <h2 className="mb-2 text-base font-semibold">What these circles mean</h2>
      <p className="text-muted-foreground text-sm">
        Each ring compares you to a different group. As the group gets more
        specialised, the comparison gets tougher — beating 70% of barbell
        lifters is a much harder feat than beating 70% of the general
        population.
      </p>
      <h2 className="mt-4 mb-2 text-base font-semibold">
        How accurate is this?
      </h2>
      <p className="text-muted-foreground text-sm">
        These percentiles are estimates anchored to the Kilgore strength
        standards and calibrated against published population distributions.
        They are informed comparisons, not exact rankings. Age adjustments are
        handled automatically by the underlying standards data. If you want to
        compare the same lifts against beginner-to-elite benchmarks, use the{" "}
        <Link
          prefetch={false}
          href="/strength-levels"
          className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
        >
          Strength Levels
        </Link>
        .
      </p>
    </div>
  );
}

const FAQ_ITEMS = [
  {
    q: "What does 'stronger than X%' mean?",
    a: "It means your estimated 1-rep max is higher than that percentage of people in the selected group after adjusting for your sex, age, and bodyweight. The universe changes the comparison pool, not the fact that the result is personalised to you.",
  },
  {
    q: "Which group should I care about?",
    a: "Most lifters should start with Barbell Lifters. It compares you to people who actually train with a barbell, while still adjusting for sex, age, and bodyweight, so it is usually the fairest peer group for strength athletes.",
  },
  {
    q: "How do you estimate percentiles?",
    a: "We use Kilgore strength standards as anchor points, calibrated by age, sex, and bodyweight, then map your lift into each universe's estimated distribution. The result is an informed benchmark, not a literal leaderboard of every person alive.",
  },
  {
    q: "Am I being compared to everyone, or only people like me?",
    a: "Both. General Population, Gym-Goers, Barbell Lifters, and Powerlifting Culture describe the broader pool, but your score is still adjusted for sex, age, and bodyweight. You are not being thrown into one giant pile with no context.",
  },
  {
    q: "Should I enter my true 1RM or an estimate?",
    a: "Enter your best 1-rep max. If you only know a recent heavy set, use the One Rep Max Calculator to estimate it first.",
    renderAnswer: (
      <>
        Enter your best 1-rep max. If you only know a recent heavy set, use the{" "}
        <Link
          prefetch={false}
          href="/calculator"
          className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
        >
          One Rep Max Calculator
        </Link>{" "}
        to estimate it first.
      </>
    ),
  },
  {
    q: "Does age matter?",
    a: "Yes. Age is part of the model, alongside sex and bodyweight, so a 55-year-old and a 25-year-old at the same relative strength level can land on similar percentiles within the same universe.",
  },
  {
    q: "Can I be strong without squat, bench, and deadlift?",
    a: "Yes, but you are ducking the cleanest scoreboard. Machines, dumbbells, kettlebells, calisthenics, and sport work can build real strength, but squat, bench, and deadlift are still the simplest shared test: fixed lifts, measurable load, clear range of motion, and fewer excuses.",
  },
  {
    q: "Why does this calculator focus on barbell lifts?",
    a: "Because barbells are brutally honest. A barbell does not care how the stack is labeled, whether the machine path suits your build, or whether the cable pulley is flattering you. You either move the weight through the lift or you do not.",
  },
  {
    q: "What if I only care about looking athletic?",
    a: "That is fine. Hypertrophy, conditioning, mobility, and sport skill all matter. But if you ask how strong you are, eventually the conversation has to touch heavy repeatable lifts. Otherwise you are measuring vibes with a pump cover on.",
  },
  {
    q: "Do I need all three lifts for a useful score?",
    a: "No. You can adjust one lift at a time and still get useful feedback. The full squat, bench, and deadlift set gives the cleanest picture because it covers lower-body drive, upper-body pressing strength, and hip/back pulling strength.",
  },
];

function FAQSection() {
  return (
    <div className="mt-8">
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            How Strong Am I?
          </p>
          <h2 className="text-2xl leading-tight font-semibold">
            Frequently asked questions
          </h2>
        </div>
        <p className="text-muted-foreground max-w-xl text-sm">
          Strength comparisons get cleaner when the lifts are measurable,
          repeatable, and hard to negotiate with.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {FAQ_ITEMS.map(({ q, a, renderAnswer }, index) => (
          <article
            key={q}
            className={cn(
              "bg-background/80 hover:bg-muted/30 rounded-lg border p-5 shadow-sm transition-colors",
              index < 2 && "lg:p-6",
            )}
          >
            <h3 className="text-base leading-snug font-semibold">{q}</h3>
            <p className="text-muted-foreground mt-2 text-sm leading-6">
              {renderAnswer || a}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}

function NextToolsSection() {
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xl font-semibold">
        What should you check next?
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {NEXT_TOOL_LINKS.map(({ href, title, description, IconComponent }) => (
          <Link
            prefetch={false}
            key={href}
            href={href}
            className="hover:bg-muted block rounded-lg border p-4 shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="mb-2 flex items-center gap-2">
              <IconComponent className="h-5 w-5" />
              <h3 className="font-semibold">{title}</h3>
            </div>
            <p className="text-muted-foreground text-sm">{description}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
