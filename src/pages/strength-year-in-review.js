import { useSession } from "next-auth/react";
import { useRouter } from "next/router";
import { useMemo, useState, useEffect } from "react";
import { useLocalStorage } from "usehooks-ts";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { getRecapSeasonYear } from "@/components/year-recap/strength-unwrapped-banner";
import { NextSeo } from "next-seo";
import { useTheme } from "next-themes";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { getYearsWithData } from "@/components/year-recap/year-selector";
import {
  PageContainer,
  PageHeader,
  PageHeaderHeading,
  PageHeaderDescription,
} from "@/components/page-header";
import { Sparkles, Palette, Share2, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { YearRecapCarousel } from "@/components/year-recap/year-recap-carousel";
import { YearSelector } from "@/components/year-recap/year-selector";
import {
  DemoModeSignInCard,
  ConnectSheetRecapCard,
} from "@/components/onboarding/instructions-cards";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useRewardProgress } from "@/hooks/use-reward-progress";
import {
  getThemeUnlockSentence,
  getUnlockedThemes,
  isThemeLocked,
} from "@/lib/rewards/theme-unlocks";

export async function getStaticProps() {
  return { props: {}, revalidate: 60 * 60 };
}

/**
 * Strength Year in Review page. Renders SEO metadata and delegates rendering to StrengthYearInReviewMain.
 * Has no dynamic props — all data is loaded client-side from the user's lifting context.
 */
export default function StrengthYearInReview() {
  const title =
    "Strength Year in Review | Your Lifting Recap | Strength Journeys";
  const description =
    "See your year of strength training in a Spotify Wrapped-style recap. Sessions, PRs, strength gains, your lifter type and more. Free.";
  const canonicalURL =
    "https://www.strengthjourneys.xyz/strength-year-in-review";
  const ogImageURL =
    "https://www.strengthjourneys.xyz/strength_journeys_year_in_review_og.png";
  const keywords =
    "strength year in review, lifting recap, workout year in review, strength training recap";

  return (
    <>
      <NextSeo
        title={title}
        description={description}
        canonical={canonicalURL}
        openGraph={{
          url: canonicalURL,
          title,
          description,
          type: "website",
          images: [
            {
              url: ogImageURL,
              width: 1200,
              height: 630,
              alt: "Strength Unwrapped: a fan of recap cards showing a lifter type, training calendar and strength gains",
            },
          ],
          site_name: "Strength Journeys",
        }}
        twitter={{
          handle: "@wayneschuller",
          site: "@wayneschuller",
          cardType: "summary_large_image",
        }}
        additionalMetaTags={[{ name: "keywords", content: keywords }]}
      />
      <StrengthYearInReviewMain />
    </>
  );
}

// Skeleton placeholder for the year selector panel shown while lifting data is loading.
function YearSelectorSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-7 w-24" />
      <div className="grid grid-cols-2 gap-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="border-input flex h-11 w-full items-center gap-2 rounded-lg border px-4 py-2"
          >
            <Skeleton className="h-4 w-4 shrink-0" />
            <Skeleton className="h-5 w-10" />
          </div>
        ))}
      </div>
    </div>
  );
}

// Skeleton placeholder for the year recap carousel shown while lifting data is loading.
function CarouselSkeleton() {
  return (
    <div className="bg-card relative mx-auto w-full max-w-[360px] overflow-hidden rounded-xl border">
      <Skeleton className="aspect-9/16 w-full rounded-xl" />
      <div className="flex items-center justify-between border-t px-4 py-3">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-8 w-28 rounded-md" />
      </div>
    </div>
  );
}

// The year to open on when the link names none. All through January that is
// last year, even for a lifter already training in the new one: last year is
// the recap they came for, and the year buttons offer the rest.
function getDefaultRecapYear(yearsWithData) {
  const seasonYear = getRecapSeasonYear();
  return yearsWithData.includes(seasonYear)
    ? seasonYear
    : Math.max(...yearsWithData);
}

function formatThemeLabel(theme) {
  return theme.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Sidebar panel (visible at xl breakpoint) that lets lifters restyle their recap
 * before sharing it.
 *
 * Themes are earned from real training history, so this panel has to gate them
 * exactly the way the nav-bar ThemeChooser does. It sets the app theme globally
 * (that is how the recap cards pick up the palette), and ThemeChooser demotes an
 * unearned theme back to light on the next load — so offering a locked theme
 * here would hand out something the app immediately takes back.
 */
function RecapCustomiseSidebar() {
  const { theme, setTheme, themes } = useTheme();
  const { rewards, unlockedRewardIds, nextReward, isProgressLoading } =
    useRewardProgress("theme");

  const customThemes = useMemo(
    () => (themes || []).filter((t) => t !== "system"),
    [themes],
  );
  const unlockedThemes = useMemo(
    () => getUnlockedThemes(rewards, unlockedRewardIds),
    [rewards, unlockedRewardIds],
  );

  if (customThemes.length === 0) return null;

  return (
    <div className="hidden xl:flex xl:w-full xl:flex-col xl:gap-5">
      <div className="border-border/60 bg-muted/30 space-y-2 rounded-lg border px-4 py-3">
        <h3 className="text-foreground flex items-center gap-2 font-semibold tracking-tight">
          <Palette className="text-primary h-4 w-4" aria-hidden />
          Customise & share your recap
        </h3>
        <p className="text-muted-foreground text-sm leading-snug">
          Choose a theme below to match your style, then use{" "}
          <Share2 className="mx-0.5 -mt-0.5 inline h-3.5 w-3.5" aria-hidden />{" "}
          on any card to copy it, save it as a 1080&times;1920 image, share the
          whole deck at once, or grab a text summary.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
          Theme
        </span>
        <TooltipProvider>
          <div className="grid grid-cols-1 gap-1.5">
            {customThemes.map((t) => {
              const isLocked = isThemeLocked(t, {
                unlockedThemes,
                isProgressLoading,
                activeTheme: theme,
              });
              const requirement = isLocked
                ? getThemeUnlockSentence(t, rewards)
                : null;

              const button = (
                <Button
                  variant={theme === t ? "secondary" : "outline"}
                  size="sm"
                  disabled={isLocked}
                  aria-label={
                    isLocked
                      ? `${formatThemeLabel(t)} (locked)`
                      : formatThemeLabel(t)
                  }
                  className={cn(
                    "w-full justify-start gap-2 font-normal",
                    isLocked && "opacity-50",
                  )}
                  onClick={() => !isLocked && setTheme(t)}
                >
                  <span className="flex-1 text-left">
                    {formatThemeLabel(t)}
                  </span>
                  {isLocked && (
                    <Lock className="h-3 w-3 shrink-0" aria-hidden />
                  )}
                </Button>
              );

              if (!requirement) return <div key={t}>{button}</div>;

              return (
                <Tooltip key={t}>
                  {/* A disabled button fires no pointer events, so the trigger
                      wraps it rather than replacing it. */}
                  <TooltipTrigger asChild>
                    <div>{button}</div>
                  </TooltipTrigger>
                  <TooltipContent side="left" className="max-w-56">
                    {requirement}
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </TooltipProvider>
        {nextReward && !isProgressLoading && (
          <p className="text-muted-foreground mt-1 text-xs leading-snug">
            Next up:{" "}
            <span className="text-foreground font-medium">
              {nextReward.label}
            </span>
            . {getThemeUnlockSentence(nextReward.value, rewards)}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Inner client component for the Strength Year in Review page. Resolves which years have lifting data,
 * manages year selection state (including URL sync), and renders the recap carousel with optional
 * year selector and customisation sidebar.
 */
function StrengthYearInReviewMain() {
  const router = useRouter();
  const { status: authStatus } = useSession();
  const { parsedData, isLoading, dataSource } = useUserLiftingData();

  // Signed in with nothing to recap yet: show the start-your-log card.
  const needsToConnectSheet = dataSource === "none";

  const yearsWithData = useMemo(() => {
    if (!parsedData || needsToConnectSheet) return [];
    return getYearsWithData(parsedData);
  }, [parsedData, needsToConnectSheet]);

  const yearFromQuery = router.query?.year
    ? parseInt(router.query.year, 10)
    : null;
  const [selectedYear, setSelectedYear] = useState(null);

  useEffect(() => {
    if (yearFromQuery && yearsWithData.includes(yearFromQuery)) {
      setSelectedYear(yearFromQuery);
    } else if (yearsWithData.length > 1 && !selectedYear) {
      setSelectedYear(getDefaultRecapYear(yearsWithData));
    }
  }, [authStatus, yearFromQuery, yearsWithData, selectedYear]);

  const hasSingleYear = yearsWithData.length === 1;
  const hasMultipleYears = yearsWithData.length > 1;
  const effectiveYear =
    selectedYear ?? yearFromQuery ?? (hasSingleYear ? yearsWithData[0] : null);

  const showYearSelector = hasMultipleYears;
  const showCarousel = !!effectiveYear;

  // Watching this season's recap moves the Strength Unwrapped banner off page
  // headers and lets the home page reveal the lifter type it teased.
  const [, setRecapViewedYear] = useLocalStorage(
    LOCAL_STORAGE_KEYS.RECAP_VIEWED_YEAR,
    null,
    { initializeWithValue: false },
  );
  useEffect(() => {
    if (!showCarousel || !isOwnData(dataSource)) return;
    if (effectiveYear === getRecapSeasonYear())
      setRecapViewedYear(effectiveYear);
  }, [showCarousel, dataSource, effectiveYear, setRecapViewedYear]);

  const handleYearSelect = (year) => {
    setSelectedYear(year);
    router.replace(
      { pathname: router.pathname, query: { ...router.query, year } },
      undefined,
      { shallow: true },
    );
  };

  return (
    <PageContainer>
      <PageHeader>
        <PageHeaderHeading icon={Sparkles}>
          Your Strength Year in Review
        </PageHeaderHeading>
        <PageHeaderDescription>
          See your year of strength training in a Spotify Wrapped-style recap.
          Sessions, PRs, strength gains, your lifter type and more.
        </PageHeaderDescription>
      </PageHeader>

      <section className="mt-6 space-y-6 px-3 sm:px-[2vw] md:px-[3vw]">
        {isLoading && (
          <div className="flex flex-col gap-6 xl:grid xl:min-h-0 xl:grid-cols-[13rem_1fr_minmax(18rem,22rem)] xl:items-start xl:gap-8">
            <div className="order-2 xl:order-1 xl:col-start-1 xl:flex xl:w-52 xl:shrink-0 xl:justify-end xl:pt-2">
              <YearSelectorSkeleton />
            </div>
            <div className="order-1 flex justify-center xl:order-2 xl:col-start-2 xl:min-w-0">
              <CarouselSkeleton />
            </div>
            <div className="order-3 flex flex-col pt-2 xl:col-start-3 xl:pt-2" />
          </div>
        )}

        {!isLoading && yearsWithData.length === 0 && !needsToConnectSheet && (
          <div className="text-muted-foreground rounded-lg border p-6 text-center">
            <p>
              No training data yet. Set up your Google Sheet to get started.
            </p>
          </div>
        )}

        {!isLoading && needsToConnectSheet && (
          <div className="flex flex-col gap-6 xl:grid xl:grid-cols-[13rem_1fr_minmax(18rem,22rem)] xl:items-start xl:gap-8">
            <div className="text-muted-foreground flex flex-col items-center justify-center rounded-lg border p-6 text-center xl:col-start-2 xl:min-h-[280px]">
              <p>
                Set up your Google Sheet using the button above to load your
                lifting history. Your year in review will appear here once the
                setup is done.
              </p>
            </div>
            <div className="flex flex-col gap-6 pt-2 xl:col-start-3 xl:pt-2">
              <ConnectSheetRecapCard />
            </div>
          </div>
        )}

        {!isLoading &&
          yearsWithData.length > 0 &&
          (showYearSelector || showCarousel) && (
            <div
              className={cn(
                "flex flex-col gap-6 xl:min-h-0 xl:gap-8",
                showCarousel
                  ? "xl:grid xl:grid-cols-[13rem_1fr_minmax(18rem,22rem)] xl:items-start"
                  : "xl:flex xl:flex-row xl:items-start",
              )}
            >
              {showCarousel && (
                <div className="order-1 flex justify-center xl:order-2 xl:col-start-2 xl:min-w-0">
                  <YearRecapCarousel
                    year={effectiveYear}
                    isDemo={dataSource === "demo"}
                  />
                </div>
              )}
              {showYearSelector && (
                <div className="order-2 xl:order-1 xl:col-start-1 xl:flex xl:w-52 xl:shrink-0 xl:justify-end xl:pt-2">
                  <YearSelector
                    years={yearsWithData}
                    selectedYear={effectiveYear}
                    onSelect={handleYearSelect}
                    variant={showCarousel ? "sidebar" : "default"}
                  />
                </div>
              )}
              {showCarousel && (
                <div className="order-3 flex flex-col gap-6 pt-2 xl:col-start-3 xl:pt-2">
                  {isOwnData(dataSource) && <RecapCustomiseSidebar />}
                  {dataSource === "none" ? (
                    <ConnectSheetRecapCard />
                  ) : dataSource === "demo" ? (
                    <DemoModeSignInCard />
                  ) : null}
                </div>
              )}
            </div>
          )}
      </section>
    </PageContainer>
  );
}
