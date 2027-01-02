// The entrance the newer recap cards share: rise and fade in once the card is
// the one on screen. Older cards spell their own springs out.

import { motion } from "motion/react";

/**
 * @param {Object} props
 * @param {boolean} props.isActive - Whether this card is the one on screen.
 * @param {number} [props.delay] - Seconds after the card becomes active.
 * @param {boolean} [props.pop] - Scale up rather than rise, for a headline.
 */
export function Reveal({ isActive, delay = 0, pop = false, ...props }) {
  const hidden = pop ? { opacity: 0, scale: 0.7 } : { opacity: 0, y: 14 };
  return (
    <motion.div
      initial={hidden}
      animate={isActive ? { opacity: 1, scale: 1, y: 0 } : hidden}
      transition={{
        type: "spring",
        stiffness: 200,
        damping: 18,
        delay: isActive ? delay : 0,
      }}
      {...props}
    />
  );
}
