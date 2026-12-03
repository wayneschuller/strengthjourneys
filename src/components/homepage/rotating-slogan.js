/**
 * The landing page's rotating slogan, in the orange it has always worn.
 *
 * It rode above the hero for years; in the Dec 2026 polish it moved down to
 * sign off the page between the testimonials and the closing card, where it
 * speaks in our own voice after the lifters have spoken in theirs, and no longer
 * competes with the headline. It crossfades rather than slides, so a glance
 * never catches two half slogans.
 *
 * A few lines now live as fixed copy elsewhere on the landing page and are left
 * out here so the page never says one thing twice: "More time lifting, less
 * time logging" (the log slide's caption), "Built by lifters, for lifters" (the
 * testimonials' subtitle) and "Progress you can see, not just feel" (the
 * Strength Visualizer card).
 */

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { cn } from "@/lib/utils";

// The first line is fixed and always opens; the rest are shuffled per visit.
const SLOGANS = [
  "See gains. Break records. Lift with confidence.",
  "Effortless tracking and insights for serious lifters.",
  "Your lifting data, secured forever, right in your Google Sheet.",
  "Free and open source.",
  "Lift for yourself. Build strength, not comparisons.",
  "For barbell weirdos.",
  "Never lose your lifting data again. It's your Google Sheet.",
  "Train hard. Let your data tell the story.",
  "Your strength journey, visualized in minutes.",
  "From spreadsheet rows to PR momentum.",
  "Own your numbers. Own your training.",
  "Merge your fitness app exports into one Google Sheet you own.",
  "Hevy, Strong, Wodify, BTWB, spreadsheets: one lifting timeline.",
  "Your training history deserves a permanent home.",
  "Simple logging. Serious lifting insights.",
  "Turn every session into measurable progress.",
  "Clarity for your next block of training.",
  "The bar doesn't lie, and neither does your data.",
  "Built to keep lifters consistent for the long haul.",
];

const SLOGAN_DURATION_MS = 6000;

/**
 * One large orange line that changes every six seconds. Pauses while hovered;
 * under reduced motion it holds the first slogan.
 *
 * @param {Object} props
 * @param {string} [props.className] - Extra classes for the wrapper.
 */
export function RotatingSlogan({ className }) {
  // The server render and the first client render both show the authored order,
  // so the shuffle waits for the first change of slogan, which is client-only.
  const [order, setOrder] = useState(SLOGANS);
  const [index, setIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const hasShuffledRef = useRef(false);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (prefersReducedMotion || isPaused) return;
    const timer = setTimeout(() => {
      if (!hasShuffledRef.current) {
        hasShuffledRef.current = true;
        const [first, ...rest] = SLOGANS;
        setOrder([first, ...shuffle(rest)]);
      }
      setIndex((current) => (current + 1) % SLOGANS.length);
    }, SLOGAN_DURATION_MS);
    return () => clearTimeout(timer);
  }, [prefersReducedMotion, isPaused, index]);

  const slogan = order[index];

  return (
    // Height is reserved for two lines so the closing card below holds still
    // whichever slogan is showing.
    <div
      className={cn(
        "flex min-h-[4.5rem] items-center justify-center px-2 md:min-h-[5.5rem]",
        className,
      )}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={slogan}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.5 }}
          // Amber 600 on light grounds keeps large-text contrast; 500 reads
          // brighter on dark ones.
          className="max-w-3xl text-center text-2xl leading-tight font-medium tracking-tight text-balance text-amber-600 md:text-4xl dark:text-amber-500"
        >
          {slogan}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

// Fisher-Yates shuffle into a new array.
function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
