/**
 * Renders the loading sequence for a warm-up set. The diagram intentionally
 * keeps one-sided loading simple, while the animation supplies enough depth
 * and motion to make each plate change feel like a real barbell setup.
 *
 * Motion here is meant to be informative rather than decorative: when the
 * caller supplies the previous set's loading, only the plates you actually walk
 * over and add animate in. Plates already on the bar are simply there.
 *
 * The assembly itself is hidden from screen readers - it restates loading that
 * the card already gives in text - while the per-side plate list stays readable.
 */

import { useDebounceValue } from "usehooks-ts";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { FULL_PLATE_DIAMETER, getPlateDimensions } from "@/lib/warmups";

const BAR_STYLE = {
  background:
    "linear-gradient(180deg, #f8fafc 0%, #94a3b8 18%, #334155 48%, #cbd5e1 76%, #475569 100%)",
};

// Steel reads the same in either theme, but the shadow that seats it on the
// card does not: a slate drop shadow vanishes against a dark surface.
const BAR_SHADOW =
  "shadow-[0_2px_5px_rgb(15_23_42/0.3),inset_0_1px_rgb(255_255_255/0.7)] " +
  "dark:shadow-[0_2px_6px_rgb(0_0_0/0.6),inset_0_1px_rgb(255_255_255/0.5)]";

// Likewise the plate edge: a near-black border disappears on a dark card, so
// the discs need a light rim there to keep their separation.
const PLATE_SHADOW =
  "border-slate-950/25 shadow-[2px_3px_5px_rgb(15_23_42/0.3),inset_1px_0_rgb(255_255_255/0.55),inset_-2px_0_rgb(15_23_42/0.2)] " +
  "dark:border-slate-100/30 dark:shadow-[2px_3px_6px_rgb(0_0_0/0.55),inset_1px_0_rgb(255_255_255/0.35),inset_-2px_0_rgb(0_0_0/0.4)]";

// The legend chip sits inside a line of text, where the plate's drop shadow
// would bleed into the words around it. Keep the rim and the edge highlight,
// which are what make it read as a disc, and drop the cast shadow.
const LEGEND_PLATE_SHADOW =
  "border-slate-950/30 shadow-[inset_1px_0_rgb(255_255_255/0.5)] " +
  "dark:border-slate-100/35 dark:shadow-[inset_1px_0_rgb(255_255_255/0.3)]";

// Diagram geometry, in px, matching the Tailwind classes on the containers.
const DIAGRAM_WIDTH = 224; // w-56
const SLEEVE_ANCHOR = 128; // left-32: where the innermost plate meets the shoulder
const SLEEVE_LENGTH = DIAGRAM_WIDTH - SLEEVE_ANCHOR;
const FULL_PLATE_HEIGHT = 80; // a 450mm disc at full scale
const MIN_PLATE_WIDTH = 5; // a true-to-scale 1.25kg would be too thin to read
const LEGEND_PLATE_HEIGHT = 14; // full-diameter disc, at legend scale
const ANIMATION_SETTLE_MS = 200; // quiet time before the bar reloads itself
const PLATE_GAP = 4;
const TIGHT_PLATE_GAP = 2; // crowded bars close the collars up
const CROWDED_PLATE_COUNT = 5;

/** A pure white plate disappears against a light card, so nudge it to silver. */
export function displayColor(color) {
  return color === "#FFFFFF" ? "#E5E7EB" : color;
}

/**
 * Plate footprint drawn at one scale from the real dimensions, so the sleeve
 * reads like a loaded bar: the four coded plates share a diameter and separate
 * themselves by thickness, while the change plates step down in both.
 */
function plateGeometry(weight, isMetric) {
  const { diameter, thickness } = getPlateDimensions(weight, isMetric);
  const scale = FULL_PLATE_HEIGHT / FULL_PLATE_DIAMETER;
  const height = Math.round(diameter * scale);
  const width = Math.max(MIN_PLATE_WIDTH, Math.round(thickness * scale));
  return {
    height,
    width,
    // A 2px border would swallow a change plate whole.
    borderWidth: width >= 8 ? 2 : 1,
    radius: Math.max(2, Math.round(height / 20)),
  };
}

/**
 * The legend chip is a miniature of the real disc rather than a plain colour
 * square, so the swatch and the plate on the bar read as the same object.
 * Thickness is exaggerated: at legend scale a true-to-ratio 25kg would be under
 * three pixels wide, which reads as a rendering seam rather than a plate.
 */
function legendGeometry(weight, isMetric) {
  const { diameter, thickness } = getPlateDimensions(weight, isMetric);
  const scale = LEGEND_PLATE_HEIGHT / FULL_PLATE_DIAMETER;
  return {
    height: Math.round(diameter * scale),
    width: Math.max(3, Math.round(thickness * scale * 2)),
  };
}

/**
 * Flatten the per-side breakdown into individual discs, heaviest first, and
 * mark which of them are new relative to the previous set. Within a weight the
 * carried discs sit inboard, so the added ones are the trailing instances.
 *
 * @param {Array} platesPerSide - {weight, color, count} objects for this set
 * @param {Array} [previousPlatesPerSide] - Same shape for the preceding set
 * @param {boolean} isMetric - Whether weights are kg
 * @returns {Array} Individual plates with geometry and an `isNew` flag
 */
function buildLoadedPlates(platesPerSide, previousPlatesPerSide, isMetric) {
  const hasPrevious = Array.isArray(previousPlatesPerSide);
  const carriedByWeight = new Map();
  if (hasPrevious) {
    for (const plate of previousPlatesPerSide) {
      carriedByWeight.set(
        plate.weight,
        (carriedByWeight.get(plate.weight) ?? 0) + plate.count,
      );
    }
  }

  // Sort defensively: a bar loaded small-plate-inboard would be physically wrong.
  return [...platesPerSide]
    .sort((a, b) => b.weight - a.weight)
    .flatMap((plate) => {
      const carried = carriedByWeight.get(plate.weight) ?? 0;
      return Array.from({ length: plate.count }, (_, i) => ({
        ...plate,
        ...plateGeometry(plate.weight, isMetric),
        isNew: !hasPrevious || i >= carried,
      }));
    });
}

/**
 * Visual representation of plates on one side of a barbell
 * @param {Object} props
 * @param {Array} props.platesPerSide - Array of {weight, color, count} objects
 * @param {Array} [props.previousPlatesPerSide] - Previous set's loading; when given, only the added plates animate in
 * @param {number} props.barWeight - Weight of the barbell
 * @param {boolean} props.isMetric - Whether using kg (true) or lb (false)
 * @param {string} props.className - Additional CSS classes
 * @param {boolean} props.hideLabels - Whether to hide the plate labels
 * @param {number} [props.animationDelay] - Base delay (seconds) before this bar joins the cascade
 * @param {string} [props.animationKey] - Changes when the loading changes; replays the whole bar once the value settles
 * @param {boolean} [props.useScrollTrigger] - If true, animate when the card scrolls into view; if false, animate on mount
 */
export function PlateDiagram({
  platesPerSide = [],
  previousPlatesPerSide,
  barWeight,
  isMetric,
  className,
  hideLabels = false,
  animationDelay = 0,
  animationKey,
  useScrollTrigger = false,
}) {
  const unit = isMetric ? "kg" : "lb";

  // Reloading the whole bar on every change is the point: watching the plates
  // go back on is the reward for moving the slider. Replaying it on every
  // intermediate value of a drag is not - that is a strobe. So the replay waits
  // for the value to settle, and while it is still moving the plates update in
  // place with no motion at all.
  const currentKey = animationKey ?? "static";
  const [settledKey] = useDebounceValue(currentKey, ANIMATION_SETTLE_MS);
  const isSettling = settledKey !== currentKey;

  const renderBar = () => (
    <div className="absolute inset-x-2 top-1/2 flex -translate-y-1/2 items-center justify-end">
      <motion.div
        key={settledKey}
        className={cn(
          "relative h-2 w-48 overflow-hidden rounded-full",
          BAR_SHADOW,
        )}
        style={{
          ...BAR_STYLE,
          // Fade the unloaded end so this reads as the loaded half of a barbell.
          maskImage:
            "linear-gradient(90deg, transparent 0%, black 18%, black 100%)",
          WebkitMaskImage:
            "linear-gradient(90deg, transparent 0%, black 18%, black 100%)",
        }}
        initial={{ opacity: 0.7 }}
        animate={{ opacity: [0.7, 1, 0.82] }}
        transition={{ duration: 0.8, delay: animationDelay, ease: "easeOut" }}
      >
        <motion.span
          aria-hidden="true"
          className="absolute inset-y-0 w-10 bg-white/60 blur-sm"
          initial={{ x: -48, opacity: 0 }}
          animate={{ x: 210, opacity: [0, 0.8, 0] }}
          transition={{
            duration: 0.9,
            delay: animationDelay + 0.18,
            ease: "easeInOut",
          }}
        />
        {/* A compact knurl band gives the shaft a tactile power-bar cue without
            turning the symbolic diagram into a photo-realistic illustration. */}
        <span
          aria-hidden="true"
          className="absolute inset-y-0 right-1/4 left-1/4 opacity-35"
          style={{
            backgroundImage:
              "repeating-linear-gradient(135deg, transparent 0 2px, rgb(15 23 42 / 0.55) 2px 3px, transparent 3px 5px)",
          }}
        />
        {/* Subtle powerlifting reference marks, kept generic rather than branded. */}
        <span
          aria-hidden="true"
          className="absolute inset-y-[-1px] left-[43%] w-px bg-slate-950/45"
        />
        <span
          aria-hidden="true"
          className="absolute inset-y-[-1px] left-[47%] w-px bg-slate-950/45"
        />
      </motion.div>
    </div>
  );

  if (platesPerSide.length === 0) {
    return (
      <div className={cn("mt-2 flex flex-col items-end gap-8", className)}>
        {/* Base barbell - same structure as plates version for alignment */}
        {/* The picture restates the loading already written out above the
            diagram, so it is decoration as far as a screen reader is concerned. */}
        <div
          aria-hidden="true"
          className="relative flex min-h-[72px] w-56 items-center justify-end px-2 py-1"
        >
          {renderBar()}
        </div>

        {/* Reserve space for labels to match plates version */}
        {!hideLabels && (
          <div className="text-muted-foreground flex flex-wrap justify-end gap-1 text-xs">
            <span>
              Bar only ({barWeight}
              {unit})
            </span>
          </div>
        )}
      </div>
    );
  }

  const loadedPlates = buildLoadedPlates(
    platesPerSide,
    previousPlatesPerSide,
    isMetric,
  );

  // A heavy top set can ask for more discs than the sleeve has room for. Close
  // the gaps first, then zoom the whole stack out so it always stays on the
  // card instead of spilling over the border.
  const gap =
    loadedPlates.length > CROWDED_PLATE_COUNT ? TIGHT_PLATE_GAP : PLATE_GAP;
  const stackWidth =
    loadedPlates.reduce((total, plate) => total + plate.width, 0) +
    gap * (loadedPlates.length - 1);
  const fitScale = Math.min(1, SLEEVE_LENGTH / stackWidth);

  return (
    <div className={cn("mt-2 flex flex-col items-end gap-8", className)}>
      {/* Base barbell (same as bar-only state) with plates overlaid on the right */}
      <div
        aria-hidden="true"
        className="relative flex min-h-[72px] w-56 items-center justify-end px-2 py-1"
      >
        {/* The shaft remains visible behind the plates so the loading direction is clear. */}
        {renderBar()}

        {/* Plates stacked over the right-hand side of the bar, vertically centered, with sleeve visible beyond */}
        {/* The innermost plate stays against the same shoulder; added plates
            extend outward to the right, as they do when loading a real bar. */}
        <div
          key={settledKey}
          className="absolute top-1/2 left-32 -translate-y-1/2"
        >
          <div
            className="flex items-center"
            style={{
              gap: `${gap}px`,
              transform: `scale(${fitScale})`,
              transformOrigin: "left center",
            }}
          >
            {loadedPlates.map((plate, idx) => {
              const plateColor = displayColor(plate.color);
              // Every plate goes back on the bar, outermost last, so the discs
              // you add land as the punchline of the sequence rather than
              // needing a separate stagger of their own.
              const delay = animationDelay + idx * 0.06;
              const rest = { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 };
              const transition = {
                duration: 0.42,
                delay,
                ease: [0.22, 1, 0.36, 1],
              };

              return (
                <motion.div
                  key={`${plate.weight}-${idx}`}
                  // Mid-drag the loading changes in place; the reload waits.
                  initial={
                    isSettling
                      ? false
                      : { x: 26, y: -6, rotate: 4, scale: 0.86, opacity: 0 }
                  }
                  {...(useScrollTrigger
                    ? {
                        whileInView: rest,
                        viewport: { once: true, margin: "-20px" },
                      }
                    : { animate: rest })}
                  transition={transition}
                  className={cn(
                    "group relative shrink-0 overflow-hidden",
                    PLATE_SHADOW,
                  )}
                  style={{
                    height: `${plate.height}px`,
                    width: `${plate.width}px`,
                    borderRadius: `${plate.radius}px`,
                    borderWidth: `${plate.borderWidth}px`,
                    borderStyle: "solid",
                    background: `linear-gradient(105deg, rgb(255 255 255 / 0.48) 0%, ${plateColor} 24%, ${plateColor} 72%, rgb(15 23 42 / 0.28) 100%)`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 -left-3 w-2/3 -skew-x-12 bg-white/35 blur-[2px]"
                  />
                  {/* A brief flash as the plate lands, so the eye catches which
                      discs changed between one set and the next. */}
                  {plate.isNew && previousPlatesPerSide && !isSettling && (
                    <motion.span
                      aria-hidden="true"
                      className="absolute inset-0 bg-white"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: [0, 0.55, 0] }}
                      transition={{ duration: 0.5, delay, ease: "easeOut" }}
                    />
                  )}
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Plate labels - right-aligned, showing one side only */}
      {!hideLabels && (
        <div className="text-muted-foreground flex flex-wrap justify-end gap-1 text-xs">
          {/* The text above the diagram counts both sides; this counts one, so
              say which without adding a visible label to the design. */}
          <span className="sr-only">Per side:</span>
          {platesPerSide.map((plate, idx) => {
            const chip = legendGeometry(plate.weight, isMetric);
            const plateColor = displayColor(plate.color);
            return (
              <span key={idx} className="flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-block shrink-0 rounded-[1px]",
                    LEGEND_PLATE_SHADOW,
                  )}
                  style={{
                    height: `${chip.height}px`,
                    width: `${chip.width}px`,
                    borderWidth: "1px",
                    borderStyle: "solid",
                    background: `linear-gradient(105deg, rgb(255 255 255 / 0.48) 0%, ${plateColor} 24%, ${plateColor} 72%, rgb(15 23 42 / 0.28) 100%)`,
                  }}
                />
                {plate.count}x {plate.weight}
                {unit}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
