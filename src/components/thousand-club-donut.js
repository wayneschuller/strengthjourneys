/**
 * Shared 1000lb club progress donut.
 * Keeps the lb-primary visual used by the calculator page reusable anywhere
 * we want to show squat + bench + deadlift total progress toward 1000lb.
 */
import { useId } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Trophy } from "lucide-react";

import { cn } from "@/lib/utils";

export function ThousandDonut({
  total,
  target = 1000,
  containerRef,
  isAdjusting = false,
  prefersReducedMotion = false,
  className,
  compact = false,
  href,
}) {
  const gradientId = `thousand-donut-progress-${useId().replace(/:/g, "")}`;
  const inClub = total >= target;
  const fraction = Math.min(1, Math.max(0, total / target));
  const percent = inClub ? 100 : Math.min(99, Math.round(fraction * 100));
  const accent = inClub ? "#10b981" : "#f59e0b";
  const status = inClub ? `${target} lb Club!` : `${target - total} lb to go`;
  const content = (
    <div
      ref={containerRef}
      role="img"
      aria-label={`${total} lb of ${target} lb. ${percent}%. ${status}`}
      className={cn(
        "relative mx-auto my-3 aspect-square w-full max-w-[280px] xl:max-w-[356px]",
        className,
      )}
    >
      <svg
        viewBox="0 0 320 320"
        className="size-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop stopColor={inClub ? "#047857" : "#ea580c"} />
            <stop offset=".55" stopColor={accent} />
            <stop offset="1" stopColor={inClub ? "#5eead4" : "#fde047"} />
          </linearGradient>
          <radialGradient id={`${gradientId}-wash`}>
            <stop stopColor={accent} stopOpacity="0" />
            <stop offset="1" stopColor={accent} stopOpacity=".1" />
          </radialGradient>
        </defs>
        <circle cx="160" cy="160" r="106" fill={`url(#${gradientId}-wash)`} />
        {/* One bold graduation per tenth of the goal. */}
        {Array.from({ length: 50 }, (_, i) => (
          <path
            key={i}
            transform={`rotate(${i * 7.2} 160 160)`}
            d={i % 5 === 0 ? "M160 4v9" : "M160 8v5"}
            stroke={i / 50 < fraction ? accent : "currentColor"}
            opacity={i / 50 < fraction ? 1 : 0.24}
            strokeWidth={i % 5 === 0 ? 3 : 1.5}
            strokeLinecap="round"
          />
        ))}
        <g transform="rotate(-90 160 160)" fill="none" strokeWidth="25">
          <circle
            cx="160"
            cy="160"
            r="126"
            stroke="currentColor"
            opacity=".09"
          />
          {fraction > 0 && (
            <motion.circle
              cx="160"
              cy="160"
              r="126"
              stroke={`url(#${gradientId})`}
              strokeLinecap="round"
              initial={false}
              animate={{ pathLength: fraction }}
              transition={{
                duration: prefersReducedMotion || isAdjusting ? 0 : 0.32,
              }}
              style={{ filter: `drop-shadow(0 0 5px ${accent}45)` }}
            />
          )}
          {!inClub && fraction > 0 && (
            <motion.g
              initial={false}
              animate={{ rotate: fraction * 360 }}
              style={{ transformOrigin: "50% 50%" }}
              transition={{
                duration: prefersReducedMotion || isAdjusting ? 0 : 0.32,
              }}
            >
              {/* Centre the rotating group on the dial, including in fill-box mode. */}
              <circle
                cx="160"
                cy="160"
                r="134"
                stroke="none"
                fill="transparent"
              />
              <circle cx="286" cy="160" r="6" fill="white" stroke="none" />
            </motion.g>
          )}
        </g>
        {inClub ? (
          <Trophy
            x="141"
            y="78"
            width="38"
            height="38"
            className="text-emerald-600 dark:text-emerald-400"
          />
        ) : (
          <text
            x="160"
            y="109"
            textAnchor="middle"
            fill="currentColor"
            className="font-semibold"
            fontSize={compact ? 22 : 16}
          >
            {percent}% of {target}
          </text>
        )}
        <text
          textAnchor="middle"
          x="160"
          y="181"
          fill="currentColor"
          fontSize={total >= 1000 ? 60 : 70}
          className="font-extrabold tracking-tighter tabular-nums"
        >
          {total}
          <tspan dx="5" fontSize="25" className="font-semibold tracking-normal">
            lb
          </tspan>
        </text>
        <rect
          x="78"
          y="199"
          width="164"
          height="36"
          rx="18"
          fill={accent}
          opacity=".16"
        />
        <text
          textAnchor="middle"
          x="160"
          y="224"
          fill="currentColor"
          fontSize={compact ? 22 : 19}
          className="font-semibold"
        >
          {status}
        </text>
      </svg>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block"
        aria-label="Open the 1000lb Club calculator"
      >
        {content}
      </Link>
    );
  }

  return content;
}
