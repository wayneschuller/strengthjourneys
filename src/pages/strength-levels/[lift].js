import { Fragment, useCallback, useState } from "react";
import Head from "next/head";
import Image from "next/image";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { NextSeo } from "next-seo";
import {
  Anvil,
  BicepsFlexed,
  BookOpen,
  CircleDashed,
  Mountain,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import {
  AthleteBioSummary,
  CompactAthleteBio,
} from "@/components/strength-levels/compact-athlete-bio";
import { QuickLiftsReport } from "@/components/strength-levels/quick-lifts-report";
import { RelatedArticles } from "@/components/articles/article-cards";
import {
  QUICK_ENTRY_FORMAT_ID,
  QuickLiftsEntry,
  QuickLiftsSavePrompt,
  QuickLiftsSaveStrip,
} from "@/components/onboarding/quick-lifts-entry";
import { QuickLinkCard } from "@/components/quick-link-card";
import {
  InlineMarkdown,
  inlineMarkdownToText,
} from "@/components/inline-markdown";
import { LiftArtwork } from "@/components/lift-artwork";
import {
  PageContainer,
  PageHeader,
  PageHeaderDescription,
  PageHeaderHeading,
  PageHeaderRight,
} from "@/components/page-header";
import { StandardsSlider } from "@/components/standards-slider";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useLiftColors } from "@/hooks/use-lift-colors";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { GOOGLE_SHEETS_ICON_URL } from "@/lib/sheet/google-sheets-icon";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import { getRelatedArticles } from "@/lib/articles";
import { cn } from "@/lib/utils";
import {
  STRENGTH_STANDARDS_HUB_URL,
  STRENGTH_STANDARDS_PAGES,
  getStrengthStandardsPageBySlug,
  getStrengthStandardsUrl,
} from "@/lib/lifts/lift-registry";

export async function getStaticPaths() {
  return {
    paths: STRENGTH_STANDARDS_PAGES.map((page) => ({
      params: { lift: page.slug },
    })),
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const page = getStrengthStandardsPageBySlug(params.lift);
  const relatedArticles = getRelatedArticles(page.relatedArticlesCategory);

  return {
    props: {
      page,
      relatedArticles,
    },
  };
}

export default function StrengthStandardsLiftPage({ page, relatedArticles }) {
  const canonicalURL = `https://www.strengthjourneys.xyz${getStrengthStandardsUrl(page.slug)}`;
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: page.seoTitle,
        applicationCategory: "HealthApplication",
        operatingSystem: "Any",
        description: page.description,
        url: canonicalURL,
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
            name: "Strength Levels",
            item: STRENGTH_STANDARDS_HUB_URL,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: page.pageTitle,
            item: canonicalURL,
          },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: page.faqItems.map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: {
            "@type": "Answer",
            text: inlineMarkdownToText(answer),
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
      {/* GSC review 2026-09-29: seoTitle/description in each lift's
          strengthLevels block now name kg and "chart", and strict press leads
          with overhead/military press, the words searchers actually used.
          The kg column in the example table also shows on phones now.
          Baseline, last 6 months to 2026-09-28 (clicks / imp / CTR / pos):
            bench-press   196 / 175,392 / 0.11% / 7.9
            squat         147 / 102,949 / 0.14% / 8.2
            deadlift      219 / 153,225 / 0.14% / 8.5
            strict-press  233 /  36,065 / 0.65% / 7.0
          Target queries then: kg standards ~3.8k imp / ~22 clicks;
          "bench press chart" 1,359 imp / 5 clicks; overhead/military press
          standards ~1.5k imp / ~3 clicks at pos 8-10.
          Review ~2026-10-29 with GSC's 28-day compare split at 2026-09-29.
          Judge on clicks and CTR: site impressions were falling all window.
          Review 2026-10-31 (Sep 29-Oct 29 vs Aug 29-Sep 28): the titles won
          the target queries ("bench press chart" 15 to 665 imp, pos 11.7 to
          7.7; overhead press standards 27 to 102 imp) but they earn 0 clicks,
          because Google shows the chart itself. The queries that click are
          calculator and level phrasing ("bench press calculator by age" 3.3%
          at pos 5.4, "strict press standards" 7.4%, "squat levels" 6.7%), so
          titles now lead with the age/bodyweight calculator the page has.
          Baseline, 31 days to 2026-10-29 (clicks / imp / CTR / pos):
            bench-press   30 / 6,092 / 0.5% / 11
            squat         14 / 8,330 / 0.2% / 8.5
            deadlift      17 / 9,398 / 0.2% / 9.2
            strict-press  25 / 4,911 / 0.5% / 7.5
          Review ~2026-12-01 against the 31 days before this change ships.
          Verdict 2026-12-08: it worked. 28 days to 2026-12-06 vs the 28 before:
            bench-press   200 / 50,172 / 0.4% / 7.7   (was 27, pos 11.6)
            squat         130 / 36,718 / 0.4% / 6.7   (was 21, pos 8.1)
            deadlift      195 / 59,249 / 0.3% / 6.8   (was 23, pos 8.6)
            strict-press   51 /  6,150 / 0.8% / 6.4   (was 17, pos 7.7)
          That is the site's best 28 days ever (2,018 clicks). The gain is
          rank, not CTR. Keep these titles and the age/bodyweight calculator
          they promise; re-pull GSC before changing either. */}
      <NextSeo
        title={page.seoTitle}
        description={page.description}
        canonical={canonicalURL}
        openGraph={{
          url: canonicalURL,
          title: page.seoTitle,
          description: page.description,
          type: "website",
          site_name: "Strength Journeys",
          images: [
            {
              url: `https://www.strengthjourneys.xyz/strength_journeys_${page.slug.replaceAll("-", "_")}_strength_levels_og.png`,
              alt: page.pageTitle,
            },
          ],
        }}
        additionalMetaTags={[
          {
            name: "keywords",
            content: page.keywords,
          },
        ]}
      />
      <StrengthStandardsLiftPageMain
        page={page}
        relatedArticles={relatedArticles}
      />
    </>
  );
}

function StrengthStandardsLiftPageMain({ page, relatedArticles }) {
  const { standards, isMetric, bioDataIsDefault, bioDataIsInitialized } =
    useAthleteBio();
  const { dataSource } = useUserLiftingData();
  const { getColor } = useLiftColors();
  const prefersReducedMotion = useReducedMotion();
  // The per-lift reading of the standards lives in the lift registry.
  const interpretation = page.interpretation;
  const liftColor = getColor(page.liftType);
  const exampleTable = interpretation?.exampleTable;

  // A first-time visitor came to ask "what is a good deadlift?", so they get
  // the answer table first and the personal tools below it. Once they have
  // given their details or ranked a lift, the tools move to the top. Decided
  // once on arrival and changed only by promoteStandards, never mid-drag, so
  // the page does not reorder under a finger.
  const [answerFirstChoice, setAnswerFirstChoice] = useState(null);
  const arrivalKnown =
    bioDataIsInitialized &&
    dataSource !== "loading" &&
    dataSource !== "restoring";
  if (answerFirstChoice === null && arrivalKnown) {
    setAnswerFirstChoice(
      bioDataIsDefault && !isOwnData(dataSource) && Boolean(exampleTable),
    );
  }
  // Strangers are most visitors, so the server renders their order.
  const answerFirst = answerFirstChoice ?? Boolean(exampleTable);

  const promoteStandards = useCallback(() => {
    setAnswerFirstChoice(false);
    requestAnimationFrame(() => {
      const reduce = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      )?.matches;
      document
        .getElementById("strength-standards")
        ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
    });
  }, []);

  // Details open for a visitor who has not given them, closed to one line
  // once they have. The athlete can reopen them with Edit.
  // Set once on arrival, like the order above: reading bioDataIsDefault live
  // would fold the details the moment the first number was typed.
  const [bioOpenChoice, setBioOpenChoice] = useState(null);
  if (bioOpenChoice === null && bioDataIsInitialized) {
    setBioOpenChoice(bioDataIsDefault);
  }
  const bioOpen = bioOpenChoice ?? bioDataIsDefault;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeaderHeading icon={BicepsFlexed}>
          {page.pageTitle}
        </PageHeaderHeading>
        <PageHeaderDescription>
          <p>{page.intro}</p>
          <p className="mt-3 hidden md:block">{page.supportingCopy}</p>
        </PageHeaderDescription>
        <PageHeaderRight>
          <div className="hidden items-center justify-end md:flex">
            <motion.div
              initial={prefersReducedMotion ? false : { scale: 0 }}
              animate={{ scale: 1 }}
              transition={{
                type: "spring",
                stiffness: 260,
                damping: 20,
                delay: prefersReducedMotion ? 0 : 0.2,
              }}
              className="flex items-center justify-center"
              style={{ filter: `drop-shadow(0 4px 12px ${liftColor}40)` }}
            >
              <LiftArtwork liftType={page.liftType} size="lg" animate={false} />
            </motion.div>
          </div>
        </PageHeaderRight>
      </PageHeader>

      <div className="grid grid-cols-1 gap-6">
        {answerFirst && exampleTable && (
          <section className="min-w-0 rounded-lg border p-4 md:p-5">
            <h2
              className="border-l-4 pl-3 text-xl font-semibold md:text-2xl"
              style={{ borderColor: liftColor }}
            >
              {interpretation.title}
            </h2>
            <p className="text-muted-foreground mt-2 text-sm">
              {interpretation.body[0]}
            </p>
            <ExampleStandardsTable
              table={exampleTable}
              className="mt-4"
              toolHint="Enter your details below to see your own level."
            />
          </section>
        )}

        <Card
          id="strength-standards"
          style={{ borderTopColor: liftColor, borderTopWidth: "3px" }}
        >
          <CardHeader className="pb-3">
            <CardTitle>Where Does Your {page.commonName} Land?</CardTitle>
            {bioOpen && (
              <CardDescription>
                Your age, sex and bodyweight set the standards. Your strength
                level updates instantly.
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {bioOpen ? (
              <CompactAthleteBio
                onDone={() => {
                  setBioOpenChoice(false);
                  promoteStandards();
                }}
              />
            ) : (
              <AthleteBioSummary onEdit={() => setBioOpenChoice(true)} />
            )}
            <StandardsSlider
              liftType={page.liftType}
              standards={standards}
              isMetric={isMetric}
              prominent
              ratingRightSlot={
                <Link
                  prefetch={false}
                  href={page.calculatorUrl}
                  className="hover:text-foreground text-muted-foreground text-sm whitespace-nowrap"
                >
                  {page.commonName} 1RM Calculator →
                </Link>
              }
            />
            <StrengthLevelsDataCta
              page={page}
              onRanked={() => {
                setBioOpenChoice(false);
                promoteStandards();
              }}
            />
            <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <Link
                prefetch={false}
                href={page.calculatorUrl}
                className="hover:text-foreground underline underline-offset-2"
              >
                {page.commonName} 1RM Calculator
              </Link>
              <span className="hidden sm:inline" aria-hidden>
                ·
              </span>
              <Link
                prefetch={false}
                href={page.insightUrl}
                className="hover:text-foreground underline underline-offset-2"
              >
                {page.commonName} Progress Guide
              </Link>
            </div>
          </CardContent>
        </Card>

        {interpretation && (
          <section className="overflow-hidden rounded-lg border">
            <div className="p-5 md:p-6">
              <h2
                className="border-l-4 pl-4 text-2xl font-semibold"
                style={{ borderColor: liftColor }}
              >
                {interpretation.title}
              </h2>
              <div className="text-muted-foreground mt-4 space-y-3 text-sm md:text-base">
                {interpretation.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>

              <div className="bg-muted/30 mt-5 rounded-lg border p-4">
                <h3 className="text-foreground/80 text-sm font-semibold tracking-wide uppercase">
                  Milestones Worth Chasing
                </h3>
                <ul className="text-muted-foreground mt-3 space-y-2 text-sm">
                  {interpretation.milestones.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span
                        className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: liftColor }}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {interpretation.exampleTable && !answerFirst && (
                <ExampleStandardsTable
                  table={interpretation.exampleTable}
                  className="mt-5"
                  toolHint="Use the interactive tool above for personalised results by age, sex, and bodyweight."
                />
              )}

              <div
                className="bg-muted/30 text-muted-foreground mt-5 rounded-lg border-l-4 p-4 text-sm font-medium italic md:text-base"
                style={{ borderColor: liftColor }}
              >
                {interpretation.closer}
              </div>
            </div>
          </section>
        )}

        {/* A real picture of the standards for "bench press chart" searches,
            which want an image (often from Google Images), not an HTML table.
            Static file drawn by scripts/make-standards-charts.mjs. */}
        <section className="min-w-0 rounded-lg border p-4" id="standards-chart">
          <h2 className="mb-2 text-xl font-semibold">
            {page.commonName} Standards Chart
          </h2>
          <p className="text-muted-foreground mb-3 text-sm">
            {page.commonName} one-rep max standards by bodyweight for men and
            women aged 20-29, in pounds. Your own age and bodyweight are set
            above.
          </p>
          <Image
            src={`/strength-standards/${page.slug}-standards-chart.png`}
            alt={`${page.commonName} standards chart by bodyweight for men and women, ages 20-29, from physically active to elite, in lb`}
            width={1200}
            height={760}
            unoptimized
            className="h-auto w-full rounded-md border bg-white"
          />
        </section>

        <section className="rounded-lg border p-4" id="lift-faq">
          <h2 className="mb-2 text-xl font-semibold">{page.pageTitle} FAQ</h2>
          <Accordion type="multiple">
            {page.faqItems.map(({ question, answer }) => (
              <AccordionItem key={question} value={question}>
                <AccordionTrigger className="text-left text-base">
                  {question}
                </AccordionTrigger>
                <AccordionContent>
                  <p className="text-muted-foreground text-sm">
                    <InlineMarkdown text={answer} />
                  </p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold">
            Strength Club Calculators
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <QuickLinkCard
              href="/plate-milestones"
              title="Plate Milestones"
              description="Track your progress toward 1/2/3/4 plate milestones."
              icon={
                <img
                  src="/blue_plate.svg"
                  alt=""
                  className="h-5 w-5"
                  aria-hidden
                />
              }
            />
            <QuickLinkCard
              href="/1000lb-club-calculator"
              title="1000lb Club Calculator"
              description="See if your squat, bench, and deadlift total crosses the classic milestone."
              icon={<Anvil className="h-5 w-5" />}
            />
            <QuickLinkCard
              href="/200-300-400-500-strength-club-calculator"
              title="200/300/400/500 Club"
              description="An advanced milestone: hit 200/300/400/500 across the big four lifts."
              icon={<Mountain className="h-5 w-5" />}
            />
          </div>
        </section>

        <section className="rounded-lg border p-4">
          <h2 className="mb-3 text-lg font-semibold">Explore Other Lifts</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {STRENGTH_STANDARDS_PAGES.filter((p) => p.slug !== page.slug).map(
              (other) => {
                const otherColor = getColor(other.liftType);
                return (
                  <Link
                    prefetch={false}
                    key={other.slug}
                    href={getStrengthStandardsUrl(other.slug)}
                    className="hover:bg-muted flex items-center gap-3 rounded-lg border p-3 transition-colors"
                    style={{ borderColor: `${otherColor}30` }}
                  >
                    <LiftArtwork
                      liftType={other.liftType}
                      size="sm"
                      animate={false}
                    />
                    <div>
                      <span className="text-sm font-semibold">
                        {other.commonName}
                      </span>
                      <span className="text-muted-foreground mt-0.5 block text-xs">
                        Strength Levels
                      </span>
                    </div>
                  </Link>
                );
              },
            )}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <QuickLinkCard
            href="/strength-levels"
            title="Strength Levels Hub"
            description="Browse all four lifts on one page."
            icon={<BicepsFlexed className="h-5 w-5" />}
          />
          <QuickLinkCard
            href="/how-strong-am-i"
            title="How Strong Am I?"
            description="Compare yourself to wider lifter populations."
            icon={<CircleDashed className="h-5 w-5" />}
          />
          <QuickLinkCard
            href={page.insightUrl}
            title={`${page.commonName} Guide`}
            description="Open the broader progress-tracker page for this lift."
            icon={<BookOpen className="h-5 w-5" />}
          />
        </section>

        {relatedArticles?.length > 0 && (
          <RelatedArticles articles={relatedArticles} />
        )}
      </div>
    </PageContainer>
  );
}

// "What is a good lift" at a glance: the standards at a few bodyweights.
function ExampleStandardsTable({ table, toolHint, className }) {
  return (
    <div className={cn("overflow-x-auto rounded-lg border", className)}>
      <table className="w-full text-sm">
        <caption className="sr-only">{table.caption}</caption>
        <thead>
          <tr className="bg-muted/40 text-foreground/70 border-b text-left text-xs font-semibold tracking-wide uppercase">
            <th className="px-3 py-2">Bodyweight</th>
            <th className="px-3 py-2">Active</th>
            <th className="px-3 py-2">Beginner</th>
            <th className="px-3 py-2">Inter.</th>
            <th className="px-3 py-2">Advanced</th>
            <th className="px-3 py-2">Elite</th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.bwKg} className="border-b last:border-0">
              <td className="px-3 py-2 font-medium">
                <span>{row.bwLb} lb</span>
                <span className="text-muted-foreground ml-1">
                  / {row.bwKg} kg
                </span>
              </td>
              <td className="text-muted-foreground px-3 py-2">
                {row.active[1]} lb
                <span className="block text-xs sm:inline sm:text-sm">
                  <span className="hidden sm:inline"> / </span>
                  {row.active[0]} kg
                </span>
              </td>
              <td className="text-muted-foreground px-3 py-2">
                {row.beginner[1]} lb
                <span className="block text-xs sm:inline sm:text-sm">
                  <span className="hidden sm:inline"> / </span>
                  {row.beginner[0]} kg
                </span>
              </td>
              <td className="text-muted-foreground px-3 py-2">
                {row.intermediate[1]} lb
                <span className="block text-xs sm:inline sm:text-sm">
                  <span className="hidden sm:inline"> / </span>
                  {row.intermediate[0]} kg
                </span>
              </td>
              <td className="text-muted-foreground px-3 py-2">
                {row.advanced[1]} lb
                <span className="block text-xs sm:inline sm:text-sm">
                  <span className="hidden sm:inline"> / </span>
                  {row.advanced[0]} kg
                </span>
              </td>
              <td className="text-muted-foreground px-3 py-2">
                {row.elite[1]} lb
                <span className="block text-xs sm:inline sm:text-sm">
                  <span className="hidden sm:inline"> / </span>
                  {row.elite[0]} kg
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground px-3 py-2 text-xs">
        {table.caption}. Values in lb / kg.
        {toolHint}
      </p>
    </div>
  );
}

// A visitor ranks their own lifts here before any sign-in: they type their
// best from memory, see it on the slider above, and are then offered to keep
// it. Signing in first, to see a ranking, lost most visitors at Google's Drive
// checkbox (KV, Aug-Nov 2026: 5 of 15 finished setting up from this page).
function StrengthLevelsDataCta({ page, onRanked }) {
  const { status: authStatus } = useSession();
  const { dataSource, importedFormatId } = useUserLiftingData();

  if (dataSource === "restoring") return null;
  if (isOwnData(dataSource)) {
    return importedFormatId === QUICK_ENTRY_FORMAT_ID ? (
      <>
        <QuickLiftsReport
          liftType={page.liftType}
          renderSaveOffer={(lift) => <QuickLiftsSaveStrip lift={lift} />}
        />
        <QuickLiftsSavePrompt />
      </>
    ) : null;
  }

  // Strangers are most of this page's visitors, so the form is also what the
  // server renders while the session is still loading.
  if (authStatus !== "authenticated") {
    return <QuickLiftsEntry liftType={page.liftType} onRanked={onRanked} />;
  }

  return (
    <div
      data-first-visit=""
      className="border-primary/20 bg-primary/5 rounded-lg border p-4"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <h3 className="text-base font-semibold">
            See Your Actual Lifts Ranked
          </h3>
          <p className="text-muted-foreground text-sm">
            Connect your free lifting log. Track your real lifts over time and
            see how your strength level stacks up against these standards.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            className="flex items-center gap-2"
            onClick={() => {
              openSheetSetupDialog("bootstrap");
            }}
          >
            <img
              src={GOOGLE_SHEETS_ICON_URL}
              alt=""
              className="h-4 w-4 shrink-0"
              aria-hidden
            />
            Connect Google Sheet
          </Button>
        </div>
      </div>
    </div>
  );
}
