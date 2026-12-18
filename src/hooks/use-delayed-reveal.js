// Holds secondary content back for a moment so the main thing settles first.
// Lifters who ask for reduced motion get it at once, with no wait.
import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";

/**
 * @param {boolean} enabled - False shows the content straight away.
 * @param {number} delayMs - How long to hold it back.
 * @returns {boolean} Whether the content should be visible yet.
 */
export function useDelayedReveal(enabled, delayMs) {
  const prefersReducedMotion = useReducedMotion();
  const [isRevealed, setIsRevealed] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;
    const timerId = window.setTimeout(
      () => setIsRevealed(true),
      prefersReducedMotion ? 0 : delayMs,
    );
    return () => window.clearTimeout(timerId);
  }, [enabled, delayMs, prefersReducedMotion]);

  return !enabled || isRevealed;
}

// Pair with useDelayedReveal. Space stays reserved while hidden, so nothing
// shifts, and hidden links can't be clicked.
export const REVEAL_CLASSES = {
  base: "transition-all duration-700 ease-out motion-reduce:transition-none",
  visible: "translate-y-0 opacity-100",
  hidden:
    "pointer-events-none translate-y-2 opacity-0 motion-reduce:translate-y-0",
};
