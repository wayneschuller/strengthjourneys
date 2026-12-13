/**
 * 200/300/400/500 Strength Club calculator page.
 * Mirrors the 1000lb calculator's user-data-aware slider markers so linked or imported
 * training history can drive PR and 90-day best notches inside the Pages Router.
 */
import { SharePreview } from "@/components/share-preview";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { NextSeo } from "next-seo";
import { motion, useReducedMotion } from "motion/react";
import { RelatedArticles } from "@/components/articles/article-cards";
import { MiniFeedbackWidget } from "@/components/feedback";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { cn } from "@/lib/utils";
import { GettingStartedCard } from "@/components/onboarding/instructions-cards";
import { useReadLocalStorage } from "usehooks-ts";
import { useToast } from "@/hooks/use-toast";
import { useStateFromQueryOrLocalStorage } from "@/hooks/use-state-from-query-or-localStorage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";

import {
  PageContainer,
  PageHeader,
  PageHeaderHeading,
  PageHeaderDescription,
  PageHeaderRight,
} from "@/components/page-header";

import { Slider } from "@/components/ui/slider";
import {
  Mountain,
  Trophy,
  LineChart,
  Calculator,
  BicepsFlexed,
  Bot,
  CircleDashed,
  Anvil,
  RotateCcw,
  Check,
} from "lucide-react";

import { PlateDiagram } from "@/components/plate-diagram";
import { calculatePlateBreakdown } from "@/lib/warmups";
import { getRelatedArticles } from "@/lib/articles";
import { gaTrackShareCopy } from "@/lib/analytics/analytics";
import { ShareCopyButton } from "@/components/share-copy-button";
import { useTransientSuccess } from "@/hooks/use-transient-success";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { findBestE1RM } from "@/lib/processing-utils";
import { getLocalYmdDaysAgo } from "@/lib/date-utils";
import { findBestE1RMInWindow } from "@/lib/lift-bests";
import { LB_PER_KG, toLb } from "@/lib/weight-units";

import { getLiftDetailUrl } from "@/components/lift-type-indicator";
import { useCalculatorQuerySync } from "@/hooks/use-calculator-query-sync";
import { buildShareUrl, parseQueryNumber } from "@/lib/share-url";
import {
  getLiftArtwork,
  MotionLiftArtworkImage,
} from "@/components/lift-artwork";

const MILESTONES = [
  {
    key: "press",
    liftType: "Strict Press",
    target: 200,
    label: "200 lb Press",
    storageKey: LOCAL_STORAGE_KEYS.STRENGTH_CLUB_PRESS,
    defaultValue: 115,
    max: 400,
  },
  {
    key: "bench",
    liftType: "Bench Press",
    target: 300,
    label: "300 lb Bench",
    storageKey: LOCAL_STORAGE_KEYS.STRENGTH_CLUB_BENCH,
    defaultValue: 185,
    max: 500,
  },
  {
    key: "squat",
    liftType: "Back Squat",
    target: 400,
    label: "400 lb Squat",
    storageKey: LOCAL_STORAGE_KEYS.STRENGTH_CLUB_SQUAT,
    defaultValue: 255,
    max: 700,
  },
  {
    key: "deadlift",
    liftType: "Deadlift",
    target: 500,
    label: "500 lb Deadlift",
    storageKey: LOCAL_STORAGE_KEYS.STRENGTH_CLUB_DEADLIFT,
    defaultValue: 315,
    max: 800,
  },
];

const BAR_WEIGHT_LB = 45;
const STRENGTH_CLUB_DIAGRAM_IS_METRIC = false;
const STRENGTH_CLUB_PLATE_PREFERENCE = "blue";

const FAQ_ITEMS = [
  {
    question: "What is the 200/300/400/500 strength club?",
    answer:
      "It's a set of classic barbell milestones: a 200 lb strict press, 300 lb bench press, 400 lb back squat, and 500 lb deadlift. Achieving all four marks you as a seriously strong lifter.",
  },
  {
    question: "How long does it take to reach these milestones?",
    answer:
      "It varies hugely by individual. Most dedicated lifters can reach the bench and deadlift targets within 3-5 years. The 200 lb strict press is often the hardest and can take the longest.",
  },
  {
    question: "Why is the strict press the hardest milestone?",
    answer:
      "The strict press uses the smallest muscle groups of the four lifts. A 200 lb press represents an elite level of overhead strength for most natural lifters.",
  },
  {
    question: "What are these milestones in kilograms?",
    answer:
      "Roughly: 90 kg press, 136 kg bench, 181 kg squat, and 227 kg deadlift. The targets are culturally rooted in pounds but the challenge is universal.",
  },
  {
    question: "What do 2 plate, 3 plate, 4 plate, and 5 plate actually total?",
    answer:
      "On a standard 45 lb bar, the literal totals are 225 lb, 315 lb, 405 lb, and 495 lb. On a standard 20 kg bar, the equivalent plate milestones are 100 kg, 140 kg, 180 kg, and 220 kg. That is why the 200/300/400/500 club is closely related to the 2/3/4/5 plate idea, but not exactly the same numbers.",
  },
  {
    question: "Do I need to hit all four to be in the club?",
    answer:
      "Traditionally yes — all four lifts at their targets. But every milestone you reach is a major achievement worth celebrating on its own.",
  },
  {
    question: "Do I need to hit all these lifts on the same day?",
    answer:
      "No. You do not need to hit a 200 press, 300 bench, 400 squat, and 500 deadlift in one session. The usual standard is that you hit each milestone at some point in your lifting lifetime. That said, your old high school bench probably should not count unless you can still claim it with a straight face.",
  },
  {
    question: "I hit 200/300/400/500 — am I ready to fight a gorilla?",
    answer:
      "No. A silverback gorilla is estimated at 6-10x the upper-body strength of a trained human. Your 300 lb bench is impressive for your species, but a gorilla could casually toss you and the barbell. Find out exactly how you measure up with our gorilla strength comparison tool.",
    renderAnswer: (
      <>
        No. A silverback gorilla is estimated at 6–10× the upper-body strength
        of a trained human. Your 300&nbsp;lb bench is impressive for your
        species, but a gorilla could casually toss you and the barbell. Find out
        exactly how you measure up with our{" "}
        <Link
          prefetch={false}
          href="/how-strong-is-a-gorilla"
          className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
        >
          gorilla strength comparison tool
        </Link>
        .
      </>
    ),
  },
];

const WHATS_NEXT_FEATURES = [
  {
    href: "/1000lb-club-calculator",
    title: "1000lb Club Calculator",
    description:
      "Track your squat + bench + deadlift total toward the iconic 1000lb milestone.",
    IconComponent: Anvil,
  },
  {
    href: "/how-strong-am-i",
    title: "How Strong Am I?",
    description:
      "See your percentile rank across lifters, gym-goers, and powerlifting culture.",
    IconComponent: CircleDashed,
  },
  {
    href: "/strength-levels",
    title: "Strength Levels",
    description:
      "Check beginner-to-elite benchmarks for squat, bench, deadlift, and strict press.",
    IconComponent: BicepsFlexed,
  },
  {
    href: "/calculator",
    title: "E1RM Calculator",
    description:
      "Estimate your true 1RM from any set. Set better targets for your next block.",
    IconComponent: Calculator,
  },
  {
    href: "/visualizer",
    title: "Strength Visualizer",
    description:
      "Charts of every lift over time. Watch your strength journey unfold.",
    IconComponent: LineChart,
  },
  {
    href: "/ai-lifting-assistant",
    title: "AI Lifting Assistant",
    description:
      "Ask questions, get program ideas, and advice from your lifting data.",
    IconComponent: Bot,
  },
];

export async function getStaticProps() {
  const RELATED_ARTICLES_CATEGORY = "200/300/400/500 Strength Club";
  const relatedArticles = getRelatedArticles(RELATED_ARTICLES_CATEGORY);

  return {
    props: {
      relatedArticles,
    },
  };
}

/**
 * 200/300/400/500 Strength Club Calculator page.
 * Renders SEO metadata and delegates rendering to StrengthClubMain.
 */
export default function StrengthClubCalculator({ relatedArticles }) {
  const canonicalURL =
    "https://www.strengthjourneys.xyz/200-300-400-500-strength-club-calculator";
  const description =
    "Free 200/300/400/500 Strength Club Calculator — track your progress toward the classic barbell milestones: 200 press, 300 bench, 400 squat, 500 deadlift. The 2/3/4/5 plate club.";
  const title =
    "200/300/400/500 Strength Club Calculator: Track Your Barbell Milestones";
  const keywords =
    "200 300 400 500 strength club, 2 3 4 5 plate club, barbell milestones, strength standards, 200 lb press, 300 lb bench, 400 lb squat, 500 lb deadlift, powerlifting goals, strength calculator";
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: "200/300/400/500 Strength Club Calculator",
        applicationCategory: "HealthApplication",
        operatingSystem: "Any",
        description,
        url: canonicalURL,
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
            name: "200/300/400/500 Strength Club Calculator",
            item: canonicalURL,
          },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ_ITEMS.map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: {
            "@type": "Answer",
            text: answer,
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
        title={title}
        description={description}
        canonical={canonicalURL}
        openGraph={{
          url: canonicalURL,
          title: title,
          description:
            "Track the classic barbell milestones: a 200 lb press, 300 bench, 400 squat and 500 deadlift. Free, no sign-in.",
          type: "website",
          site_name: "Strength Journeys",
          images: [
            {
              url: "https://www.strengthjourneys.xyz/strength_journeys_200_300_400_500_club_og.png",
              alt: "200/300/400/500 Strength Club calculator",
            },
          ],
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
      <StrengthClubMain relatedArticles={relatedArticles} />
    </>
  );
}

// Helpers: dual lb/kg display (lb-primary, same as 1000lb club)
const KG_PER_LB = 1 / LB_PER_KG;
const toKgF = (lbs) => (Number(lbs) * KG_PER_LB).toFixed(1);
const roundTo5 = (value) => Math.round(value / 5) * 5;
const clampLbToMax = (value, max) =>
  Math.min(max, Math.max(0, roundTo5(value)));
const formatFullDate = (dateStr) => {
  const d = new Date(dateStr + "T00:00:00Z");
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
};

// Provenance reads back the set as the user logged it — their own kg stays kg,
// even though the sliders and milestones are lb.
const formatSourceSet = (source) => {
  const weight = Math.round(Number(source.weight));
  const unit = source.unitType === "kg" ? "kg" : "lb";
  return source.reps === 1
    ? `a ${weight} ${unit} single on ${formatFullDate(source.date)}`
    : `${source.reps} \u00d7 ${weight} ${unit} on ${formatFullDate(source.date)}`;
};

const getStrengthClubPlateBreakdown = (totalWeightLb) =>
  calculatePlateBreakdown(
    totalWeightLb,
    BAR_WEIGHT_LB,
    STRENGTH_CLUB_DIAGRAM_IS_METRIC,
    STRENGTH_CLUB_PLATE_PREFERENCE,
  );

function SliderWithMarkers({
  value,
  max,
  target,
  achieved,
  ariaLabel,
  prVal,
  r90Val,
  onValueChange,
  onValueCommit,
  className,
}) {
  const showPr = prVal != null && prVal > 0 && prVal <= max;
  const showR90 =
    r90Val != null && r90Val > 0 && r90Val <= max && r90Val !== prVal;
  const showTarget = target != null && target > 0 && target <= max;
  const prPercent = showPr ? (prVal / max) * 100 : 0;
  const r90Percent = showR90 ? (r90Val / max) * 100 : 0;
  const targetPercent = showTarget ? (target / max) * 100 : 0;

  return (
    <div className="relative pt-5 pb-6">
      <Slider
        value={[value]}
        min={0}
        max={max}
        step={5}
        aria-label={ariaLabel}
        onValueChange={onValueChange}
        onValueCommit={onValueCommit}
        className={`mt-2 ${className}`}
      />
      {/* The milestone itself. Tracks run 0-max, so without this notch there is
          nothing on the track showing where the goal actually sits. */}
      {showTarget && (
        <div
          className="pointer-events-none absolute top-0 flex flex-col items-center"
          style={{ left: `${targetPercent}%`, transform: "translateX(-50%)" }}
        >
          <span
            className={cn(
              "text-[10px] leading-none font-bold tabular-nums",
              achieved
                ? "text-green-600"
                : "text-amber-600 dark:text-amber-500",
            )}
          >
            {target}
          </span>
          <div
            className={cn(
              "mt-0.5 h-3 w-0.5",
              achieved ? "bg-emerald-500" : "bg-amber-500",
            )}
          />
        </div>
      )}
      {showPr && (
        <div
          className="pointer-events-none absolute bottom-0 flex flex-col items-center"
          style={{ left: `${prPercent}%`, transform: "translateX(-50%)" }}
        >
          <div className="bg-primary/40 h-3 w-px" />
          <span className="text-primary/60 text-[9px] leading-none font-medium">
            PR
          </span>
        </div>
      )}
      {showR90 && (
        <div
          className="pointer-events-none absolute bottom-0 flex flex-col items-center"
          style={{ left: `${r90Percent}%`, transform: "translateX(-50%)" }}
        >
          <div className="h-3 w-px bg-amber-500/40" />
          <span className="text-[9px] leading-none font-medium text-amber-600/60">
            90d
          </span>
        </div>
      )}
    </div>
  );
}

// Thor celebration: screen shake + lightning flash
const SHAKE_KEYFRAMES = `
@keyframes thor-shake {
  0%, 100% { transform: translate3d(0, 0, 0); }
  10% { transform: translate3d(-8px, 2px, 0); }
  20% { transform: translate3d(7px, -3px, 0); }
  30% { transform: translate3d(-6px, 4px, 0); }
  40% { transform: translate3d(5px, -2px, 0); }
  50% { transform: translate3d(-4px, 3px, 0); }
  60% { transform: translate3d(6px, -1px, 0); }
  70% { transform: translate3d(-3px, 2px, 0); }
  80% { transform: translate3d(4px, -2px, 0); }
  90% { transform: translate3d(-2px, 1px, 0); }
}
@keyframes lightning-flash {
  0% { opacity: 0; }
  5% { opacity: 0.9; }
  10% { opacity: 0; }
  15% { opacity: 0.6; }
  20% { opacity: 0; }
  100% { opacity: 0; }
}
`;

/**
 * Inner client component for the 200/300/400/500 Strength Club Calculator.
 */
function StrengthClubMain({ relatedArticles }) {
  const router = useRouter();
  const { toast } = useToast();
  const { isSuccess: isCopied, triggerSuccess: triggerCopied } =
    useTransientSuccess();
  const prefersReducedMotion = useReducedMotion();
  const { topLiftsByTypeAndReps, parsedData, dataSource } =
    useUserLiftingData();
  const storedFormula = useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
    initializeWithValue: false,
  });
  const e1rmFormula = storedFormula ?? "Brzycki";
  const [isShaking, setIsShaking] = useState(false);
  const [flashingCard, setFlashingCard] = useState(null);
  const prevValuesRef = useRef(null);
  const celebratedRef = useRef(new Set());
  const activeLiftTimeoutRef = useRef(null);
  const celebrationFrameRef = useRef(null);
  const hasAutoPopulatedRef = useRef(false);
  const hasExplicitQueryRef = useRef(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [activeLiftKey, setActiveLiftKey] = useState(null);
  const [recent90dCutoffDate] = useState(() => getLocalYmdDaysAgo(90));

  const [press, setPress, pressIsDefault, , pressIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.STRENGTH_CLUB_PRESS,
      115,
      false,
      null,
      (value) => Number.isFinite(value) && value >= 0 && value <= 400,
    );
  const [bench, setBench, benchIsDefault, , benchIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.STRENGTH_CLUB_BENCH,
      185,
      false,
      null,
      (value) => Number.isFinite(value) && value >= 0 && value <= 500,
    );
  const [squat, setSquat, squatIsDefault, , squatIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.STRENGTH_CLUB_SQUAT,
      255,
      false,
      null,
      (value) => Number.isFinite(value) && value >= 0 && value <= 700,
    );
  const [deadlift, setDeadlift, deadliftIsDefault, , deadliftIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.STRENGTH_CLUB_DEADLIFT,
      315,
      false,
      null,
      (value) => Number.isFinite(value) && value >= 0 && value <= 800,
    );

  // Detect valid shared values before authenticated PR auto-population can run.
  useEffect(() => {
    if (!router.isReady) return;
    hasExplicitQueryRef.current = MILESTONES.some(
      (milestone) =>
        parseQueryNumber(router.query[milestone.key], {
          min: 0,
          max: milestone.max,
        }) !== null,
    );
  }, [router.isReady, router.query]);

  const setters = useMemo(
    () => ({
      press: setPress,
      bench: setBench,
      squat: setSquat,
      deadlift: setDeadlift,
    }),
    [setBench, setDeadlift, setPress, setSquat],
  );
  const values = useMemo(
    () => ({ press, bench, squat, deadlift }),
    [press, bench, squat, deadlift],
  );
  const total = press + bench + squat + deadlift;
  const remaining = MILESTONES.filter((m) => values[m.key] < m.target);
  const allAchieved = remaining.length === 0;
  // True only when nothing came from the URL, localStorage, or a slider drag —
  // i.e. every number on screen is a starting placeholder we invented.
  const allValuesArePlaceholders =
    pressIsDefault && benchIsDefault && squatIsDefault && deadliftIsDefault;
  const strengthClubQuery = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, String(value)]),
      ),
    [values],
  );
  useCalculatorQuerySync({
    router,
    query: strengthClubQuery,
    isInitialized:
      pressIsInitialized &&
      benchIsInitialized &&
      squatIsInitialized &&
      deadliftIsInitialized,
    hasInteracted,
  });
  const prData = useMemo(() => {
    if (!topLiftsByTypeAndReps || dataSource === "demo") return null;

    const weights = {};
    const sources = {};

    for (const milestone of MILESTONES) {
      const result = findBestE1RM(
        milestone.liftType,
        topLiftsByTypeAndReps,
        e1rmFormula,
      );
      const bestWeight = result?.bestE1RMWeight;
      weights[milestone.key] = bestWeight
        ? clampLbToMax(toLb(bestWeight, result.unitType), milestone.max)
        : null;
      sources[milestone.key] =
        bestWeight && result.bestLift
          ? {
              reps: result.bestLift.reps,
              weight: result.bestLift.weight,
              unitType: result.bestLift.unitType || result.unitType,
              date: result.bestLift.date,
            }
          : null;
    }

    return Object.values(weights).some((value) => value != null)
      ? { weights, sources }
      : null;
  }, [e1rmFormula, dataSource, topLiftsByTypeAndReps]);
  const prWeightsLb = prData?.weights ?? null;
  const prSources = prData?.sources ?? null;
  const usingUserData = Boolean(prWeightsLb);
  const showPlaceholderHint = allValuesArePlaceholders && !usingUserData;

  useEffect(() => {
    if (
      hasExplicitQueryRef.current ||
      hasAutoPopulatedRef.current ||
      !prWeightsLb
    ) {
      return;
    }

    hasAutoPopulatedRef.current = true;

    for (const milestone of MILESTONES) {
      const nextValue = prWeightsLb[milestone.key];
      if (nextValue != null) {
        setters[milestone.key](nextValue);
      }
    }
  }, [prWeightsLb, setters]);

  const recent90dData = useMemo(() => {
    if (!prWeightsLb || !parsedData?.length || dataSource === "demo")
      return null;

    const best = {};
    const bestEntry = {};
    for (const milestone of MILESTONES) {
      const found = findBestE1RMInWindow(parsedData, milestone.liftType, {
        sinceDate: recent90dCutoffDate,
        e1rmFormula,
      });
      best[milestone.key] = toLb(found.bestE1RMWeight, found.unitType);
      bestEntry[milestone.key] = found.bestLift;
    }

    const weights = Object.fromEntries(
      MILESTONES.map((milestone) => [
        milestone.key,
        best[milestone.key] > 0
          ? clampLbToMax(best[milestone.key], milestone.max)
          : null,
      ]),
    );
    const sources = Object.fromEntries(
      MILESTONES.map((milestone) => {
        const entry = bestEntry[milestone.key];
        return [
          milestone.key,
          entry
            ? {
                reps: entry.reps,
                weight: entry.weight,
                unitType: entry.unitType,
                date: entry.date,
              }
            : null,
        ];
      }),
    );

    const hasDistinct = MILESTONES.some(
      (milestone) =>
        weights[milestone.key] != null &&
        weights[milestone.key] !== prWeightsLb?.[milestone.key],
    );

    return hasDistinct ? { weights, sources } : null;
  }, [e1rmFormula, dataSource, parsedData, prWeightsLb, recent90dCutoffDate]);
  const recent90dLb = recent90dData?.weights ?? null;
  const recent90dSources = recent90dData?.sources ?? null;

  // One line per card explaining where the number on screen came from: the set
  // it was estimated from, when it was lifted, and whether the user has since
  // dragged the slider away from it.
  const provenanceByKey = useMemo(() => {
    if (!prWeightsLb) return null;

    const formulaSuffix = (source) =>
      source.reps === 1 ? "" : `, ${e1rmFormula} e1RM`;

    return Object.fromEntries(
      MILESTONES.map((milestone) => {
        const value = values[milestone.key];
        const prVal = prWeightsLb[milestone.key];
        const prSource = prSources?.[milestone.key];
        const r90Val = recent90dLb?.[milestone.key];
        const r90Source = recent90dSources?.[milestone.key];

        if (prVal != null && value === prVal && prSource) {
          return [
            milestone.key,
            `Your best ever — ${formatSourceSet(prSource)}${formulaSuffix(prSource)}`,
          ];
        }
        if (r90Val != null && value === r90Val && r90Source) {
          return [
            milestone.key,
            `Your best in the last 90 days — ${formatSourceSet(r90Source)}${formulaSuffix(r90Source)}`,
          ];
        }
        if (prVal != null && prSource) {
          return [
            milestone.key,
            `A what-if — your best ever is ${prVal} lb, from ${formatSourceSet(prSource)}`,
          ];
        }
        return [milestone.key, null];
      }),
    );
  }, [
    e1rmFormula,
    prSources,
    prWeightsLb,
    recent90dLb,
    recent90dSources,
    values,
  ]);

  const handleResetToPRs = useCallback(() => {
    if (!prWeightsLb) return;
    setHasInteracted(true);
    for (const milestone of MILESTONES) {
      const nextValue = prWeightsLb[milestone.key];
      if (nextValue != null) {
        setters[milestone.key](nextValue);
      }
    }
  }, [prWeightsLb, setters]);

  const handleResetTo90d = useCallback(() => {
    if (!recent90dLb) return;
    setHasInteracted(true);
    for (const milestone of MILESTONES) {
      const nextValue = recent90dLb[milestone.key];
      if (nextValue != null) {
        setters[milestone.key](nextValue);
      }
    }
  }, [recent90dLb, setters]);

  const hasMovedFromPR =
    usingUserData &&
    prWeightsLb &&
    MILESTONES.some(
      (milestone) =>
        prWeightsLb[milestone.key] != null &&
        values[milestone.key] !== prWeightsLb[milestone.key],
    );

  const hasMovedFrom90d =
    usingUserData &&
    recent90dLb &&
    MILESTONES.some(
      (milestone) =>
        recent90dLb[milestone.key] != null &&
        values[milestone.key] !== recent90dLb[milestone.key],
    );

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (activeLiftTimeoutRef.current) {
        clearTimeout(activeLiftTimeoutRef.current);
      }
      if (celebrationFrameRef.current) {
        cancelAnimationFrame(celebrationFrameRef.current);
      }
    };
  }, []);

  const handleLiftValueChange = useCallback(
    (liftKey, setter) =>
      ([v]) => {
        setHasInteracted(true);
        const milestone = MILESTONES.find((item) => item.key === liftKey);
        const nextValue = milestone ? clampLbToMax(v, milestone.max) : v;
        const prVal = prWeightsLb?.[liftKey];
        const r90Val = recent90dLb?.[liftKey];

        if (prVal != null && Math.abs(nextValue - prVal) <= 5) {
          setter(prVal);
        } else if (r90Val != null && Math.abs(nextValue - r90Val) <= 5) {
          setter(r90Val);
        } else {
          setter(nextValue);
        }
        if (prefersReducedMotion) return;
        setActiveLiftKey(liftKey);
        if (activeLiftTimeoutRef.current) {
          clearTimeout(activeLiftTimeoutRef.current);
        }
        activeLiftTimeoutRef.current = setTimeout(() => {
          setActiveLiftKey(null);
        }, 120);
      },
    [prefersReducedMotion, prWeightsLb, recent90dLb],
  );

  const handleLiftValueCommit = useCallback(() => {
    if (activeLiftTimeoutRef.current) {
      clearTimeout(activeLiftTimeoutRef.current);
    }
    setActiveLiftKey(null);
  }, []);

  const triggerThorCelebration = useCallback((cardKey) => {
    // Screen shake
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 600);

    // Lightning flash on the achieved card
    setFlashingCard(cardKey);
    setTimeout(() => setFlashingCard(null), 400);

    // Mobile haptic
    if (navigator.vibrate) {
      navigator.vibrate([100, 30, 100, 30, 60]);
    }
  }, []);

  // Thor celebration when crossing a milestone threshold
  useEffect(() => {
    if (typeof window === "undefined" || prefersReducedMotion) return;

    if (prevValuesRef.current === null) {
      prevValuesRef.current = { ...values };
      // Mark already-achieved milestones so they don't trigger on first load
      MILESTONES.forEach((m) => {
        if (values[m.key] >= m.target) {
          celebratedRef.current.add(m.key);
        }
      });
      return;
    }

    const prev = prevValuesRef.current;
    prevValuesRef.current = { ...values };

    for (const m of MILESTONES) {
      const wasBelow = prev[m.key] < m.target;
      const nowAtOrAbove = values[m.key] >= m.target;
      if (wasBelow && nowAtOrAbove && !celebratedRef.current.has(m.key)) {
        celebratedRef.current.add(m.key);
        celebrationFrameRef.current = requestAnimationFrame(() => {
          triggerThorCelebration(m.key);
          celebrationFrameRef.current = null;
        });
        break; // One celebration at a time
      }
    }
  }, [
    press,
    bench,
    squat,
    deadlift,
    prefersReducedMotion,
    triggerThorCelebration,
    values,
  ]);

  const handleCopyResult = () => {
    const achieved = MILESTONES.filter((m) => values[m.key] >= m.target);
    const url = buildShareUrl(
      "/200-300-400-500-strength-club-calculator",
      values,
    );
    const lines = [
      allAchieved
        ? "I've conquered the 200/300/400/500 Strength Club!"
        : `I've hit ${achieved.length} of 4 milestones in the 200/300/400/500 Strength Club!`,
      "",
      ...MILESTONES.map(
        (m) =>
          `${values[m.key] >= m.target ? "\u2705" : "\u2b1c"} ${m.liftType}: ${values[m.key]} lbs (${toKgF(values[m.key])} kg) — target ${m.target} lbs`,
      ),
      "",
      `Total: ${total} lbs (${toKgF(total)} kg)`,
      "",
      "Strength Journeys",
      url,
    ];
    navigator.clipboard
      ?.writeText(lines.join("\n"))
      .then(() => {
        triggerCopied();
      })
      .catch(() => {
        toast({ variant: "destructive", title: "Could not copy to clipboard" });
      });
  };

  return (
    <PageContainer>
      <style dangerouslySetInnerHTML={{ __html: SHAKE_KEYFRAMES }} />

      <div
        style={
          isShaking ? { animation: "thor-shake 0.6s ease-in-out" } : undefined
        }
      >
        <PageHeader>
          <PageHeaderHeading icon={Mountain}>
            200/300/400/500 Strength Club
          </PageHeaderHeading>
          <PageHeaderDescription>
            The classic barbell milestones — a 200 lb press, 300 lb bench, 400
            lb squat, and 500 lb deadlift. Also known as the{" "}
            <strong>2/3/4/5 plate club</strong>. Track your progress toward each
            target below.
          </PageHeaderDescription>
          <PageHeaderRight>
            <div className="text-muted-foreground hidden gap-2 md:flex md:flex-col xl:flex-row">
              <Link
                prefetch={false}
                href="/1000lb-club-calculator"
                className="hover:bg-muted block rounded-lg border p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <h3 className="text-base font-semibold">1000lb Club</h3>
                <p className="text-sm">
                  Track your S/B/D total toward 1000 lbs.
                </p>
              </Link>
              <Link
                prefetch={false}
                href="/strength-levels"
                className="hover:bg-muted block rounded-lg border p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <h3 className="text-base font-semibold">Strength Levels</h3>
                <p className="text-sm">
                  Beginner-to-elite benchmarks per lift.
                </p>
              </Link>
            </div>
          </PageHeaderRight>
        </PageHeader>

        <Card className="pt-4">
          <CardContent className="pt-4">
            {showPlaceholderHint && (
              <div className="mb-4 rounded-lg border border-dashed p-3 text-sm">
                <span className="font-medium">
                  These are placeholder numbers, not your lifts.
                </span>{" "}
                <span className="text-muted-foreground">
                  Drag each slider to your best single — or your estimated
                  one-rep max — for that lift.
                </span>
              </div>
            )}
            <div className="grid gap-6 md:grid-cols-2">
              {MILESTONES.map((milestone, index) => (
                <MilestoneCard
                  key={milestone.key}
                  milestone={milestone}
                  value={values[milestone.key]}
                  setter={setters[milestone.key]}
                  index={index}
                  isFlashing={flashingCard === milestone.key}
                  isActive={activeLiftKey === milestone.key}
                  onValueChange={handleLiftValueChange}
                  onValueCommit={handleLiftValueCommit}
                  prefersReducedMotion={prefersReducedMotion}
                  prVal={prWeightsLb?.[milestone.key]}
                  r90Val={recent90dLb?.[milestone.key]}
                  provenance={provenanceByKey?.[milestone.key]}
                />
              ))}
            </div>

            {/* Combined total summary */}
            <div className="mt-6 rounded-lg border p-4 text-center">
              <div className="text-muted-foreground text-sm">
                Combined Total
              </div>
              <div className="text-3xl font-bold tabular-nums">
                {total} lbs{" "}
                <span className="text-muted-foreground text-lg font-normal">
                  ({toKgF(total)} kg)
                </span>
              </div>
              <div
                className={cn("mt-1 text-sm font-semibold", {
                  "text-green-600": allAchieved,
                  "text-amber-600 dark:text-amber-500": !allAchieved,
                })}
              >
                {allAchieved
                  ? "All four milestones achieved! You're in the 200/300/400/500 club!"
                  : `${MILESTONES.length - remaining.length} of 4 milestones achieved — still to go: ${remaining
                      .map(
                        (m) =>
                          `${m.liftType} (${m.target - values[m.key]} lbs)`,
                      )
                      .join(", ")}`}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {hasMovedFromPR && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={handleResetToPRs}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset to PRs
                  </Button>
                )}
                {hasMovedFrom90d && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={handleResetTo90d}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset to 90-day bests
                  </Button>
                )}
              </div>
            </div>

            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <MiniFeedbackWidget
                  prompt="Useful?"
                  contextId="strength_club_calculator"
                  page="/200-300-400-500-strength-club-calculator"
                  analyticsExtra={{ context: "strength_club_calculator_card" }}
                />
                <SharePreview
                  getCard={() => ({
                    title: "200 / 300 / 400 / 500 Club",
                    headline:
                      MILESTONES.filter((m) => values[m.key] >= m.target)
                        .length + " of 4",
                    subtitle: allAchieved
                      ? "Club member"
                      : "Milestones reached",
                    lifts: MILESTONES.map((m) => ({
                      name: m.liftType,
                      value: values[m.key] + " lb",
                      detail:
                        (values[m.key] >= m.target ? "Reached " : "Target ") +
                        m.target +
                        " lb",
                    })),
                  })}
                >
                  <ShareCopyButton
                    label="Copy my result"
                    successLabel="Copied"
                    isSuccess={isCopied}
                    onPressAnalytics={() =>
                      gaTrackShareCopy("strength_club", {
                        page: "/200-300-400-500-strength-club-calculator",
                      })
                    }
                    onClick={handleCopyResult}
                  />
                </SharePreview>
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-2 text-sm">
            <p>
              See your beginner-to-elite standards per lift at our{" "}
              <Link
                prefetch={false}
                href="/strength-levels"
                className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
              >
                Strength Levels
              </Link>
              . Explore:{" "}
              <Link
                prefetch={false}
                href={getLiftDetailUrl("Strict Press")}
                className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
              >
                Press
              </Link>
              {" · "}
              <Link
                prefetch={false}
                href={getLiftDetailUrl("Bench Press")}
                className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
              >
                Bench
              </Link>
              {" · "}
              <Link
                prefetch={false}
                href={getLiftDetailUrl("Back Squat")}
                className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
              >
                Squat
              </Link>
              {" · "}
              <Link
                prefetch={false}
                href={getLiftDetailUrl("Deadlift")}
                className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
              >
                Deadlift
              </Link>
            </p>
            <p className="text-muted-foreground text-xs">
              Plate diagrams use standard lb plates, even if you train in kg.
            </p>
          </CardFooter>
        </Card>

        <section className="mt-10">
          <h2 className="mb-4 text-xl font-semibold">
            Know your milestones. What&apos;s next?
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {WHATS_NEXT_FEATURES.map(
              ({ href, title, description, IconComponent }) => (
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
              ),
            )}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="mb-3 text-xl font-semibold">
            About the 200/300/400/500 milestones
          </h2>
          <div className="space-y-3 text-sm leading-relaxed">
            <p>
              The <strong>200/300/400/500</strong> targets represent iconic
              barbell strength milestones: a{" "}
              <strong>200 lb strict press</strong>,{" "}
              <strong>300 lb bench press</strong>,{" "}
              <strong>400 lb back squat</strong>, and{" "}
              <strong>500 lb deadlift</strong>. Together they total{" "}
              <strong>1,400 lbs</strong>.
            </p>
            <p>
              These numbers align roughly with the 2/3/4/5 plate-per-side
              loading pattern, making them easy to remember and deeply
              satisfying to achieve. Use the sliders above to see how close you
              are, then check your per-lift standards with our{" "}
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
        </section>

        <section className="mt-10">
          <h2 className="mb-4 text-xl font-semibold">FAQ</h2>
          <div className="space-y-4">
            {FAQ_ITEMS.map(({ question, answer, renderAnswer }) => (
              <article key={question} className="rounded-lg border p-4">
                <h3 className="text-base font-semibold">{question}</h3>
                <p className="text-muted-foreground mt-1 text-sm">
                  {renderAnswer || answer}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <GettingStartedCard />
        </section>

        <section className="mt-10">
          <p className="text-muted-foreground mb-4 text-sm">
            Learn more about strength standards, milestones, and training
            strategies in our articles below.
          </p>
          <RelatedArticles articles={relatedArticles} />
        </section>
      </div>
    </PageContainer>
  );
}

/**
 * Individual milestone card with slider, plate diagram, and gradient fill background.
 */
function MilestoneCard({
  milestone,
  value,
  setter,
  index,
  isFlashing,
  isActive,
  onValueChange,
  onValueCommit,
  prefersReducedMotion,
  prVal,
  r90Val,
  provenance,
}) {
  const { key, liftType, target, max } = milestone;
  const percent = Math.min(100, Math.round((value / target) * 100));
  const achieved = value >= target;

  // These milestone diagrams are intentionally always shown with lb plates.
  const breakdown = getStrengthClubPlateBreakdown(value);

  // Green gradient fill that rises from bottom based on progress
  const fillPercent = Math.min(100, (value / target) * 100);

  // The green border and glow are reserved for milestones actually hit. An
  // unfinished card keeps a dashed neutral border no matter how close it is,
  // so 93% never reads as done at a glance.
  const getBorderStyle = () => {
    if (achieved) {
      return {
        borderColor: "rgb(16 185 129)",
        boxShadow:
          "0 0 20px rgba(16, 185, 129, 0.4), 0 0 40px rgba(16, 185, 129, 0.15)",
      };
    }
    return {};
  };

  return (
    <motion.div
      className={cn("relative overflow-hidden rounded-lg border-2 p-4", {
        "border-muted-foreground/30 border-dashed": !achieved,
      })}
      style={getBorderStyle()}
      initial={prefersReducedMotion ? undefined : { opacity: 0, y: 20 }}
      animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      transition={{
        type: "spring",
        stiffness: 260,
        damping: 20,
        delay: 0.15 + index * 0.12,
      }}
    >
      {/* Progress fill background — amber while climbing, green once hit */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 transition-all duration-300"
        style={{
          height: `${fillPercent}%`,
          background: achieved
            ? "linear-gradient(to top, rgba(16, 185, 129, 0.18), rgba(52, 211, 153, 0.08))"
            : `linear-gradient(to top, rgba(245, 158, 11, ${0.03 + fillPercent * 0.0008}), transparent)`,
        }}
      />

      {/* Lightning flash overlay */}
      {isFlashing && (
        <div
          className="pointer-events-none absolute inset-0 z-10 bg-white"
          style={{ animation: "lightning-flash 0.4s ease-out forwards" }}
        />
      )}

      {/* Content */}
      <div className="relative z-[1]">
        {/* Header: target number + lift name + SVG */}
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href={getLiftDetailUrl(liftType)}
              className="flex-shrink-0"
              prefetch={false}
            >
              <MotionLiftArtworkImage
                src={getLiftArtwork(liftType)}
                alt={`${liftType} illustration`}
                className="h-20 w-20 origin-bottom object-contain sm:h-24 sm:w-24"
                animate={
                  prefersReducedMotion
                    ? undefined
                    : isActive
                      ? { scale: 1.1, y: -3 }
                      : { scale: 1, y: 0 }
                }
                transition={{
                  type: "spring",
                  stiffness: 360,
                  damping: 16,
                  mass: 0.6,
                }}
              />
            </Link>
            <div>
              <div className="flex items-baseline gap-1 text-4xl font-black tabular-nums sm:text-5xl">
                {target}
                <span className="text-muted-foreground text-sm font-semibold uppercase sm:text-base">
                  lb
                </span>
              </div>
              <Link
                prefetch={false}
                href={getLiftDetailUrl(liftType)}
                className="text-muted-foreground text-sm font-semibold underline decoration-dotted underline-offset-2 hover:text-blue-600"
              >
                {liftType}
              </Link>
            </div>
          </div>
          {achieved ? (
            <motion.div
              initial={{ scale: 0, rotate: -180 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 15 }}
            >
              <Trophy className="h-8 w-8 text-amber-500" />
            </motion.div>
          ) : (
            <CircleDashed
              className="text-muted-foreground/40 h-8 w-8"
              aria-hidden="true"
            />
          )}
        </div>

        {/* Plate diagram — exact loading, updates with slider */}
        <div className="mb-3">
          <PlateDiagram
            platesPerSide={breakdown.platesPerSide}
            barWeight={BAR_WEIGHT_LB}
            isMetric={STRENGTH_CLUB_DIAGRAM_IS_METRIC}
            hideLabels
            animationDelay={0.3 + index * 0.1}
            animationKey={`plates-${key}-${value}`}
          />
        </div>

        {/* Slider */}
        <div className="mb-2">
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-xl font-bold tabular-nums">
              {value} lbs{" "}
              <span className="text-muted-foreground text-sm font-normal">
                ({toKgF(value)} kg)
              </span>
            </span>
            <span
              className={cn("text-sm font-semibold tabular-nums", {
                "text-green-600": achieved,
                "text-amber-600 dark:text-amber-500": !achieved,
              })}
            >
              {percent}%
            </span>
          </div>
          <SliderWithMarkers
            value={value}
            max={max}
            target={target}
            achieved={achieved}
            ariaLabel={`${liftType} weight in pounds`}
            prVal={prVal}
            r90Val={r90Val}
            onValueChange={onValueChange(key, setter)}
            onValueCommit={onValueCommit}
            className={`${prefersReducedMotion ? "" : `thumb-spring thumb-spring-${index}`}`}
          />
        </div>

        {/* Where this number came from, for users with training data linked */}
        {provenance && (
          <p className="text-muted-foreground mb-2 text-xs">{provenance}</p>
        )}

        {/* Status badge — the plain-language verdict for this milestone */}
        <div
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-semibold",
            achieved
              ? "border-emerald-500/40 bg-emerald-500/10 text-green-700 dark:text-green-400"
              : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
          )}
        >
          {achieved ? (
            <Check className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
          ) : (
            <CircleDashed
              className="h-4 w-4 flex-shrink-0"
              aria-hidden="true"
            />
          )}
          {achieved
            ? `Milestone hit — ${value - target} lbs past`
            : `Not yet — ${target - value} lbs to go`}
        </div>
      </div>
    </motion.div>
  );
}
