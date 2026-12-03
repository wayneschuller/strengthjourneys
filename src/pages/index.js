/** @format */

/**
 * Public home page for Strength Journeys.
 * Keep this Pages Router entry focused on the marketing landing experience and
 * the signed-in dashboard handoff without moving user data analysis server-side.
 */

import Head from "next/head";
import Link from "next/link";
import { NextSeo } from "next-seo";
import { getFeaturedArticles } from "@/lib/articles";
import { useSession } from "next-auth/react";
import { useState, useEffect, useMemo } from "react";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { getDashboardStage } from "@/lib/home-dashboard/dashboard-stage";

import {
  Calculator,
  Timer,
  LineChart,
  Layers,
  BicepsFlexed,
  Music,
  LibraryBig,
  Bot,
  Anvil,
  Bus,
  Flame,
  Sparkles,
  CircleDashed,
  Mountain,
  Disc,
} from "lucide-react";

import dynamic from "next/dynamic";

import { AnimatePresence, PresenceContext, motion } from "motion/react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FreshPill } from "@/components/ui/fresh-pill";

const Testimonials = dynamic(
  () =>
    import("@/components/homepage/testimonials").then((m) => m.Testimonials),
  {
    ssr: false,
    // Same top margin as the loaded section, so the page does not jump.
    loading: () => (
      <div className="mx-4 mt-24 md:mx-10 md:mt-32">
        <div className="text-muted-foreground flex h-32 items-center justify-center rounded-lg border p-4 text-center text-sm">
          Loading testimonials...
        </div>
      </div>
    ),
  },
);
const GettingStartedCard = dynamic(
  () =>
    import("@/components/onboarding/instructions-cards").then(
      (m) => m.GettingStartedCard,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="mx-4 mt-10 md:mx-10">
        <div className="text-muted-foreground flex h-32 items-center justify-center rounded-lg border p-4 text-center text-sm">
          Loading getting started guide...
        </div>
      </div>
    ),
  },
);
import { HeroSection } from "@/components/homepage/hero-section";
import { HomeDashboard } from "@/components/home-dashboard/home-dashboard";
import { HomeWelcome } from "@/components/homepage/home-welcome";
import { BigFourLiftCards } from "@/components/homepage/big-four-lift-cards";
import { BigFourSubtitle } from "@/components/homepage/big-four-subtitle";
import { RotatingSlogan } from "@/components/homepage/rotating-slogan";
import { GorillaIcon } from "@/components/gorilla-icon";
import { cn } from "@/lib/utils";

// Landing page tiers: group feature cards by purpose for visual hierarchy.
// "Your Training" tools become richer with user data, "Calculators & Standards"
// are the try-before-you-sign-in SEO workhorses, and "More" is a compact strip.
const insightTools = [
  {
    href: "/lift-explorer",
    title: "Lift Explorer",
    description:
      "Explore your lifting history lift by lift. PRs across every rep range, your journey, and training frequency.",
    IconComponent: Layers,
    pill: { kind: "updated", date: "2026-09-14" },
  },
  {
    href: "/ai-lifting-assistant",
    title: "AI Lifting Assistant",
    description:
      "A strength expert chatbot. Talk to your lifting data. A coach who loves you.",
    IconComponent: Bot,
    pill: { kind: "updated", date: "2026-09-26" },
  },
  {
    href: "/tonnage",
    title: "Tonnage Metrics",
    description:
      "Ever wondered how many buses you've lifted? Your lifting volume, visualized.",
    IconComponent: Bus,
  },
  {
    href: "/visualizer",
    title: "Strength Visualizer",
    description:
      "Progress you can see, not just feel. Full-range E1RM history for every lift you train.",
    IconComponent: LineChart,
  },
];

const calculatorTools = [
  {
    href: "/calculator",
    title: "One Rep Max Calculator",
    description: "The greatest e1rm multi-formula one rep max calculations.",
    IconComponent: Calculator,
  },
  {
    href: "/how-strong-am-i",
    title: "How Strong Am I?",
    description:
      "See your percentile rank across four groups, from the general population to powerlifting culture.",
    IconComponent: CircleDashed,
    pill: { kind: "updated", date: "2026-09-17" },
  },
  {
    href: "/strength-levels",
    title: "Strength Levels",
    description:
      "Beginner, intermediate, advanced, and elite benchmarks for squat, bench, deadlift, and press.",
    IconComponent: BicepsFlexed,
  },
  {
    href: "/warm-up-sets-calculator",
    title: "Warm Ups Calculator",
    description:
      "Generate warmup sets for your barbell workouts using progressive warmup methodology.",
    IconComponent: Flame,
  },
];

const milestoneTools = [
  {
    href: "/plate-milestones",
    title: "Plate Milestones",
    description:
      "How many plates can you lift? Track your 1/2/3/4 plate club progress. Plates get dates.",
    IconComponent: Disc,
  },
  {
    href: "/1000lb-club-calculator",
    title: "1000lb Club Calculator",
    description:
      "Are you in the 1000lb club? Track your progress to this milestone.",
    IconComponent: Anvil,
  },
  {
    href: "/200-300-400-500-strength-club-calculator",
    title: "200/300/400/500 Club",
    description:
      "Track your progress toward the classic barbell milestones: 200 press, 300 bench, 400 squat, 500 deadlift.",
    IconComponent: Mountain,
  },
];

const moreTools = [
  {
    href: "/articles",
    title: "Strength Articles",
    IconComponent: LibraryBig,
    pill: { kind: "updated", date: "2026-09-26" },
  },
  {
    href: "/gym-playlist-leaderboard",
    title: "Gym Music",
    IconComponent: Music,
  },
  {
    href: "/timer",
    title: "Set Timer",
    IconComponent: Timer,
  },
  {
    href: "/strength-year-in-review",
    title: "Strength Unwrapped",
    IconComponent: Sparkles,
  },
  {
    href: "/how-strong-is-a-gorilla",
    title: "Gorilla Strength",
    IconComponent: GorillaIcon,
  },
];

/**
 * Home page and landing page for Strength Journeys. Shows the hero section or user dashboard,
 * the Big Four barbell lift cards, a grid of feature tool cards, testimonials, and a getting-started card.
 */
const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: "Strength Journeys",
      url: "https://www.strengthjourneys.xyz",
    },
    {
      "@type": "Organization",
      name: "Strength Journeys",
      url: "https://www.strengthjourneys.xyz",
      description:
        "Free barbell lifting analysis tools. Import app exports into a Google Sheet you own, then unlock PR tracking, 1RM calculators, strength standards, and training insights.",
      logo: {
        "@type": "ImageObject",
        url: "https://www.strengthjourneys.xyz/nav_logo_light.png",
      },
      sameAs: [
        "https://x.com/wayneschuller",
        "https://github.com/wayneschuller/strengthjourneys",
      ],
      founder: {
        "@type": "Person",
        name: "Wayne Schuller",
        sameAs: ["https://x.com/wayneschuller"],
      },
    },
  ],
};

/**
 * The two newest featured articles, for the signed-in-no-sheet reading rail.
 * Articles ship with the deploy, so the page needs no revalidation.
 */
export async function getStaticProps() {
  return {
    props: { starterArticles: getFeaturedArticles().slice(0, 2) },
  };
}

export default function Home({ starterArticles = [] }) {
  const title = "Free Barbell Lifting Analysis Tools | Strength Journeys";
  const canonicalURL = "https://www.strengthjourneys.xyz/";
  const description =
    "Track, import, and analyze your barbell lifting data. Merge app exports into a Google Sheet you own, then explore PRs, 1RM calculators, and visual insights.";
  const keywords =
    "strength training, barbell lifting, powerlifting, PR analyzer, strength visualizer, one rep max calculator, strength level calculator, lifting timer, gym playlist, strength articles, workout tracking, workout data import, fitness app export, Google Sheets integration, free tools, open source, strength progress, personal records, e1rm, relative strength, workout music, lifting motivation";
  const ogImageURL = "https://www.strengthjourneys.xyz/og/home.png";
  const { status: authStatus } = useSession();
  const { dataSource, parsedData, rawRows, sheetInfo } = useUserLiftingData();
  const [bigFourAnimated, setBigFourAnimated] = useState(false);
  const { dashboardStage } = useMemo(
    () =>
      getDashboardStage({
        parsedData,
        rawRows,
        sheetInfo,
      }),
    [parsedData, rawRows, sheetInfo],
  );
  // The Big Four pitch is aimed at someone deciding whether to start. A lifter
  // with a deep history has already decided, so retire it at the final
  // dashboard stage. Also suppressed while a returning user's sheet resolves,
  // so it never flashes in and straight back out.
  const showBigFourSubtitle =
    dataSource !== "restoring" &&
    !(isOwnData(dataSource) && dashboardStage === "established");

  // Keep the Big Four cards visible for early users, but delay the personalized
  // stats treatment until they have enough history for those comparisons to land.
  const showEnhancedBigFourStats =
    isOwnData(dataSource) &&
    (dashboardStage === "early_base" || dashboardStage === "established");

  // Which of the three home surfaces belongs in the top slot.
  //
  // This used to be a pair of booleans (showHeroSection / isFadingHero) driving a CSS class
  // swap, and the pair could describe combinations the render ternary had no branch for — which
  // is how a disconnected sheet left the slot empty. One name for one surface cannot land in a
  // state nobody renders, and it lets AnimatePresence animate every transition between them
  // rather than only the hero's exit.
  //
  //   hero      - the stranger-facing landing page
  //   welcome   - signed in, nothing linked yet: the activation home
  //   dashboard - real data, from a linked sheet or an imported file
  const surface = useMemo(() => {
    if (isOwnData(dataSource)) return "dashboard";
    if (dataSource === "none") return "welcome";
    return "hero";
  }, [dataSource]);

  const showWelcome = surface === "welcome";
  const isLanding = surface === "hero";

  // Delay the Big Four lift cards entrance until after the home dashboard intro
  // (hero fade + row processing ~1.2s + top stat cards ~2.2s). For guests and
  // signed-in demo mode, show them immediately.
  useEffect(() => {
    if (isOwnData(dataSource)) {
      const totalIntroMs = 4000; // Row processing + section cards left-to-right stagger
      const timeoutId = setTimeout(() => {
        setBigFourAnimated(true);
      }, totalIntroMs);
      return () => clearTimeout(timeoutId);
    }

    if (!isOwnData(dataSource) && authStatus !== "loading") {
      setBigFourAnimated(true);
    }
  }, [authStatus, dataSource]);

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
          title:
            "Every barbell set you've ever lifted, in one place you'll never lose",
          description:
            "A free barbell log plus a full rack of lifting tools: one rep max, strength standards, PR history and lifetime charts. All stored in a Google Sheet you own.",
          type: "website",
          images: [
            {
              url: ogImageURL,
              alt: "Strength Journeys: twelve years of squat, bench and deadlift estimated one rep max history, with meets marked in gold",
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
      <main className="mb-4 px-3 md:px-0">
        <div className="flex min-h-[480px] flex-col items-center justify-center">
          {/* A returning lifter's sheet is still resolving, so we hold the slot empty rather than
              flashing a surface we are about to replace. AnimatePresence is unmounted entirely
              here on purpose: were it merely childless it would run an exit animation, which
              would paint the very hero this guard exists to suppress. */}
          {dataSource === "restoring" ? null : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={surface}
                data-first-visit={surface === "hero" ? "" : undefined}
                className="w-full"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10, transition: { duration: 0.22 } }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                {surface === "dashboard" ? (
                  // initial={false} above is for this surface wrapper only, but
                  // framer-motion hands it to every motion element inside and
                  // never updates it (PresenceChild memoises its context without
                  // `initial`), so on a returning lifter's first load every
                  // entrance in the dashboard rendered at its end state. A null
                  // context lets the dashboard's own animations run.
                  <PresenceContext.Provider value={null}>
                    <HomeDashboard />
                  </PresenceContext.Provider>
                ) : surface === "welcome" ? (
                  <HomeWelcome starterArticles={starterArticles} />
                ) : (
                  <HeroSection />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {/* The welcome state promotes these into the hero slot, so skip the
            second copy rather than showing the same four cards twice. */}
        {/* Sections are parted by whitespace, not rules, and on the landing page
            each opens with a centred heading so the page reads as one column of
            ideas. The dashboard keeps its quieter left-aligned headings. */}
        {!showWelcome && (
          <section className={isLanding ? "mt-24 md:mt-32" : "mt-10"}>
            <h2
              className={cn(
                isLanding
                  ? "text-center text-2xl font-bold tracking-tight text-balance md:text-3xl"
                  : "text-xl font-semibold",
                showBigFourSubtitle ? "mb-2" : isLanding ? "mb-8" : "mb-4",
              )}
            >
              The Big Four Barbell Lifts
            </h2>
            {showBigFourSubtitle && (
              <div data-first-visit="">
                <BigFourSubtitle
                  className={
                    isLanding ? "mb-8 flex justify-center text-center" : "mb-4"
                  }
                />
              </div>
            )}

            <BigFourLiftCards
              animated={bigFourAnimated}
              enhancedStats={showEnhancedBigFourStats}
              compactOnPhones={isLanding}
            />
          </section>
        )}

        <section className={isLanding ? "mt-24 md:mt-32" : "mt-14"}>
          {/* The free tools are half of what a stranger came for, so say so before
              the first tier. A lifter with their own data already knows. */}
          {isLanding && (
            <div
              id="free-tools"
              data-first-visit=""
              className="mb-12 scroll-mt-24 text-center"
            >
              <h2 className="text-2xl font-bold tracking-tight text-balance md:text-3xl">
                A Full Rack of Free Tools. No Sign-In Needed.
              </h2>
              <p className="text-muted-foreground mx-auto mt-3 max-w-2xl text-pretty">
                Every one of these works right now, on your own numbers or our
                sample lifter. Sign in only when you want your whole lifting
                history behind them.
              </p>
            </div>
          )}

          <ToolTier title="Your Training">
            <div className="grid grid-cols-1 gap-3 sm:gap-5 md:grid-cols-2 lg:grid-cols-4">
              {insightTools.map((card, index) => (
                <FeatureCard key={card.href} index={index} {...card} />
              ))}
            </div>
          </ToolTier>

          <ToolTier title="Calculators & Standards">
            <div className="grid grid-cols-1 gap-3 sm:gap-5 md:grid-cols-2 lg:grid-cols-4">
              {calculatorTools.map((card, index) => (
                <FeatureCard
                  key={card.href}
                  index={index + insightTools.length}
                  {...card}
                />
              ))}
            </div>
          </ToolTier>

          <ToolTier title="Strength Journey Milestones">
            <div className="grid grid-cols-1 gap-3 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
              {milestoneTools.map((card, index) => (
                <FeatureCard
                  key={card.href}
                  index={index + insightTools.length + calculatorTools.length}
                  {...card}
                />
              ))}
            </div>
          </ToolTier>
        </section>

        {/* Tier 4: Compact strip for supplementary tools */}
        <div className="mt-12 flex flex-wrap items-center justify-center gap-3">
          {moreTools.map((tool) => (
            <Link
              key={tool.href}
              href={tool.href}
              className="border-border bg-card hover:bg-accent hover:text-accent-foreground inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors"
            >
              <tool.IconComponent size={16} strokeWidth={1.5} />
              {tool.title}
              {tool.pill && <FreshPill {...tool.pill} />}
            </Link>
          ))}
        </div>

        {/* The hero's lifter quote links here. The anchor sits on this wrapper
            rather than inside Testimonials, which loads on the client, so the
            target exists before the quotes arrive. */}
        <div id="what-lifters-say" className="scroll-mt-24">
          <Testimonials />
        </div>

        {/* The slogan that rode above the hero for years now signs off the page:
            our voice after the lifters have had theirs. Strangers only, like the
            rest of the pitch. */}
        {isLanding && (
          <div data-first-visit="">
            <RotatingSlogan className="mt-24 md:mt-32" />
          </div>
        )}

        <div className="mx-4 mt-24 md:mx-10 md:mt-32">
          <GettingStartedCard />
        </div>
      </main>
    </>
  );
}

/**
 * One labelled row of tool cards. The label only names the group, quietly,
 * since every card carries its own title.
 * @param {Object} props
 * @param {string} props.title - Group name shown above the row.
 * @param {React.ReactNode} props.children - The row's card grid.
 */
function ToolTier({ title, children }) {
  return (
    <div className="mt-12">
      <h3 className="mb-4 text-lg font-semibold tracking-tight">{title}</h3>
      {children}
    </div>
  );
}

/**
 * Animated card linking to a single feature tool page, displaying the tool's icon, title, and description.
 * @param {Object} props
 * @param {string} props.href - URL path for the feature page.
 * @param {string} props.title - Display name of the feature.
 * @param {string} props.description - Short description shown under the title.
 * @param {React.ComponentType} props.IconComponent - Lucide icon component rendered as the card illustration.
 * @param {number} [props.index=0] - Card position in the grid, used to assign a chart color and stagger the animation.
 */
function FeatureCard({
  href,
  title,
  description,
  IconComponent,
  pill,
  index = 0,
}) {
  const chartColorVar = `--chart-${(index % 5) + 1}`;
  const iconDelay = (index % 12) * 0.04;

  return (
    // A light shadow that deepens and lifts a touch on hover reads as one calm
    // grid; the old heavy shadow and dark hover ring made eleven cards shout.
    <Card className="group hover:border-foreground/20 relative h-full shadow-sm transition-[box-shadow,border-color,translate] duration-200 hover:-translate-y-0.5 hover:shadow-md">
      {pill && (
        // Lands after the card's big icon has sprung in below.
        <FreshPill
          {...pill}
          delay={iconDelay + 0.5}
          className="absolute top-2 right-2 z-10"
        />
      )}
      {/* Phones get a compact row with the icon on the left, so eleven tools
          do not each cost a full screen of scrolling. From sm up the card is a
          column and the icon is pinned to the bottom, so icons line up across a
          row whatever length the descriptions wrap to. */}
      <Link
        href={href}
        className="flex h-full items-center gap-4 p-4 sm:flex-col sm:items-stretch sm:gap-0 sm:p-0"
      >
        <div
          className="shrink-0 sm:hidden"
          style={{ color: `var(${chartColorVar})` }}
        >
          <IconComponent size={36} strokeWidth={1.5} />
        </div>
        <CardHeader className="p-0 sm:p-6 sm:pb-2">
          <CardTitle className="text-lg tracking-tight sm:text-xl">
            {title}
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent
          className="mt-auto hidden justify-center pt-4 transition-transform group-hover:scale-110 sm:flex"
          style={{ color: `var(${chartColorVar})` }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.7, y: 12 }}
            whileInView={{ opacity: 1, scale: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px", amount: 0.3 }}
            transition={{
              type: "spring",
              stiffness: 400,
              damping: 18,
              delay: iconDelay,
            }}
          >
            <IconComponent size={56} strokeWidth={1.25} className="shrink-0" />
          </motion.div>
        </CardContent>
      </Link>
    </Card>
  );
}
