/**
 * The greeting leads the dashboard. Let the underline finish before the
 * daily training story appears underneath, without moving the cards.
 */
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

import { devLog } from "@/lib/processing-utils";

// StoryOfTheDay uses the same timing to avoid counting unseen stories.
export const STORY_REVEAL_DELAY_SECONDS = 1.8;
export const STORY_REVEAL_JITTER_SECONDS = 0.3;

/*
 * Why the reveal is driven by state, not by motion's `initial` plus a delay:
 * the home page wraps the dashboard in <AnimatePresence initial={false}>,
 * which tells every motion element inside it to skip its initial values and
 * render straight at `animate`. A delayed fade written as initial/animate
 * therefore showed the story at once. Animating towards a value that only
 * changes when a timer fires works whatever wraps the dashboard.
 */

/**
 * @param {Object} props
 * @param {boolean} [props.isStoryReady=false] - True once the headline cards
 *   are on screen. The reveal delay counts from here, not from page load, so
 *   a slow sheet load cannot eat into the cards' time alone.
 */
export function DashboardGreeting({
  quip,
  firstName,
  isStoryReady = false,
  children,
}) {
  const prefersReducedMotion = useReducedMotion();
  const [before = "", after = ""] = quip.split("{name}");
  const hasStory = !!children;
  const [isRevealed, setIsRevealed] = useState(false);

  // One timer drives the reveal and the development log, so the console says
  // exactly when the story appears.
  useEffect(() => {
    if (!isStoryReady || !hasStory) return;
    const startedAt = performance.now();
    // Picked here rather than in render so each visit gets its own wait.
    const delaySeconds =
      STORY_REVEAL_DELAY_SECONDS +
      (Math.random() * 2 - 1) * STORY_REVEAL_JITTER_SECONDS;
    devLog(
      `Story of the day: cards are on screen, story in ${delaySeconds.toFixed(1)}s`,
    );
    const timer = setTimeout(() => {
      setIsRevealed(true);
      devLog(
        `Story of the day: revealed after ${((performance.now() - startedAt) / 1000).toFixed(1)}s`,
      );
    }, delaySeconds * 1000);
    return () => clearTimeout(timer);
  }, [isStoryReady, hasStory]);

  return (
    <div className="flex w-full min-w-0 flex-col items-start gap-2.5 lg:flex-row lg:items-center lg:gap-5">
      {/* No name (anonymous import, or the session still loading): no
          greeting, but the story below keeps its delayed reveal. */}
      {firstName && (
        <motion.h1
          className="max-w-full shrink-0 text-2xl leading-tight font-semibold tracking-tight text-balance wrap-anywhere sm:text-3xl lg:text-[2rem]"
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        >
          {before}
          <MarkedName name={firstName} />
          {after}
        </motion.h1>
      )}

      {isStoryReady && children && (
        <motion.div
          className="hidden w-full min-w-0 has-[[data-story-line]]:block lg:flex-1"
          inert={!isRevealed}
          initial={false}
          animate={{
            opacity: isRevealed ? 1 : 0,
            y: isRevealed || prefersReducedMotion ? 0 : 4,
          }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.45 }}
        >
          {children}
        </motion.div>
      )}
    </div>
  );
}

// A loose, slightly uphill marker stroke under the name, drawn left to right
// once the greeting has landed.
function MarkedName({ name }) {
  // Set after mount for the same reason as the story's reveal: the page's
  // AnimatePresence would otherwise skip the stroke straight to drawn.
  const [isDrawn, setIsDrawn] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsDrawn(true), 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <span className="relative inline-block max-w-full font-bold">
      {name}
      <svg
        aria-hidden
        viewBox="0 0 100 12"
        preserveAspectRatio="none"
        className="text-primary/70 pointer-events-none absolute -bottom-1.5 left-[-4%] h-2.5 w-[108%] overflow-visible"
      >
        <motion.h1ath
          d="M2 8.5 C 20 5.5, 45 4, 62 5.2 S 90 6.5, 98 3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          initial={false}
          animate={{ pathLength: isDrawn ? 1 : 0 }}
          transition={{ delay: 0.45, duration: 0.7, ease: [0.65, 0, 0.35, 1] }}
        />
      </svg>
    </span>
  );
}
