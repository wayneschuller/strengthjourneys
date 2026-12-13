/**
 * 1000lb Club calculator page.
 * Keeps the page on the Pages Router and reuses the shared lifting-data import pipeline
 * so timeline previews can come from uploaded fitness-app exports without a separate flow.
 */
import { journey } from "@/lib/analytics/journey";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useMemo, useState, useEffect, useRef } from "react";
import { NextSeo } from "next-seo";
import { useSession } from "next-auth/react";
import { motion, useReducedMotion } from "motion/react";
import { RelatedArticles } from "@/components/articles/article-cards";
import { MiniFeedbackWidget } from "@/components/feedback";
import { ImportDataOwnershipPromo } from "@/components/import-data-ownership-promo";
import {
  getLocalYmdDaysAgo,
  getLongReadableDateString,
} from "@/lib/date-utils";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { cn } from "@/lib/utils";
import { MeetSetMedal } from "@/components/meet-set-medal";
import { GettingStartedCard } from "@/components/onboarding/instructions-cards";
import { useReadLocalStorage } from "usehooks-ts";
import { useToast } from "@/hooks/use-toast";
import { useStateFromQueryOrLocalStorage } from "@/hooks/use-state-from-query-or-localStorage";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import {
  PageContainer,
  PageHeader,
  PageHeaderHeading,
  PageHeaderDescription,
  PageHeaderRight,
} from "@/components/page-header";

import { useLiftColors } from "@/hooks/use-lift-colors";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import {
  Anvil,
  Trophy,
  LineChart,
  Calculator,
  BicepsFlexed,
  Bot,
  CircleDashed,
  FileUp,
  Loader2,
  RotateCcw,
} from "lucide-react";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ReferenceLine,
} from "recharts";

import { getRelatedArticles } from "@/lib/articles";
import { gaTrackShareCopy } from "@/lib/analytics/analytics";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import { PENDING_SHEET_ACTIONS } from "@/lib/sheet/pending-sheet-action";
import { ShareCopyButton } from "@/components/share-copy-button";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import {
  QUICK_ENTRY_FORMAT_ID,
  QuickLiftsSavePrompt,
} from "@/components/onboarding/quick-lifts-entry";
import { MobileResultPill } from "@/components/mobile-result-pill";
import { useTransientSuccess } from "@/hooks/use-transient-success";
import { ThousandDonut } from "@/components/thousand-club-donut";
import { getWeakestLiftHint } from "@/lib/thousand-club";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { findBestE1RM } from "@/lib/processing-utils";
import { findBestE1RMInWindow, sampleRollingBestE1RMs } from "@/lib/lift-bests";
import { LB_PER_KG, toLb } from "@/lib/weight-units";
import { getLiftDetailUrl } from "@/components/lift-type-indicator";
import { useCalculatorQuerySync } from "@/hooks/use-calculator-query-sync";
import { buildShareUrl, parseQueryNumber } from "@/lib/share-url";

import {
  getLiftArtwork,
  MotionLiftArtworkImage,
} from "@/components/lift-artwork";
const TARGET_TOTAL = 1000;
const CLUB_ENTRY_NOTE = "Estimated max entered on the 1000lb Club Calculator";
const roundTo5 = (v) => Math.round(v / 5) * 5;
const clampLb = (v) => Math.min(700, Math.max(0, roundTo5(v)));
const FAQ_ITEMS = [
  {
    question: "What is the 1000lb club?",
    answer:
      "The 1000lb club means your back squat, bench press, and deadlift combined total is at least 1000 pounds.",
  },
  {
    question: "Do kilos count for the 1000lb club?",
    answer:
      "Yes. This calculator accepts pounds for the sliders and also shows kilogram conversions so you can track progress in either unit.",
  },
  {
    question: "Does strict press count toward a 1000lb total?",
    answer:
      "Most versions of the challenge use only back squat, bench press, and deadlift. Strict press is a strong benchmark but usually not part of the 1000lb total.",
  },
  {
    question: "What does 'biggest opportunity' mean?",
    answer:
      "It is a simple balance check based on a rough squat-bench-deadlift split of 36% / 24% / 40% of your total. For a 1000lb total, that works out to about a 360lb squat, 240lb bench, and 400lb deadlift. For a 1200lb total, the same split would be about 432lb squat, 288lb bench, and 480lb deadlift. The calculator highlights the lift that is furthest below that rough balance point.",
  },
  {
    question: "What if my total is over 1000lb?",
    answer:
      "You are in the club. The calculator shows how far past 1000lb you are so you can set the next milestone.",
  },
  {
    question: "Does this mean I'm strong now? What's next?",
    answer:
      "Not really. It means you have graduated from beginner bragging rights and earned the right to start side-eyeing the 200/300/400/500 club. If you want the next milestone with a bit more swagger, that is probably the one you are actually thinking about.",
    renderAnswer: (
      <>
        Not really. It means you have graduated from beginner bragging rights
        and earned the right to start side-eyeing the{" "}
        <Link
          prefetch={false}
          href="/200-300-400-500-strength-club-calculator"
          className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
        >
          200/300/400/500 club
        </Link>
        . If you want the next milestone with a bit more swagger, that is
        probably the one you are actually thinking about.
      </>
    ),
  },
];

const WHATS_NEXT_FEATURES = [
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
    href: "/lift-explorer",
    title: "Lift Explorer",
    description:
      "Track your PRs, consistency, and heatmaps. See progress over time.",
    IconComponent: Trophy,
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
  const RELATED_ARTICLES_CATEGORY = "1000lb Club";
  const relatedArticles = getRelatedArticles(RELATED_ARTICLES_CATEGORY);

  return {
    props: {
      relatedArticles,
    },
  };
}

/**
 * 1000lb Club Calculator page. Renders SEO metadata and delegates rendering to ThousandPoundClubCalculatorMain.
 * @param {Object} props
 * @param {Array} props.relatedArticles - Articles related to the 1000lb Club topic.
 */
const DEFAULT_LIFTS_LB = { squat: 275, bench: 205, deadlift: 315 };

export default function ThousandPoundClubCalculator({ relatedArticles }) {
  // OG Meta Tags
  const canonicalURL =
    "https://www.strengthjourneys.xyz/1000lb-club-calculator";
  const description =
    "Free 1000lb Club Calculator — add your back squat, bench press, and deadlift to see if you've hit the 1000lb total. Instant results, works in lbs and kg. No login required.";
  const title =
    "1000lb Club Calculator: Free Tool for Lifters. No login required.";
  const keywords =
    "1000lb Club Calculator, Strength level, strength test, strength standards, powerlifting benchmarks, how strong am I, one-rep max (1RM), squat rating, bench press rating, deadlift rating, overhead press rating, strength comparison, bodyweight ratio, age-adjusted strength, gender-specific strength levels, beginner to elite lifter, strength training progress, fitness assessment tool, weightlifting goals, strength sports";
  const ogImageURL =
    "https://www.strengthjourneys.xyz/strength_journeys_1000lb_club_calculator_og.png";
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: "1000lb Club Calculator",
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
            name: "1000lb Club Calculator",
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
          title: "1000lb Club Calculator: are you in?",
          description:
            "Add up your squat, bench press and deadlift and see how close you are to a 1000 lb total. Works in lb and kg, no sign-in.",
          type: "website",
          images: [
            {
              url: ogImageURL,
              alt: "1000lb Club calculator totalling a squat, bench press and deadlift",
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
      {/* Keep the main component separate. I learned the hard way if it breaks server rendering you lose static metadata tags */}
      <ThousandPoundClubCalculatorMain relatedArticles={relatedArticles} />
    </>
  );
}

// Helpers: dual lb/kg display (1000lb club is lb-primary)
const KG_PER_LB = 1 / LB_PER_KG;
const SBD_KEYS = {
  "Back Squat": "squat",
  "Bench Press": "bench",
  Deadlift: "deadlift",
};

function buildE1RMSource(result) {
  const lift = result?.bestLift;
  return buildE1RMSourceFromLift(lift, result?.unitType);
}

function buildE1RMSourceFromLift(lift, fallbackUnitType = "lb") {
  if (!lift?.date || !lift?.reps || !lift?.weight) return null;

  return {
    date: lift.date,
    reps: lift.reps,
    weight: lift.weight,
    unitType: lift.unitType || fallbackUnitType,
  };
}

function formatE1RMSourceText(source) {
  const weight = Number(source.weight);
  const weightText = Number.isInteger(weight)
    ? String(weight)
    : weight.toFixed(1).replace(/\.0$/, "");
  const unitText = source.unitType === "lb" ? "lbs" : source.unitType;
  const dateText = getLongReadableDateString(source.date) ?? source.date;

  return `Based on your ${source.reps}@${weightText} ${unitText} set on ${dateText}`;
}

function SliderWithMarkers({
  liftType,
  value,
  prVal,
  r90Val,
  onValueChange,
  onValueCommit,
  className,
}) {
  const MAX = 700;
  const showPr = prVal != null && prVal > 0 && prVal <= MAX;
  const showR90 =
    r90Val != null && r90Val > 0 && r90Val <= MAX && r90Val !== prVal;
  const prPercent = showPr ? (prVal / MAX) * 100 : 0;
  const r90Percent = showR90 ? (r90Val / MAX) * 100 : 0;

  return (
    <div className={cn("relative", (showPr || showR90) && "pb-5")}>
      <Slider
        aria-label={`${liftType} in pounds`}
        rangeClassName="bg-[var(--lift-color)]"
        value={[value]}
        min={0}
        max={MAX}
        step={5}
        onValueChange={onValueChange}
        onValueCommit={onValueCommit}
        className={`h-9 ${className}`}
      />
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

/**
 * Inner client component for the 1000lb Club Calculator page. Provides squat/bench/deadlift sliders,
 * a donut progress chart, a confetti celebration when 1000lb is reached, and a shareable result.
 * @param {Object} props
 * @param {Array} props.relatedArticles - Articles to display in the related articles section.
 */
function ThousandPoundClubCalculatorMain({ relatedArticles }) {
  const { getColor } = useLiftColors();
  const router = useRouter();
  const { toast } = useToast();
  const { isSuccess: isCopied, triggerSuccess: triggerCopied } =
    useTransientSuccess();
  const prefersReducedMotion = useReducedMotion();
  const {
    topLiftsByTypeAndReps,
    parsedData,
    dataSource,
    hasLinkedSheet,
    importedFormatId,
    loadImportedEntries,
  } = useUserLiftingData();
  const { status: authStatus } = useSession();
  // Lifts typed in from memory fill the sliders, but they are the slider
  // values themselves: PR notches, log sources and resets need a real log.
  const typedInLifts = importedFormatId === QUICK_ENTRY_FORMAT_ID;
  const storedFormula = useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
    initializeWithValue: false,
  });
  const e1rmFormula = storedFormula ?? "Brzycki";

  const [squat, setSquat, , , squatIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.THOUSAND_SQUAT,
      DEFAULT_LIFTS_LB.squat,
      false,
      null,
      (value) => Number.isFinite(value) && value >= 0 && value <= 700,
      "squat",
    );
  const [bench, setBench, , , benchIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.THOUSAND_BENCH,
      DEFAULT_LIFTS_LB.bench,
      false,
      null,
      (value) => Number.isFinite(value) && value >= 0 && value <= 700,
      "bench",
    );
  const [deadlift, setDeadlift, , , deadliftIsInitialized] =
    useStateFromQueryOrLocalStorage(
      LOCAL_STORAGE_KEYS.THOUSAND_DEADLIFT,
      DEFAULT_LIFTS_LB.deadlift,
      false,
      null,
      (value) => Number.isFinite(value) && value >= 0 && value <= 700,
      "deadlift",
    );
  const [hasInteracted, setHasInteracted] = useState(false);
  const hasExplicitQueryRef = useRef(false);

  // Shared links use readable pound values. URL values override localStorage and
  // also prevent authenticated PR auto-population from replacing the shared set.
  useEffect(() => {
    if (!router.isReady) return;

    for (const key of ["squat", "bench", "deadlift"]) {
      const value = parseQueryNumber(router.query[key], { min: 0, max: 700 });
      if (value !== null) {
        hasExplicitQueryRef.current = true;
        break;
      }
    }
  }, [router.isReady, router.query]);
  const prevTotalRef = useRef(null);
  const hasCelebratedRef = useRef(false);
  const activeLiftTimeoutRef = useRef(null);
  const donutContainerRef = useRef(null);
  const [activeLiftKey, setActiveLiftKey] = useState(null);

  // PR auto-populate for authenticated users with real data
  const [usingUserData, setUsingUserData] = useState(false);
  const [prE1rmSources, setPrE1rmSources] = useState(null);
  const hasAutoPopulatedRef = useRef(false);
  const prWeightsLbRef = useRef(null);

  useEffect(() => {
    if (
      hasAutoPopulatedRef.current ||
      !topLiftsByTypeAndReps ||
      dataSource === "demo"
    )
      return;

    const sq = findBestE1RM("Back Squat", topLiftsByTypeAndReps, e1rmFormula);
    const bp = findBestE1RM("Bench Press", topLiftsByTypeAndReps, e1rmFormula);
    const dl = findBestE1RM("Deadlift", topLiftsByTypeAndReps, e1rmFormula);

    if (!sq.bestE1RMWeight && !bp.bestE1RMWeight && !dl.bestE1RMWeight) return;

    hasAutoPopulatedRef.current = true;

    const prSquat = sq.bestE1RMWeight
      ? clampLb(toLb(sq.bestE1RMWeight, sq.unitType))
      : null;
    const prBench = bp.bestE1RMWeight
      ? clampLb(toLb(bp.bestE1RMWeight, bp.unitType))
      : null;
    const prDeadlift = dl.bestE1RMWeight
      ? clampLb(toLb(dl.bestE1RMWeight, dl.unitType))
      : null;

    prWeightsLbRef.current = {
      squat: prSquat,
      bench: prBench,
      deadlift: prDeadlift,
    };
    setPrE1rmSources({
      squat: buildE1RMSource(sq),
      bench: buildE1RMSource(bp),
      deadlift: buildE1RMSource(dl),
    });

    // Incoming squat/bench/deadlift params already chose PR vs 90-day (or a
    // mix). Keep those numbers; still load markers so Reset to PRs/90d work.
    if (!hasExplicitQueryRef.current) {
      if (prSquat != null) setSquat(prSquat);
      if (prBench != null) setBench(prBench);
      if (prDeadlift != null) setDeadlift(prDeadlift);
    }
    setUsingUserData(true);
  }, [
    topLiftsByTypeAndReps,
    dataSource,
    e1rmFormula,
    setSquat,
    setBench,
    setDeadlift,
  ]);

  // Recent 90-day best E1RM per lift (in lbs, rounded to 5)
  const recent90dData = useMemo(() => {
    if (!usingUserData || !parsedData?.length || dataSource === "demo")
      return null;

    const sinceDate = getLocalYmdDaysAgo(90);
    const best = {};
    const sources = {};
    for (const [liftType, key] of Object.entries(SBD_KEYS)) {
      const found = findBestE1RMInWindow(parsedData, liftType, {
        sinceDate,
        e1rmFormula,
      });
      best[key] = toLb(found.bestE1RMWeight, found.unitType);
      sources[key] = buildE1RMSource(found);
    }

    const values = {
      squat: best.squat > 0 ? clampLb(best.squat) : null,
      bench: best.bench > 0 ? clampLb(best.bench) : null,
      deadlift: best.deadlift > 0 ? clampLb(best.deadlift) : null,
    };

    // Only return if at least one lift has recent data and differs from all-time PR
    const pr = prWeightsLbRef.current;
    if (!pr) return null;
    const hasDistinct = ["squat", "bench", "deadlift"].some(
      (k) => values[k] != null && values[k] !== pr[k],
    );
    return hasDistinct ? { values, sources } : null;
  }, [usingUserData, parsedData, dataSource, e1rmFormula]);
  const recent90dLb = recent90dData?.values;
  const recent90dE1rmSources = recent90dData?.sources;

  // Biggest opportunity hint for the main UI
  const biggestOpportunity = useMemo(() => {
    return getWeakestLiftHint(squat, bench, deadlift);
  }, [squat, bench, deadlift]);

  const handleResetToPRs = () => {
    const pr = prWeightsLbRef.current;
    if (!pr) return;
    setHasInteracted(true);
    if (pr.squat != null) setSquat(pr.squat);
    if (pr.bench != null) setBench(pr.bench);
    if (pr.deadlift != null) setDeadlift(pr.deadlift);
  };

  const handleResetTo90d = () => {
    if (!recent90dLb) return;
    setHasInteracted(true);
    if (recent90dLb.squat != null) setSquat(recent90dLb.squat);
    if (recent90dLb.bench != null) setBench(recent90dLb.bench);
    if (recent90dLb.deadlift != null) setDeadlift(recent90dLb.deadlift);
  };

  const showLogMarkers = usingUserData && !typedInLifts;
  const hasMovedFromPR =
    showLogMarkers &&
    prWeightsLbRef.current &&
    ((prWeightsLbRef.current.squat != null &&
      squat !== prWeightsLbRef.current.squat) ||
      (prWeightsLbRef.current.bench != null &&
        bench !== prWeightsLbRef.current.bench) ||
      (prWeightsLbRef.current.deadlift != null &&
        deadlift !== prWeightsLbRef.current.deadlift));

  const hasMovedFrom90d =
    showLogMarkers &&
    recent90dLb &&
    ((recent90dLb.squat != null && squat !== recent90dLb.squat) ||
      (recent90dLb.bench != null && bench !== recent90dLb.bench) ||
      (recent90dLb.deadlift != null && deadlift !== recent90dLb.deadlift));

  const visibleE1rmSources = useMemo(() => {
    if (!showLogMarkers) return null;

    const valuesByKey = { squat, bench, deadlift };
    const sources = {};

    for (const key of ["squat", "bench", "deadlift"]) {
      if (
        recent90dLb?.[key] != null &&
        recent90dLb[key] !== prWeightsLbRef.current?.[key] &&
        valuesByKey[key] === recent90dLb[key]
      ) {
        sources[key] = recent90dE1rmSources?.[key] || null;
      } else if (
        prWeightsLbRef.current?.[key] != null &&
        valuesByKey[key] === prWeightsLbRef.current[key]
      ) {
        sources[key] = prE1rmSources?.[key] || null;
      } else {
        sources[key] = null;
      }
    }

    return sources;
  }, [
    showLogMarkers,
    squat,
    bench,
    deadlift,
    recent90dLb,
    recent90dE1rmSources,
    prE1rmSources,
  ]);

  // Rolling 90-day SBD total timeline
  const totalTimeline = useMemo(() => {
    if (!usingUserData || !parsedData?.length || dataSource === "demo")
      return null;

    const samples = sampleRollingBestE1RMs(parsedData, Object.keys(SBD_KEYS), {
      e1rmFormula,
    });

    const points = [];
    for (const { date, bests } of samples) {
      // The total only means something once all three lifts are in the window
      if (Object.keys(SBD_KEYS).some((liftType) => !bests[liftType])) continue;

      const point = { date, timestamp: new Date(date).getTime(), total: 0 };
      for (const [liftType, key] of Object.entries(SBD_KEYS)) {
        const best = bests[liftType];
        point[key] = Math.round(toLb(best.bestE1RMWeight, best.unitType));
        point.total += point[key];
      }
      points.push(point);
    }

    return points.length >= 2 ? points : null;
  }, [usingUserData, parsedData, dataSource, e1rmFormula]);

  const lifts = [
    {
      key: "squat",
      liftType: "Back Squat",
      value: squat,
      set: setSquat,
    },
    {
      key: "bench",
      liftType: "Bench Press",
      value: bench,
      set: setBench,
    },
    {
      key: "deadlift",
      liftType: "Deadlift",
      value: deadlift,
      set: setDeadlift,
    },
  ];
  const total = squat + bench + deadlift;
  const inClub = total >= 1000;
  const thousandClubQuery = useMemo(
    () => ({
      squat: String(squat),
      bench: String(bench),
      deadlift: String(deadlift),
    }),
    [bench, deadlift, squat],
  );
  useCalculatorQuerySync({
    router,
    query: thousandClubQuery,
    isInitialized:
      squatIsInitialized && benchIsInitialized && deadliftIsInitialized,
    hasInteracted,
  });

  const toKgF = (n) => (Number(n) * KG_PER_LB).toFixed(1);

  // The starting 275/205/315 is an example, not the athlete. Only give a
  // verdict once the numbers are theirs: moved, saved here before, named in
  // a shared link, or read from their own data.
  const queryNamesLifts =
    router.isReady &&
    ["squat", "bench", "deadlift"].some(
      (key) =>
        parseQueryNumber(router.query[key], { min: 0, max: 700 }) !== null,
    );
  const liftsAreTheirs =
    usingUserData ||
    hasInteracted ||
    queryNamesLifts ||
    (squatIsInitialized &&
      benchIsInitialized &&
      deadliftIsInitialized &&
      !(
        squat === DEFAULT_LIFTS_LB.squat &&
        bench === DEFAULT_LIFTS_LB.bench &&
        deadlift === DEFAULT_LIFTS_LB.deadlift
      ));
  const verdictRef = useRef(null);

  // Only replace previews created by this calculator. Other quick entries
  // can include different lifts, units and rep counts.
  const clubPreview =
    typedInLifts &&
    parsedData?.length > 0 &&
    parsedData.every((entry) => entry.notes === CLUB_ENTRY_NOTE);
  const saveLifts = lifts.filter(({ value }) => value > 0);
  const prepareClubPreview = () => {
    journey("save", "lift_preview");
    const date = getLocalYmdDaysAgo(0);
    loadImportedEntries(
      saveLifts.map(({ liftType, value }) => ({
        date,
        liftType,
        reps: 1,
        weight: value,
        unitType: "lb",
        notes: CLUB_ENTRY_NOTE,
      })),
      {
        formatId: QUICK_ENTRY_FORMAT_ID,
        formatName: "Lifts entered from memory",
      },
    );
  };
  const awayLbs = Math.max(0, 1000 - total);
  const pastLbs = Math.max(0, total - 1000);
  const liftRotationByKey = { squat: -4, bench: 3, deadlift: -3 };

  // Celebration when crossing 1000 (client-only, one-time per direction)
  useEffect(() => {
    return () => {
      if (activeLiftTimeoutRef.current) {
        clearTimeout(activeLiftTimeoutRef.current);
      }
    };
  }, []);

  const handleLiftValueChange =
    (liftKey, setter) =>
    ([v]) => {
      journey(liftKey);
      setHasInteracted(true);
      const prVal = typedInLifts ? null : prWeightsLbRef.current?.[liftKey];
      const r90Val = typedInLifts ? null : recent90dLb?.[liftKey];
      // Snap to whichever marker is closest within 1 step
      if (prVal != null && Math.abs(v - prVal) <= 5) {
        setter(prVal);
      } else if (r90Val != null && Math.abs(v - r90Val) <= 5) {
        setter(r90Val);
      } else {
        setter(v);
      }
      if (prefersReducedMotion) return;
      setActiveLiftKey(liftKey);
      if (activeLiftTimeoutRef.current) {
        clearTimeout(activeLiftTimeoutRef.current);
      }
      activeLiftTimeoutRef.current = setTimeout(() => {
        setActiveLiftKey(null);
      }, 120);
    };

  const handleLiftValueCommit = () => {
    if (activeLiftTimeoutRef.current) {
      clearTimeout(activeLiftTimeoutRef.current);
    }
    setActiveLiftKey(null);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (prevTotalRef.current === null) {
      prevTotalRef.current = total;
      return;
    }
    const wasInClub = prevTotalRef.current >= 1000;
    const nowInClub = total >= 1000;
    prevTotalRef.current = total;
    if (!wasInClub && nowInClub) {
      hasCelebratedRef.current = true;
      const donutRect = donutContainerRef.current?.getBoundingClientRect();
      const x = donutRect
        ? Math.min(
            1,
            Math.max(
              0,
              (donutRect.left + donutRect.width / 2) / window.innerWidth,
            ),
          )
        : 0.5;
      const y = donutRect
        ? Math.min(
            1,
            Math.max(
              0,
              (donutRect.top + donutRect.height / 2) / window.innerHeight,
            ),
          )
        : 0.7;
      import("canvas-confetti").then((confetti) => {
        confetti.default({
          particleCount: 80,
          spread: 60,
          origin: { x, y },
        });
      });
    }
  }, [total]);

  const handleCopyResult = () => {
    const percent = Math.min(100, Math.round((total / 1000) * 100));
    const url = buildShareUrl("/1000lb-club-calculator", thousandClubQuery);
    const lines = [
      inClub
        ? "I'm in the 1000 lb club!"
        : `I'm at ${percent}% of the 1000 lb club, ${awayLbs} lb to go!`,
      "",
      `Back Squat: ${squat} lb (${toKgF(squat)} kg)`,
      `Bench Press: ${bench} lb (${toKgF(bench)} kg)`,
      `Deadlift: ${deadlift} lb (${toKgF(deadlift)} kg)`,
      "",
      `Total: ${total} lb (${toKgF(total)} kg)`,
      inClub ? `${pastLbs} lb past 1000!` : "",
      "",
      "Strength Journeys",
      url,
    ].filter(Boolean);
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
      <PageHeader>
        <PageHeaderHeading icon={Anvil}>
          1000lb Club Calculator
        </PageHeaderHeading>
        <PageHeaderDescription className="hidden md:block">
          Add your squat, bench press, and deadlift to see whether your total
          reaches the 1000lb Club milestone.
        </PageHeaderDescription>
        <PageHeaderRight>
          <div className="text-muted-foreground hidden gap-2 md:flex md:flex-col xl:flex-row">
            <Link
              prefetch={false}
              href="/how-strong-am-i"
              className="hover:bg-muted block rounded-lg border p-4 shadow-sm transition-shadow hover:shadow-md"
            >
              <h3 className="text-base font-semibold">How Strong Am I?</h3>
              <p className="text-sm">
                See your percentile rank across lifter groups.
              </p>
            </Link>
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
          </div>
        </PageHeaderRight>
      </PageHeader>

      <Card className="rounded-2xl">
        <CardContent className="p-3 sm:p-6">
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px] xl:gap-8">
            <div className="space-y-3">
              {lifts.map(({ key, liftType, value, set }, index) => (
                <motion.div
                  key={key}
                  style={{ "--lift-color": getColor(liftType) }}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-xl border border-l-4 border-l-[var(--lift-color)] bg-linear-to-r from-[color-mix(in_srgb,var(--lift-color)_7%,transparent)] to-transparent px-4 py-2 transition-shadow focus-within:shadow-md sm:gap-x-5 sm:py-3"
                  initial={
                    prefersReducedMotion ? undefined : { opacity: 0, x: -20 }
                  }
                  animate={
                    prefersReducedMotion ? undefined : { opacity: 1, x: 0 }
                  }
                  transition={{
                    type: "spring",
                    stiffness: 260,
                    damping: 20,
                    delay: 0.15 + index * 0.15,
                  }}
                >
                  <Link
                    prefetch={false}
                    href={getLiftDetailUrl(liftType)}
                    className="sm:row-span-2"
                    tabIndex={-1}
                    aria-hidden
                  >
                    <MotionLiftArtworkImage
                      src={getLiftArtwork(liftType)}
                      alt={`${liftType} exercise illustration`}
                      className="size-20 origin-bottom object-contain sm:size-28 xl:size-32"
                      animate={
                        prefersReducedMotion
                          ? undefined
                          : activeLiftKey === key
                            ? {
                                scale: 1.1,
                                y: -5,
                                rotate: liftRotationByKey[key] || 0,
                              }
                            : { scale: 1, y: 0, rotate: 0 }
                      }
                      transition={{
                        type: "spring",
                        stiffness: 360,
                        damping: 16,
                        mass: 0.6,
                      }}
                    />
                  </Link>
                  <div className="flex flex-wrap items-center justify-between gap-x-2">
                    <Link
                      prefetch={false}
                      href={getLiftDetailUrl(liftType)}
                      className="font-semibold tracking-tight hover:underline sm:text-lg"
                    >
                      {liftType}
                    </Link>
                    <div className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
                      <span className="text-2xl font-bold tracking-tight">
                        {value} <span className="text-base">lb</span>
                      </span>
                      <span className="text-muted-foreground text-sm">
                        {toKgF(value)} kg
                      </span>
                    </div>
                  </div>
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <SliderWithMarkers
                      liftType={liftType}
                      value={value}
                      prVal={
                        showLogMarkers ? prWeightsLbRef.current?.[key] : null
                      }
                      r90Val={showLogMarkers ? recent90dLb?.[key] : null}
                      onValueChange={handleLiftValueChange(key, set)}
                      onValueCommit={handleLiftValueCommit}
                      className={
                        prefersReducedMotion
                          ? ""
                          : `thumb-spring thumb-spring-${index}`
                      }
                    />
                    <p
                      className={cn(
                        "text-muted-foreground mt-1 min-h-4 text-xs",
                        !visibleE1rmSources?.[key] && "invisible",
                      )}
                    >
                      {visibleE1rmSources?.[key] ? (
                        <>
                          <Link
                            prefetch={false}
                            href={`/log?date=${visibleE1rmSources[key].date}`}
                            className="hover:text-foreground underline decoration-dotted underline-offset-2"
                          >
                            {formatE1RMSourceText(visibleE1rmSources[key])}.
                          </Link>
                          <MeetSetMedal
                            date={visibleE1rmSources[key].date}
                            size={12}
                            className="ml-1 -translate-y-px"
                          />
                        </>
                      ) : (
                        "Source set reserved"
                      )}
                    </p>
                  </div>
                </motion.div>
              ))}

              <div className="bg-muted/25 rounded-xl border p-4">
                <motion.div
                  className="flex flex-wrap items-center gap-3"
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : activeLiftKey
                        ? { scale: 1.025, y: -1 }
                        : { scale: 1, y: 0 }
                  }
                  transition={{
                    type: "spring",
                    stiffness: 320,
                    damping: 22,
                    mass: 0.7,
                  }}
                >
                  <span className="text-3xl font-bold tabular-nums">
                    Total: {total} lb
                    <span className="text-muted-foreground ml-2 text-base font-medium">
                      {toKgF(total)} kg
                    </span>
                  </span>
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
                </motion.div>

                <div
                  className="bg-muted my-3 flex h-3 overflow-hidden rounded-full"
                  aria-hidden="true"
                >
                  {lifts.map(({ liftType, value }) => (
                    <span
                      key={liftType}
                      className="h-full"
                      style={{
                        width: `${(100 * value) / Math.max(TARGET_TOTAL, total)}%`,
                        backgroundColor: getColor(liftType),
                      }}
                    />
                  ))}
                </div>
                <div
                  ref={verdictRef}
                  className={cn("text-base font-semibold", {
                    "text-green-600": inClub && liftsAreTheirs,
                    "text-muted-foreground": !inClub || !liftsAreTheirs,
                  })}
                >
                  {!liftsAreTheirs
                    ? "Move the sliders to your lifts to see how close you are."
                    : inClub
                      ? pastLbs === 0
                        ? "Exactly 1,000 lb. Welcome to the club!"
                        : `You\u2019re in the 1000lb Club! You\u2019re ${pastLbs} lb (${toKgF(pastLbs)} kg) past 1000.`
                      : `You\u2019re ${awayLbs} lb (${toKgF(awayLbs)} kg) away from the 1000lb Club.`}
                  {liftsAreTheirs && !inClub && biggestOpportunity && (
                    <span className="text-foreground/90">
                      {" "}
                      Biggest opportunity: Add ~{biggestOpportunity.gapLbs} lb
                      to your {biggestOpportunity.lift.toLowerCase()}.
                    </span>
                  )}
                </div>
              </div>

              {typedInLifts && !clubPreview ? (
                <QuickLiftsSavePrompt
                  cta="1000lb_lifts_saved"
                  showOriginalEntries
                />
              ) : (
                (clubPreview ||
                  (authStatus === "unauthenticated" &&
                    dataSource === "demo" &&
                    liftsAreTheirs &&
                    !usingUserData)) &&
                saveLifts.length > 0 && (
                  <div className="bg-muted/20 space-y-3 rounded-xl border p-4">
                    <div>
                      <h3 className="font-semibold">
                        Save today’s estimated maxes
                      </h3>
                      <p className="text-muted-foreground text-sm">
                        Adjust the sliders above to change these weights.
                      </p>
                    </div>
                    <dl className="space-y-1 text-sm">
                      {saveLifts.map(({ liftType, value }) => (
                        <div
                          key={liftType}
                          className="flex items-center justify-between gap-2"
                        >
                          <dt className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="size-2.5 rounded-full"
                              style={{ backgroundColor: getColor(liftType) }}
                            />
                            {liftType}
                          </dt>
                          <dd className="font-semibold tabular-nums">
                            {value} lb
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {authStatus === "unauthenticated" ? (
                      <>
                        <p className="text-muted-foreground text-sm">
                          Sign in and allow Strength Journeys to create a free
                          training log in your Google Drive.
                        </p>
                        <GoogleSignInButton
                          cta="1000lb_lifts_saved"
                          className="min-h-11 w-full"
                          onClick={prepareClubPreview}
                        >
                          Continue with Google
                        </GoogleSignInButton>
                      </>
                    ) : (
                      authStatus === "authenticated" && (
                        <Button
                          className="min-h-11 w-full"
                          onClick={() => {
                            prepareClubPreview();
                            openSheetSetupDialog("bootstrap", {
                              action:
                                PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT,
                            });
                          }}
                        >
                          Set up my training log
                        </Button>
                      )
                    )}
                  </div>
                )
              )}
            </div>
            <div className="xl:self-center">
              <ThousandDonut
                total={total}
                containerRef={donutContainerRef}
                isAdjusting={Boolean(activeLiftKey)}
                prefersReducedMotion={prefersReducedMotion}
              />
            </div>
          </div>
          <div className="mt-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <MiniFeedbackWidget
                prompt="Useful?"
                contextId="thousand_lb_club_calculator"
                page="/1000lb-club-calculator"
                analyticsExtra={{ context: "1000lb_club_calculator_card" }}
              />
              <ShareCopyButton
                label="Copy my result"
                successLabel="Copied"
                isSuccess={isCopied}
                onPressAnalytics={() =>
                  gaTrackShareCopy("1000lb_club", {
                    page: "/1000lb-club-calculator",
                  })
                }
                onClick={handleCopyResult}
              />
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col gap-2 text-sm">
          <p>
            To see your beginner-to-elite standards per lift, see our{" "}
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
              href={getLiftDetailUrl("Back Squat")}
              className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
            >
              Squat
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
              href={getLiftDetailUrl("Deadlift")}
              className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
            >
              Deadlift
            </Link>
            {" · "}
            <Link
              prefetch={false}
              href={getLiftDetailUrl("Strict Press")}
              className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
            >
              Strict Press
            </Link>
          </p>
        </CardFooter>
      </Card>

      <MobileResultPill
        watchRef={verdictRef}
        show={liftsAreTheirs}
        ariaLabel={`Total ${total} lb. ${inClub ? "In the 1000lb Club" : `${awayLbs} lb to go`}. Show the result.`}
      >
        <span>
          Total <strong className="text-base tabular-nums">{total} lb</strong>
        </span>
        <span
          className={cn(
            "min-w-0 truncate text-xs",
            inClub ? "font-semibold text-green-600" : "text-muted-foreground",
          )}
        >
          {inClub ? "In the club" : `${awayLbs} lb to go`}
        </span>
      </MobileResultPill>

      {totalTimeline ? (
        <TotalTimelineChart
          data={totalTimeline}
          target={TARGET_TOTAL}
          showSavePrompt={
            dataSource === "import" && !typedInLifts && !hasLinkedSheet
          }
        />
      ) : dataSource === "demo" || dataSource === "none" ? (
        <TotalTimelineCtaCard />
      ) : null}

      <section className="mt-10">
        <h2 className="mb-4 text-xl font-semibold">
          You know your total. What&apos;s next?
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
          How the 1000lb Club calculator works
        </h2>
        <div className="space-y-3 text-sm leading-relaxed">
          <p>
            The formula is simple:{" "}
            <strong>Back Squat + Bench Press + Deadlift</strong>. If your total
            is at least <strong>{TARGET_TOTAL} lbs</strong>, you&apos;re in the
            1000lb club.
          </p>
          <p>
            Use the sliders to estimate your current total, then compare your
            progress with our{" "}
            <Link
              prefetch={false}
              href="/strength-levels"
              className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
            >
              Strength Levels
            </Link>{" "}
            and project training loads with the{" "}
            <Link
              prefetch={false}
              href="/calculator"
              className="text-blue-600 underline visited:text-purple-600 hover:text-blue-800"
            >
              E1RM Calculator
            </Link>
            .
          </p>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-xl font-semibold">
          Sample paths to the 1000lb Club
        </h2>
        <p className="text-muted-foreground mb-4 text-sm leading-relaxed">
          There is no single path to a 1000&nbsp;lb total. Your build, training
          history, and leverages all shape where your numbers land. Here are
          three common lifter archetypes that each hit 1000&nbsp;lbs in
          different ways.
        </p>

        <div className="grid gap-4 sm:grid-cols-3">
          {/* Squat-dominant */}
          <div className="rounded-lg border p-4">
            <h3 className="mb-2 text-sm font-semibold">
              🦵 The Squat Specialist
            </h3>
            <p className="text-muted-foreground mb-3 text-xs">
              Thick quads, strong back, loves time in the hole. Squat day is the
              best day.
            </p>
            <table className="w-full text-sm">
              <tbody>
                <tr className="border-b">
                  <td className="py-1">Back Squat</td>
                  <td className="py-1 text-right font-semibold">405 lbs</td>
                </tr>
                <tr className="border-b">
                  <td className="py-1">Bench Press</td>
                  <td className="py-1 text-right">245 lbs</td>
                </tr>
                <tr className="border-b">
                  <td className="py-1">Deadlift</td>
                  <td className="py-1 text-right">350 lbs</td>
                </tr>
                <tr>
                  <td className="py-1 font-semibold">Total</td>
                  <td className="py-1 text-right font-bold text-green-500">
                    1000 lbs
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Deadlift-dominant */}
          <div className="rounded-lg border p-4">
            <h3 className="mb-2 text-sm font-semibold">
              🏗️ The Deadlift Machine
            </h3>
            <p className="text-muted-foreground mb-3 text-xs">
              Long arms, iron grip, built to pull. The bar always leaves the
              floor.
            </p>
            <table className="w-full text-sm">
              <tbody>
                <tr className="border-b">
                  <td className="py-1">Back Squat</td>
                  <td className="py-1 text-right">315 lbs</td>
                </tr>
                <tr className="border-b">
                  <td className="py-1">Bench Press</td>
                  <td className="py-1 text-right">225 lbs</td>
                </tr>
                <tr className="border-b">
                  <td className="py-1">Deadlift</td>
                  <td className="py-1 text-right font-semibold">460 lbs</td>
                </tr>
                <tr>
                  <td className="py-1 font-semibold">Total</td>
                  <td className="py-1 text-right font-bold text-green-500">
                    1000 lbs
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Bench-light / T-Rex */}
          <div className="rounded-lg border p-4">
            <h3 className="mb-2 text-sm font-semibold">🦖 The T-Rex</h3>
            <p className="text-muted-foreground mb-3 text-xs">
              Big squat, big pull, tiny arms. Bench day is a rest day in
              disguise.
            </p>
            <table className="w-full text-sm">
              <tbody>
                <tr className="border-b">
                  <td className="py-1">Back Squat</td>
                  <td className="py-1 text-right font-semibold">385 lbs</td>
                </tr>
                <tr className="border-b">
                  <td className="py-1">Bench Press</td>
                  <td className="py-1 text-right">185 lbs</td>
                </tr>
                <tr className="border-b">
                  <td className="py-1">Deadlift</td>
                  <td className="py-1 text-right font-semibold">430 lbs</td>
                </tr>
                <tr>
                  <td className="py-1 font-semibold">Total</td>
                  <td className="py-1 text-right font-bold text-green-500">
                    1000 lbs
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <ImportDataOwnershipPromo
        className="mt-10"
        title="Bring every old total into one lifting archive."
        description="Your 1000lb total probably was not built in one app. Import Hevy, Strong, Wodify, BTWB, or spreadsheet exports, merge them into one Google Sheet you own, and let Strength Journeys find the PRs and timelines that got you here."
      />

      <section className="mt-10">
        <h2 className="mb-4 text-xl font-semibold">1000lb Club FAQ</h2>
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
          Learn more: what the 1000lb club is, why it matters, and how to get
          there—see our articles below.
        </p>
        <RelatedArticles articles={relatedArticles} />
      </section>
    </PageContainer>
  );
}

function TimelineTooltipContent({ active, payload, label }) {
  if (!active || !payload?.[0]) return null;
  const d = payload[0].payload;
  const above = d.total >= TARGET_TOTAL;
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
        {above ? " \u2714" : ` \u2014 ${TARGET_TOTAL - d.total} lbs to go`}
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

function TotalTimelineChart({ data, target, showSavePrompt = false }) {
  if (!data || data.length < 2) return null;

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

  const everCrossed = data.some((d) => d.total >= target);
  const latestAbove = data[data.length - 1].total >= target;

  return (
    <Card className="mt-6">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Trophy className="h-5 w-5" />
          Your SBD Total Over Time
        </CardTitle>
        <CardDescription>
          Rolling 90-day best E1RM total (squat + bench + deadlift).
          {everCrossed && latestAbove && " You\u2019re in the club."}
          {everCrossed && !latestAbove && " You\u2019ve crossed 1000 before."}
          {!everCrossed && ` ${target - data[data.length - 1].total} lb to go.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-[220px] w-full sm:h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={segmentedData}
              margin={{ top: 8, right: 40, bottom: 0, left: -12 }}
            >
              <defs>
                <linearGradient
                  id="timeline-fill-above"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset={0} stopColor="#10B981" stopOpacity={0.24} />
                  <stop offset={1} stopColor="#10B981" stopOpacity={0.06} />
                </linearGradient>
                <linearGradient
                  id="timeline-fill-below"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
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
              <RechartsTooltip content={<TimelineTooltipContent />} />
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
        </div>
        {showSavePrompt ? <TotalTimelineSavePromptInline /> : null}
      </CardContent>
    </Card>
  );
}

function TotalTimelineCtaCard() {
  const { toast } = useToast();
  const { importFile } = useUserLiftingData();
  const fileInputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState(null);

  const handleFile = async (file) => {
    if (!file) return;
    journey("file");

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!["csv", "txt", "xls", "xlsx"].includes(ext)) {
      journey("invalid_file");
      setImportError(
        "Unsupported file type. Use a .csv, .xls, or .xlsx export.",
      );
      return;
    }

    setImporting(true);
    setImportError(null);

    try {
      const { count, formatName } = await importFile(file);
      toast({
        title: "Data loaded",
        description: `Parsed ${count} entries from ${formatName}. Your chart is ready below.`,
      });
    } catch (err) {
      journey("import_error");
      setImportError(err.message || "Could not parse that export.");
    } finally {
      setImporting(false);
    }
  };

  const handleDrop = async (event) => {
    event.preventDefault();
    setDragOver(false);
    await handleFile(event.dataTransfer?.files?.[0]);
  };

  const handleBrowseClick = () => {
    if (importing) return;
    journey("picker");
    fileInputRef.current?.click();
  };

  return (
    <Card className="mt-6 overflow-hidden">
      <CardHeader className="pb-2">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Trophy className="h-5 w-5" />
            Drop in your data to unlock your 1000lb club chart
          </CardTitle>
          <CardDescription>
            Drag in your workout data from Hevy, Strong, Wodify, BTWB, or
            TurnKey. We&apos;ll parse it in your browser and turn it into your
            1000lb club chart.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] lg:items-stretch">
          <div
            role="button"
            tabIndex={0}
            data-journey="import"
            data-placement="dropzone"
            onClick={handleBrowseClick}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                handleBrowseClick();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={cn(
              "from-muted/20 via-background to-muted/30 flex h-full flex-col justify-between rounded-xl border border-dashed bg-gradient-to-br p-4 text-left transition-colors sm:p-5",
              dragOver && "border-primary bg-primary/5",
              importing && "cursor-wait opacity-80",
              !importing && "hover:border-primary/60 cursor-pointer",
            )}
            aria-label="Upload workout export file"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.xls,.xlsx"
              className="hidden"
              onChange={(event) => {
                handleFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />

            <div className="space-y-4">
              <div className="bg-primary/10 text-primary flex h-11 w-11 items-center justify-center rounded-full border">
                {importing ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <FileUp className="h-5 w-5" />
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold sm:text-base">
                  {importing ? "Parsing your data..." : "Add your workout data"}
                </p>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Drop in a Hevy, Strong, Wodify, BTWB, or TurnKey export to
                  generate your 1000lb club chart.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={(event) => {
                  event.stopPropagation();
                  handleBrowseClick();
                }}
                disabled={importing}
              >
                Choose file
              </Button>

              {importError ? (
                <p className="text-sm font-medium text-red-600">
                  {importError}
                </p>
              ) : (
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Parsed locally in your browser for preview mode.
                </p>
              )}
            </div>
          </div>

          <div className="from-muted/20 via-background to-muted/30 relative overflow-hidden rounded-xl border bg-gradient-to-br p-4 sm:p-6">
            <div className="grid grid-cols-[42px_minmax(0,1fr)] gap-2 opacity-55 saturate-[0.85]">
              <div className="text-muted-foreground flex h-[180px] flex-col justify-between pt-1 text-[11px] tabular-nums sm:h-[220px]">
                <span>1150</span>
                <span>1000</span>
                <span>850</span>
                <span>700</span>
              </div>

              <div className="space-y-2">
                <div className="relative h-[180px] overflow-hidden sm:h-[220px]">
                  <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_0%,transparent_calc(25%-1px),rgba(148,163,184,0.16)_25%,transparent_calc(25%+1px),transparent_calc(50%-1px),rgba(148,163,184,0.12)_50%,transparent_calc(50%+1px),transparent_calc(75%-1px),rgba(148,163,184,0.1)_75%,transparent_calc(75%+1px),transparent_100%)]" />
                  <div className="absolute inset-x-0 top-[25%] border-t-2 border-dashed border-emerald-500/55" />
                  <span className="bg-background/70 absolute top-[calc(25%-20px)] right-2 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-600">
                    1000 lbs
                  </span>
                  <svg
                    viewBox="0 0 700 220"
                    className="absolute inset-0 h-full w-full"
                    preserveAspectRatio="none"
                    aria-hidden
                  >
                    <defs>
                      <linearGradient
                        id="timeline-cta-above"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#10B981"
                          stopOpacity="0.22"
                        />
                        <stop
                          offset="100%"
                          stopColor="#10B981"
                          stopOpacity="0.05"
                        />
                      </linearGradient>
                      <linearGradient
                        id="timeline-cta-below"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#F59E0B"
                          stopOpacity="0.2"
                        />
                        <stop
                          offset="100%"
                          stopColor="#F59E0B"
                          stopOpacity="0.04"
                        />
                      </linearGradient>
                    </defs>
                    <path
                      d="M0,170 C55,164 95,156 138,116 C176,82 218,72 268,92 C314,110 362,172 414,146 C463,122 506,72 548,62 C594,50 642,76 700,68 L700,220 L0,220 Z"
                      fill="url(#timeline-cta-below)"
                    />
                    <path
                      d="M0,170 C55,164 95,156 138,116 C176,82 218,72 268,92 C314,110 362,172 414,146 C463,122 506,72 548,62 C594,50 642,76 700,68 L700,48 C642,58 594,30 548,36 C506,42 463,96 414,112 C362,130 314,86 268,70 C218,52 176,58 138,90 C95,126 55,146 0,152 Z"
                      fill="url(#timeline-cta-above)"
                    />
                    <path
                      d="M0,170 C55,164 95,156 138,116 C176,82 218,72 268,92 C314,110 362,172 414,146 C463,122 506,72 548,62 C594,50 642,76 700,68"
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M138,116 C176,82 218,72 268,92"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M414,146 C463,122 506,72 548,62 C594,50 642,76 700,68"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <div className="text-muted-foreground flex justify-between pl-1 text-[11px] tabular-nums">
                  <span>2021</span>
                  <span>2022</span>
                  <span>2023</span>
                  <span>2024</span>
                  <span>2025</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function TotalTimelineSavePromptInline() {
  const { status: authStatus } = useSession();
  const { parsedData } = useUserLiftingData();

  const handleCreateFromPrompt = async () => {
    if (!parsedData || parsedData.length === 0) return;

    openSheetSetupDialog("bootstrap", {
      action: PENDING_SHEET_ACTIONS.CREATE_SHEET_FROM_IMPORT,
    });
  };

  return (
    <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/80 px-4 py-3 dark:border-blue-800/60 dark:bg-blue-950/50">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-base font-semibold text-blue-950 dark:text-blue-100">
            Love this chart?
          </p>
          <p className="text-sm leading-relaxed text-blue-900/85 dark:text-blue-200/85">
            Sign in with Google (3 seconds) to save your history forever and get
            automatic updates with every new workout.
          </p>
        </div>
        {authStatus === "authenticated" ? (
          <Button
            className="border-blue-300 bg-blue-600 text-white hover:bg-blue-700 sm:shrink-0 dark:bg-blue-700 dark:hover:bg-blue-600"
            onClick={handleCreateFromPrompt}
          >
            Save my data
          </Button>
        ) : (
          <GoogleSignInButton
            cta="1000lb_club_preview_save"
            callbackUrl="/1000lb-club-calculator"
            className="sm:shrink-0"
          >
            Sign in with Google
          </GoogleSignInButton>
        )}
      </div>
    </div>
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
