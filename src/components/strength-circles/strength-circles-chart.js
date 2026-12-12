/**
 * StrengthCirclesChart
 *
 * Concentric ring chart visualizing strength percentiles across four universes.
 * Rings are pure SVG; center label is an HTML overlay (enables text wrapping +
 * proper font rendering). Animated via motion/react. Geometry fills the viewBox
 * without clipping: outer radius + half stroke (+ active boost) stays inside.
 *
 * First-visit tutorial: when revealProgressively is on, only General Population
 * is filled. Each inner ring stays a ghost track until the ring outside it
 * reaches UNLOCK_PERCENTILE, so the specialised groups arrive as a reward
 * rather than a finished diagram.
 */

import { journey } from "@/lib/analytics/journey";
import { useId, useEffect, useRef } from "react";
import { Check, LockKeyhole } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";

import { CountUp, formatCountUpInteger } from "@/components/count-up";
import { ordinal } from "@/lib/format-utils";
import { cn } from "@/lib/utils";

// Ring definitions — outer → inner.
// "ofLabel" is used in the center text: "Stronger than X% of the General Population"
const RING_CONFIG = [
  {
    universe: "General Population",
    ofLabel: "of the General Population",
    radius: 156,
    color: "var(--chart-1)",
  },
  {
    universe: "Gym-Goers",
    ofLabel: "of Gym-Goers",
    radius: 134,
    color: "var(--chart-2)",
  },
  {
    universe: "Barbell Lifters",
    ofLabel: "of Barbell Lifters",
    radius: 112,
    color: "var(--chart-3)",
  },
  {
    universe: "Powerlifting Culture",
    ofLabel: "of Powerlifting Culture",
    radius: 90,
    color: "var(--chart-4)",
  },
];

export function getUniverseOfLabel(universe) {
  return (
    RING_CONFIG.find((ring) => ring.universe === universe)?.ofLabel ??
    `of ${universe}`
  );
}

const VIEWBOX_SIZE = 360;
const CENTER = VIEWBOX_SIZE / 2; // 180

// Two-thirds of the group outside this ring. 66 not 67 because the model
// rounds to integers and "beat two thirds" should count on the number we show.
const UNLOCK_PERCENTILE = 66;

function getUnlockedUniverses(percentiles, revealProgressively) {
  if (!revealProgressively) {
    return new Set(RING_CONFIG.map((ring) => ring.universe));
  }

  const unlocked = new Set([RING_CONFIG[0].universe]);
  for (let i = 0; i < RING_CONFIG.length - 1; i++) {
    const previous = percentiles?.[RING_CONFIG[i].universe];
    if (previous == null || previous < UNLOCK_PERCENTILE) break;
    unlocked.add(RING_CONFIG[i + 1].universe);
  }
  return unlocked;
}

// The 22-unit pitch leaves room for the selected arc and a generous hit area.
const TRACK = 16;
const groups = ["general", "gym", "barbell", "powerlifting"];

function DialTicks() {
  return (
    <g
      aria-hidden="true"
      pointerEvents="none"
      stroke="currentColor"
      strokeLinecap="round"
    >
      {Array.from({ length: 100 }, (_, i) => {
        const major = i % 5 === 0;
        return (
          <line
            key={i}
            transform={`rotate(${i * 3.6} 180 180)`}
            x1="180"
            x2="180"
            y1="3"
            y2={major ? 10 : 6}
            strokeWidth={major ? 1.8 : 1}
            opacity={major ? 0.38 : 0.16}
          />
        );
      })}
    </g>
  );
}

function Ring({
  config,
  percentile,
  isActive,
  unlocked,
  onClick,
  onHoverChange,
}) {
  const { radius, color } = config;
  const gradient = useId();
  const reduced = useReducedMotion();
  const value = unlocked ? percentile : 0;
  const circumference = 2 * Math.PI * radius;
  const sweep = { duration: reduced ? 0 : 0.65, ease: "easeOut" };
  const circle = { cx: CENTER, cy: CENTER, r: radius, fill: "none" };

  return (
    <g
      onClick={onClick}
      onMouseEnter={() => onHoverChange(config.universe)}
      onMouseLeave={() => onHoverChange(null)}
      className="cursor-pointer"
      role="button"
      aria-label={
        unlocked
          ? `${config.universe}: ${ordinal(percentile)} percentile`
          : `${config.universe}: locked. Reach ${UNLOCK_PERCENTILE}% in the group outside this ring to reveal it.`
      }
    >
      <defs>
        <linearGradient id={gradient} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop stopColor={`color-mix(in srgb, ${color} 72%, white)`} />
          <stop offset="48%" stopColor={color} />
          <stop
            offset="100%"
            stopColor={`color-mix(in srgb, ${color} 78%, black)`}
          />
        </linearGradient>
      </defs>
      <circle {...circle} stroke="transparent" strokeWidth={22} />
      <circle
        {...circle}
        stroke={unlocked ? color : "currentColor"}
        strokeOpacity={unlocked ? (isActive ? 0.19 : 0.11) : 0.06}
        strokeWidth={TRACK}
      />
      <motion.circle
        {...circle}
        transform="rotate(-90 180 180)"
        stroke={`url(#${gradient})`}
        strokeLinecap="round"
        strokeDasharray={circumference}
        initial={{
          strokeDashoffset: circumference,
          strokeWidth: isActive ? 19 : TRACK,
          opacity: value ? 1 : 0,
        }}
        animate={{
          strokeDashoffset: circumference * (1 - value / 100),
          opacity: !value ? 0 : isActive ? 1 : 0.8,
          strokeWidth: isActive ? 19 : TRACK,
        }}
        transition={{ duration: reduced ? 0 : 0.2, strokeDashoffset: sweep }}
      />
      <motion.g
        style={{ transformOrigin: "50% 50%", transformBox: "view-box" }}
        pointerEvents="none"
        initial={{ rotate: 0, opacity: 0 }}
        animate={{
          rotate: value * 3.6,
          opacity: isActive && value > 0 ? 1 : 0,
        }}
        transition={{
          rotate: sweep,
          opacity: { duration: reduced ? 0 : 0.15 },
        }}
      >
        <circle
          cx={CENTER}
          cy={CENTER - radius}
          r="8"
          fill={color}
          stroke="var(--card)"
          strokeWidth="2"
        />
        <circle cx={CENTER} cy={CENTER - radius} r="3" fill="white" />
      </motion.g>
    </g>
  );
}

// ─── Center label (HTML overlay) ─────────────────────────────────────────────
// Absolutely positioned over the SVG so text inherits the page font. The
// type scales with the chart so the label fits even in a narrow column.

function CenterLabel({ activeUniverse, percentiles }) {
  const config = RING_CONFIG.find((r) => r.universe === activeUniverse);
  const percentile = percentiles?.[activeUniverse] ?? null;
  const hasData = percentile !== null && percentile !== undefined;

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <AnimatePresence mode="wait">
        <motion.div
          key={`${activeUniverse}-${String(hasData)}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="flex w-[44%] flex-col items-center text-center"
        >
          {hasData ? (
            <>
              <span className="text-muted-foreground text-[3.4cqw] leading-tight font-medium">
                Stronger than
              </span>
              <span className="text-foreground mt-0.5 flex items-baseline justify-center leading-none tracking-tighter">
                <CountUp
                  value={percentile}
                  format={formatCountUpInteger}
                  duration={0.85}
                  className="text-[15cqw] font-extrabold tabular-nums"
                />
                <span className="text-[7cqw] font-bold">%</span>
              </span>
              <span
                className="mt-[1cqw] w-[80%] text-[3.45cqw] leading-tight font-semibold text-balance"
                style={{
                  color: `color-mix(in srgb, ${config?.color} 40%, var(--foreground))`,
                }}
              >
                {config?.ofLabel ?? activeUniverse}
              </span>
            </>
          ) : (
            <>
              <span className="text-muted-foreground text-xs">
                Enter a lift
              </span>
              <span className="text-muted-foreground text-xs">
                to see results
              </span>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ─── Legend ───────────────────────────────────────────────────────────────────

function Legend({
  percentiles,
  activeUniverse,
  unlockedUniverses,
  onUniverseChange,
  onUniverseHoverChange,
}) {
  return (
    <div className="mt-3 flex flex-col gap-1">
      {RING_CONFIG.map((config) => {
        const percentile = percentiles?.[config.universe];
        const isActive = config.universe === activeUniverse;
        const unlocked = unlockedUniverses.has(config.universe);

        return (
          <button
            key={config.universe}
            onClick={() => onUniverseChange(config.universe)}
            onMouseEnter={() => onUniverseHoverChange(config.universe)}
            onMouseLeave={() => onUniverseHoverChange(null)}
            type="button"
            aria-pressed={isActive}
            style={{ "--ring-color": config.color }}
            className={cn(
              "focus-visible:ring-ring flex min-h-11 items-center gap-2 rounded-xl border px-2.5 text-left text-sm transition-colors focus-visible:ring-2",
              isActive
                ? "border-[color-mix(in_srgb,var(--ring-color)_40%,transparent)] bg-[color-mix(in_srgb,var(--ring-color)_10%,transparent)] font-semibold"
                : "hover:bg-muted/60 border-transparent",
              !unlocked && !isActive && "text-muted-foreground",
            )}
          >
            <span
              className="size-3 shrink-0 rounded-full border-[3px]"
              style={{ borderColor: config.color }}
            />
            <span className="w-12 shrink-0 font-bold tabular-nums">
              {percentile != null && (unlocked || isActive)
                ? ordinal(percentile)
                : "—"}
            </span>
            <span className="flex-1">{config.universe}</span>
            {!unlocked ? (
              <LockKeyhole className="size-3.5" aria-label="Locked" />
            ) : (
              isActive && <Check className="size-4" aria-hidden />
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─── Main export ──────────────────────────────────────────────────────────────

export function StrengthCirclesChart({
  percentiles,
  activeUniverse,
  onUniverseChange,
  onUniverseHoverChange = () => {},
  showLegend = true,
  showTrustLine = true,
  revealProgressively = false,
}) {
  const unlockedUniverses = getUnlockedUniverses(
    percentiles,
    revealProgressively,
  );

  const count = unlockedUniverses.size;
  const previous = useRef(null);
  useEffect(() => {
    if (revealProgressively && previous.current !== null) {
      for (let i = previous.current; i < count; i++)
        journey("unlock_" + groups[i]);
    }
    previous.current = revealProgressively ? count : null;
  }, [count, revealProgressively]);
  function choose(universe) {
    journey(groups[RING_CONFIG.findIndex((r) => r.universe === universe)]);
    onUniverseChange(universe);
  }
  return (
    <div className="flex flex-col">
      {/* Rings SVG + HTML overlay */}
      <div className="@container relative mt-3">
        <svg
          viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
          className="w-full"
          aria-label="Strength percentile rings"
          role="img"
        >
          <DialTicks />
          {RING_CONFIG.map((config) => (
            <Ring
              key={config.universe}
              config={config}
              percentile={percentiles?.[config.universe] ?? 0}
              isActive={config.universe === activeUniverse}
              unlocked={unlockedUniverses.has(config.universe)}
              onClick={() => choose(config.universe)}
              onHoverChange={onUniverseHoverChange}
            />
          ))}
        </svg>

        <CenterLabel
          activeUniverse={activeUniverse}
          percentiles={percentiles}
        />
      </div>

      {showLegend && (
        <Legend
          percentiles={percentiles}
          activeUniverse={activeUniverse}
          unlockedUniverses={unlockedUniverses}
          onUniverseChange={choose}
          onUniverseHoverChange={onUniverseHoverChange}
        />
      )}

      {showTrustLine && (
        <p className="text-muted-foreground mt-2 text-center text-[11px]">
          {unlockedUniverses.size < RING_CONFIG.length
            ? `Reach ${UNLOCK_PERCENTILE}% in one group to unlock the next ring.`
            : "Tap a ring or group to compare your strength."}
        </p>
      )}
    </div>
  );
}
