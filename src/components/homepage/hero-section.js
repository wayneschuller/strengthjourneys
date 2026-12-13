/**
 * Landing-page hero for Strength Journeys.
 * Keep the CTA branching aligned with auth + sheet-link state so setup and
 * import actions feel consistent with the rest of the onboarding flow.
 *
 * Positioning note: the Google Sheet is the *guarantee*, not the *demo*. It is
 * stated once, permanently, in the strip under the showcase rather than given
 * slides of its own — a picture of raw spreadsheet rows sells the old data-entry
 * chore instead of the log, and burns hero slots doing it. Keep sheet imagery
 * out of the rotation and let every slide show the app working for the lifter.
 *
 * Composition note (Dec 2026 polish): one message stack, read top to bottom.
 * Pill, headline, one sentence, a row of plain facts, two buttons, one real
 * lifter's words. A rotating slogan band used to sit above the pill, which gave
 * a stranger three competing first lines; keep the stack to one voice.
 */

import { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Upload, ArrowRight, ArrowDown, Check } from "lucide-react";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import { GOOGLE_SHEETS_ICON_URL } from "@/lib/sheet/google-sheets-icon";
import { openSheetSetupDialog } from "@/lib/sheet/open-sheet-setup";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { gaEvent, GA_EVENT_TAGS } from "@/lib/analytics/analytics";
import { Button } from "@/components/ui/button";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import styles from "./hero-section.module.css";

// Plain facts a stranger weighs before signing in, each one true today. The
// apps are named because a lifter recognising their own app is what makes the
// import story land, and those are the words people search for.
const HERO_FACTS = [
  "Free forever",
  "Try every tool without signing in",
  "Imports Hevy, Strong and Wodify",
  "Open source",
];

/**
 * Landing page hero section: the headline stack and primary CTAs beside the
 * product showcase.
 *
 * @param {Object} props - No props.
 */
export function HeroSection() {
  return (
    <div className="pt-6 md:pt-10">
      <div className="grid grid-cols-1 items-center gap-10 xl:grid-cols-2 xl:gap-14">
        <div>
          {/* The text column only sits beside the showcase from xl, so it stays
              centred until then. Left-aligning it any earlier strands it above a
              centred showcase. */}
          <div className="flex justify-center xl:justify-start">
            <a
              href="#free-tools"
              className="bg-background/85 text-muted-foreground hover:text-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium shadow-sm transition-colors"
            >
              <span
                className="bg-chart-2 h-1.5 w-1.5 rounded-full"
                aria-hidden
              />
              Free barbell log, plus a full rack of free tools
              <ArrowRight className="h-3 w-3" aria-hidden />
            </a>
          </div>
          <h1 className="mt-5 mb-5 text-center text-[min(9vw,2.25rem)] leading-[1.08] font-extrabold tracking-tight text-balance md:text-5xl xl:text-left">
            Every Barbell Set You&rsquo;ve Ever Lifted, in One Place{" "}
            <span className="relative inline-block whitespace-nowrap">
              You&rsquo;ll Never Lose.
              <svg
                aria-hidden="true"
                viewBox="0 0 100 12"
                preserveAspectRatio="none"
                className="text-chart-2 pointer-events-none absolute -bottom-[0.18em] left-0 h-[0.23em] w-full overflow-visible"
              >
                <path
                  className={styles.underline}
                  pathLength="1"
                  d="M2 8.5 C 20 5.5, 45 4, 62 5.2 S 90 6.5, 98 3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </span>
          </h1>
          <p className="text-muted-foreground mx-auto mb-6 max-w-xl text-center text-base leading-relaxed text-pretty md:text-lg xl:mx-0 xl:text-left">
            Log today&rsquo;s session in seconds, watch your estimated one rep
            max climb, and keep the whole history in a Google Sheet you own.
          </p>
          <ul className="text-muted-foreground mx-auto mb-8 flex max-w-xl flex-wrap justify-center gap-x-5 gap-y-2 text-sm xl:mx-0 xl:justify-start">
            {HERO_FACTS.map((fact) => (
              <li key={fact} className="inline-flex items-center gap-1.5">
                <Check className="text-chart-2 h-4 w-4 shrink-0" aria-hidden />
                {fact}
              </li>
            ))}
          </ul>
          <HeroPrimaryCta />
          <HeroLifterQuote />
        </div>
        <ProductShowcase />
      </div>
    </div>
  );
}

// One real lifter's words under the buttons, where a stranger decides. It stands
// in for the user count other landing pages put here: we would rather quote a
// person than round up a number. It links down to the full set, whose anchor
// (#what-lifters-say) lives on a wrapper in pages/index.js.
function HeroLifterQuote() {
  return (
    // mt-10 less the link's -m-2 hit area keeps the gap above the quote at 2rem.
    <div className="mt-10 flex justify-center xl:justify-start">
      <a
        href="#what-lifters-say"
        className="group focus-visible:ring-ring -m-2 flex items-center gap-3 rounded-2xl border border-amber-500/15 bg-amber-50/80 p-3 shadow-sm transition-colors hover:bg-amber-100/80 focus-visible:ring-2 focus-visible:outline-none dark:bg-amber-400/5 dark:hover:bg-amber-400/10"
      >
        <Image
          src="/avatars/avatar_stacey.jpg"
          alt=""
          width={48}
          height={48}
          className="ring-background size-12 shrink-0 rounded-full object-cover ring-2"
        />
        <figure className="text-left text-sm leading-snug">
          <blockquote className="text-foreground decoration-foreground/30 font-medium underline-offset-4 group-hover:underline">
            <span
              aria-hidden="true"
              className="mr-0.5 align-middle font-serif text-2xl leading-none text-amber-600 dark:text-amber-400"
            >
              &ldquo;
            </span>
            I feel like I&rsquo;m getting rewarded for going to the gym.
            <span
              aria-hidden="true"
              className="ml-0.5 align-middle font-serif text-2xl leading-none text-amber-600 dark:text-amber-400"
            >
              &rdquo;
            </span>
          </blockquote>
          <figcaption className="text-muted-foreground group-hover:text-foreground inline-flex items-center gap-1 transition-colors">
            Stacey, 32, gym enthusiast
            <ArrowDown
              className="h-3.5 w-3.5 transition-transform group-hover:translate-y-0.5"
              aria-hidden
            />
            <span className="sr-only">. Read more from lifters below.</span>
          </figcaption>
        </figure>
      </a>
    </div>
  );
}

// Internal helper: prominent hero CTA area for unauthenticated visitors and
// authenticated demo-mode users who still need to set up a sheet.
function HeroPrimaryCta() {
  const { status: authStatus } = useSession();
  const { dataSource, sheetInfo } = useUserLiftingData();

  if (isOwnData(dataSource)) return null;

  // Treat "loading" the same as "unauthenticated" — this matches SSR output so
  // there's no hydration mismatch, then React updates once auth resolves.
  const isAuthed = authStatus === "authenticated";
  const hasSsid = isAuthed && !!sheetInfo?.ssid;
  const importCtaLabel = hasSsid
    ? "Import More Lifting History"
    : "Import From Another App";

  // The facts row above carries what the small print under each button used to
  // say, so the buttons stand alone and line up. Stacked full width on phones,
  // side by side from sm.
  return (
    <div className="flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-center xl:justify-start">
      {isAuthed ? (
        <Button
          size="lg"
          className="w-full hover:ring-2 sm:w-auto"
          onClick={() => {
            openSheetSetupDialog("bootstrap");
          }}
        >
          <img
            src={GOOGLE_SHEETS_ICON_URL}
            alt=""
            className="h-5 w-5 shrink-0"
            aria-hidden
          />
          Set Up Your Free Lifting Log
        </Button>
      ) : (
        <GoogleSignInButton
          size="lg"
          className="w-full hover:ring-2 sm:w-auto"
          cta="hero"
        >
          <span className="hidden sm:inline">Start Your Strength Journey</span>
          <span className="sm:hidden">Start Your Journey</span>
        </GoogleSignInButton>
      )}
      <Button
        variant="outline"
        size="lg"
        className="w-full sm:w-auto"
        asChild
        onClick={() => gaEvent(GA_EVENT_TAGS.HERO_IMPORT_CLICK, { page: "/" })}
      >
        <Link
          href={{
            pathname: "/import",
            query: { from: "hero", returnTo: "/" },
          }}
        >
          <Upload className="mr-2 h-4 w-4" />
          {importCtaLabel}
        </Link>
      </Button>
    </div>
  );
}

const SLIDE_DURATION = 5000; // ms per slide

// Product-only rotation. Order is deliberate: the log is what a lifter touches
// every session, so it leads; the all-time chart is the payoff for logging; then
// free tools a stranger can try right now; then the depth behind them. Each slide
// links to the feature it shows, so the showcase doubles as a way into the product.
//
// The slides are real captures of a real training history, each in a different
// theme, because a decade of data sells what sample data cannot and the themes
// are a reward lifters earn. Weights are shown in lb for our mostly US audience.
// To add a feature, drop a 16:9 WebP in /public and add an entry. Keep
// tabLabel to one short word: six of them share a phone-width row.
const SHOWCASE_SLIDES = [
  {
    src: "/hero-log.webp",
    glow: "bg-emerald-500/30",
    alt: "Workout log in the Evergreen theme showing a deadlift session building to a lifetime best single of 463 pounds, with the lifter's notes and personal record badges",
    caption: "More time lifting, less time logging",
    tabLabel: "Log",
    themeName: "Evergreen",
    href: "/log",
    linkLabel: "Explore the live demo",
  },
  {
    src: "/hero-all-time-chart.webp",
    glow: "bg-sky-500/30",
    alt: "Blueprint Dark theme chart of estimated one rep max for squat, bench and deadlift from 2014 to 2026, with five meets marked by gold medals",
    caption: "Twelve years of lifting, every meet marked in gold",
    tabLabel: "Progress",
    themeName: "Blueprint Dark",
    href: "/visualizer",
    linkLabel: "Open the strength visualizer",
  },
  {
    src: "/hero-how-strong.webp",
    glow: "bg-indigo-500/30",
    alt: "How Strong Am I page in the Starry Night Dark theme, with four percentile rings and a strength story beside them",
    caption: "See how strong you really are. Free, no sign-in",
    tabLabel: "Strength",
    themeName: "Starry Night Dark",
    href: "/how-strong-am-i",
    linkLabel: "Try How Strong Am I?",
  },
  {
    src: "/hero-plate-milestones.webp",
    glow: "bg-amber-500/30",
    alt: "Plate Milestones page in the Neo Brutalism theme, showing one to four plates earned across press, bench, squat and deadlift, with the date of each",
    caption: "Plates get dates. Free, no sign-in",
    tabLabel: "Plates",
    themeName: "Neo Brutalism",
    href: "/plate-milestones",
    linkLabel: "Check your plate milestones",
  },
  {
    src: "/hero-lift-explorer.webp",
    glow: "bg-rose-500/30",
    alt: "Lift Explorer in the Retro Arcade theme, with an illustrated tile for each barbell lift",
    caption: "Every lift you train, with a guide of its own",
    tabLabel: "Lifts",
    themeName: "Retro Arcade",
    href: "/lift-explorer",
    linkLabel: "Open the lift explorer",
  },
  {
    src: "/hero-ai-coach.webp",
    glow: "bg-violet-500/30",
    alt: "AI Lifting Assistant in the Retro Arcade Dark theme, with a robot coach greeting the athlete above a message box and suggested questions",
    caption: "An AI coach who reads your training",
    tabLabel: "Coach",
    themeName: "Retro Arcade Dark",
    href: "/ai-lifting-assistant",
    linkLabel: "Talk to the AI coach",
  },
];

// Show a slide and mount the one after it, so its image is already loaded by the
// time the crossfade reaches it instead of fading in over an empty frame. Slides
// stay mounted once seen, which keeps the first paint to two images.
function showSlide(previous, nextIndex) {
  return {
    index: nextIndex,
    mounted: new Set(previous.mounted)
      .add(nextIndex)
      .add((nextIndex + 1) % SHOWCASE_SLIDES.length),
  };
}

/**
 * Product screenshot slideshow for the hero. Crossfades real captures in the
 * frame, with a row of named tabs underneath, then the caption (never over the
 * screenshot), then a data-ownership strip.
 *
 * Auto-advance pauses on hover/focus and is disabled entirely under
 * prefers-reduced-motion, where the tabs become the only way to change slide.
 * The active tab's bar fills over the slide's time as a quiet countdown.
 *
 * @param {Object} props - No props.
 */
export default function ProductShowcase() {
  const [{ index, mounted }, setShow] = useState(() =>
    showSlide({ mounted: [] }, 0),
  );
  const [isPaused, setIsPaused] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  // One timeout per slide rather than a free-running interval, so a tab click
  // or the end of a hover pause gives the slide its full time again, in step
  // with the tab bar, which restarts at the same moments.
  useEffect(() => {
    if (prefersReducedMotion || isPaused) return;
    const timer = setTimeout(() => {
      setShow((previous) =>
        showSlide(previous, (previous.index + 1) % SHOWCASE_SLIDES.length),
      );
    }, SLIDE_DURATION);
    return () => clearTimeout(timer);
  }, [prefersReducedMotion, isPaused, index]);

  const handleSlideClick = useCallback((href) => {
    gaEvent(GA_EVENT_TAGS.HERO_DEMO_CLICK, { page: "/", destination: href });
  }, []);

  const slide = SHOWCASE_SLIDES[index];

  return (
    <div className="relative isolate flex flex-col items-center gap-3 md:py-4">
      <Link
        href={slide.href}
        onClick={() => handleSlideClick(slide.href)}
        aria-label={`${slide.linkLabel}: ${slide.caption}`}
        className="ring-primary/60 relative isolate block w-full max-w-2xl rounded-2xl transition hover:ring-2 focus-visible:ring-2 focus-visible:outline-none"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onFocus={() => setIsPaused(true)}
        onBlur={() => setIsPaused(false)}
      >
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-1 -z-10 rounded-3xl blur-2xl motion-safe:transition-colors motion-safe:duration-700 md:blur-3xl",
            slide.glow,
          )}
        />
        <div className="border-border/60 bg-card relative aspect-video w-full overflow-hidden rounded-2xl border shadow-lg">
          {SHOWCASE_SLIDES.map(
            (item, i) =>
              mounted.has(i) && (
                <motion.div
                  key={item.src}
                  initial={false}
                  animate={{ opacity: i === index ? 1 : 0 }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.7,
                    ease: "easeInOut",
                  }}
                  className="absolute inset-0"
                >
                  <Image
                    src={item.src}
                    alt={i === index ? item.alt : ""}
                    fill
                    sizes="(max-width: 672px) 100vw, 672px"
                    className="object-cover"
                    priority={i === 0}
                  />
                </motion.div>
              ),
          )}
        </div>
      </Link>

      {/* Controls and the ownership strip live outside the link so the tabs stay
          independently operable. The caption sits here too, since the old floating
          pill covered part of every screenshot and most of a phone-sized one. The
          Google Sheet claim reads as a caption to the whole showcase: "everything
          you just saw is stored in your own sheet", on screen the whole rotation. */}
      <div className="flex w-full max-w-2xl flex-col items-center gap-3">
        <div className="flex items-start justify-center gap-0.5 sm:gap-2">
          {SHOWCASE_SLIDES.map((item, i) => (
            <ShowcaseTab
              key={item.src}
              label={item.tabLabel}
              caption={item.caption}
              isActive={i === index}
              isRunning={!isPaused && !prefersReducedMotion}
              onSelect={() => setShow((previous) => showSlide(previous, i))}
            />
          ))}
        </div>
        <p className="min-h-11 text-center text-sm font-semibold text-balance sm:min-h-6 md:text-base">
          {slide.caption}
          <span className="text-muted-foreground ml-2 text-xs font-medium whitespace-nowrap">
            {slide.themeName} theme
          </span>
        </p>
        <div className="flex flex-col items-center gap-x-4 gap-y-1 sm:flex-row sm:justify-center">
          <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium">
            <img
              src={GOOGLE_SHEETS_ICON_URL}
              alt=""
              className="h-4 w-4 shrink-0"
              aria-hidden
            />
            Stored in a Google Sheet you own
          </span>
          <Link
            href={slide.href}
            onClick={() => handleSlideClick(slide.href)}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs font-medium underline-offset-4 transition-colors hover:underline"
          >
            {slide.linkLabel}
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * One named tab under the showcase, with a hairline bar beneath its label.
 * The active tab's bar fills over the slide's time while autoplay runs, and
 * shows full and still while paused or under reduced motion. The bar is only a
 * picture of the timer: the slide changes on ProductShowcase's timeout, never
 * on this animation, because the global reduced-motion rule shortens every
 * animation to nothing.
 *
 * @param {Object} props
 * @param {string} props.label - One-word tab name.
 * @param {string} props.caption - The slide's caption, for the accessible name.
 * @param {boolean} props.isActive - Whether this tab's slide is showing.
 * @param {boolean} props.isRunning - Whether autoplay is counting down now.
 * @param {() => void} props.onSelect - Shows this tab's slide.
 */
function ShowcaseTab({ label, caption, isActive, isRunning, onSelect }) {
  return (
    <button
      type="button"
      aria-label={`${label}: ${caption}`}
      aria-current={isActive}
      onClick={onSelect}
      className={cn(
        "flex min-w-11 flex-col items-stretch gap-1.5 rounded-sm px-1.5 pt-1 pb-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none sm:min-w-14 sm:px-2 sm:text-sm",
        isActive
          ? "text-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      <span className="text-center">{label}</span>
      <span
        className="bg-foreground/10 block h-0.5 w-full overflow-hidden rounded-full"
        aria-hidden
      >
        {isActive && (
          // Adding the animation to a fresh or resumed bar starts it from empty,
          // the same moment the showcase's timeout restarts.
          <span
            className="bg-foreground/70 block h-full w-full origin-left rounded-full"
            style={
              isRunning
                ? {
                    animation: `showcase-tab-fill ${SLIDE_DURATION}ms linear forwards`,
                  }
                : undefined
            }
          />
        )}
      </span>
    </button>
  );
}
