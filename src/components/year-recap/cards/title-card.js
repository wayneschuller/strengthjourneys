import { motion } from "motion/react";
import { useSession } from "next-auth/react";
import { getLiftArtwork, LiftArtworkImage } from "@/components/lift-artwork";

const TOP_LIFTS = ["Back Squat", "Bench Press"];
const BOTTOM_LIFTS = ["Deadlift", "Strict Press"];

// Corners: top-left, top-right, bottom-left, bottom-right
const CORNER_OFFSET = 64;
const cornerVariants = {
  hidden: (i) => {
    const corners = [
      { x: -CORNER_OFFSET, y: -CORNER_OFFSET },
      { x: CORNER_OFFSET, y: -CORNER_OFFSET },
      { x: -CORNER_OFFSET, y: CORNER_OFFSET },
      { x: CORNER_OFFSET, y: CORNER_OFFSET },
    ];
    const c = corners[i];
    return { x: c.x, y: c.y, opacity: 0, scale: 0.6 };
  },
  visible: (i) => ({
    x: 0,
    y: 0,
    opacity: 1,
    scale: 1,
    transition: {
      type: "spring",
      stiffness: 220,
      damping: 20,
      delay: i * 0.08,
    },
  }),
};

const wordVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: (i) => ({
    opacity: 1,
    y: 0,
    transition: {
      type: "spring",
      stiffness: 200,
      damping: 22,
      delay: 0.4 + i * 0.12,
    },
  }),
};

const yearVariants = {
  hidden: { opacity: 0, scale: 0.8 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: {
      type: "spring",
      stiffness: 180,
      damping: 16,
      delay: 0.75,
    },
  },
};

const ICON_BG_COLORS = [
  "bg-chart-1/20 ring-1 ring-chart-1/50",
  "bg-chart-2/20 ring-1 ring-chart-2/50",
  "bg-chart-3/20 ring-1 ring-chart-3/50",
  "bg-chart-4/20 ring-1 ring-chart-4/50",
];

// Animated corner icon that displays a lift SVG image in a colored rounded box.
function CornerIcon({ liftType, index, isActive, variants }) {
  return (
    <motion.div
      key={liftType}
      initial="hidden"
      animate={isActive ? "visible" : "hidden"}
      variants={variants}
      custom={index}
      // A solid plate under the tint, so the card's glow does not show through
      // the drawing.
      className="bg-card rounded-lg"
    >
      <div className={`rounded-lg p-2 ${ICON_BG_COLORS[index]}`}>
        <motion.div
          initial={{ scale: 0.92 }}
          animate={isActive ? { scale: 1 } : { scale: 0.92 }}
          transition={{
            type: "spring",
            stiffness: 140,
            damping: 14,
            delay: isActive ? 0.35 + index * 0.05 : 0,
          }}
        >
          <LiftArtworkImage
            src={getLiftArtwork(liftType)}
            alt=""
            aria-hidden
            // The drawings are 5:3, so pin the height and let width follow
            // rather than squashing them into a square.
            className="h-[4.5rem] w-auto object-contain"
          />
        </motion.div>
      </div>
    </motion.div>
  );
}

/**
 * The athlete's first name from their Google profile, for "Wayne's Strength
 * Unwrapped". Null when signed out or when the name is missing or long enough
 * to crowd the title.
 * @param {Object|null} session - From useSession().
 * @returns {string|null}
 */
export function getRecapFirstName(session) {
  const first = session?.user?.name?.trim().split(/\s+/)[0];
  if (!first || first.length > 14) return null;
  return first;
}

/**
 * Opening recap slide displaying the "Strength Unwrapped" title and recap year, flanked by four animated lift icons.
 * Each lift icon springs in from its corner when the slide becomes active.
 * @param {Object} props
 * @param {number|string} props.year - The recap year shown in large type below the title.
 * @param {boolean} props.isDemo - Whether the card is being shown in demo mode.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function TitleCard({ year, isDemo, isActive = true }) {
  const { data: session } = useSession();
  const firstName = isDemo ? null : getRecapFirstName(session);

  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <div className="mb-8 flex justify-center gap-5">
        {TOP_LIFTS.map((liftType, i) => (
          <CornerIcon
            key={liftType}
            liftType={liftType}
            index={i}
            isActive={isActive}
            variants={cornerVariants}
          />
        ))}
      </div>
      <h2 className="text-3xl leading-tight font-bold tracking-tight [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.06))] md:text-5xl">
        <span className="block">
          {firstName && (
            <motion.span
              variants={wordVariants}
              initial="hidden"
              animate={isActive ? "visible" : "hidden"}
              custom={-1}
              className="text-muted-foreground mb-1 block text-xl font-semibold md:text-2xl"
            >
              {firstName}&apos;s
            </motion.span>
          )}
          <motion.span
            variants={wordVariants}
            initial="hidden"
            animate={isActive ? "visible" : "hidden"}
            custom={0}
            className="block"
          >
            Strength
          </motion.span>
          <motion.span
            variants={wordVariants}
            initial="hidden"
            animate={isActive ? "visible" : "hidden"}
            custom={1}
            className="block"
          >
            Unwrapped
          </motion.span>
          <motion.span
            variants={yearVariants}
            initial="hidden"
            animate={isActive ? "visible" : "hidden"}
            className="recap-year text-chart-4 mt-1 block text-4xl font-extrabold tracking-tight drop-shadow-sm md:text-7xl"
          >
            {year}
          </motion.span>
        </span>
      </h2>
      <div className="mt-8 flex justify-center gap-5">
        {BOTTOM_LIFTS.map((liftType, i) => (
          <CornerIcon
            key={liftType}
            liftType={liftType}
            index={i + 2}
            isActive={isActive}
            variants={cornerVariants}
          />
        ))}
      </div>
    </div>
  );
}
