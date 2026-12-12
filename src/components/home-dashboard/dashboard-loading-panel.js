import { motion, useReducedMotion } from "motion/react";
import { FileUp } from "lucide-react";

import { GOOGLE_SHEETS_ICON_URL } from "@/lib/sheet/google-sheets-icon";

// The sheet usually arrives in a second. Keep the bar visible from the first
// frame and let the dashboard interrupt the animation whenever it is ready.
const PLATES = [
  { height: 64, color: "fill-red-500" },
  { height: 58, color: "fill-blue-500" },
  { height: 48, color: "fill-amber-400" },
];

export function LoadingBarbell({ className }) {
  const reduceMotion = useReducedMotion();
  return (
    <svg viewBox="0 0 240 80" aria-hidden="true" className={className}>
      <rect
        x="6"
        y="36"
        width="228"
        height="8"
        rx="3"
        className="fill-muted-foreground"
      />
      <path d="M10 38h220" stroke="white" strokeOpacity=".4" />
      {[-1, 1].map((side) => (
        <g key={side} transform={`translate(120 40) scale(${side} 1)`}>
          <rect
            x="52"
            y="-9"
            width="6"
            height="18"
            rx="2"
            className="fill-foreground"
          />
          {PLATES.map(({ height, color }, index) => (
            <motion.g
              key={color}
              initial={reduceMotion ? false : { x: 20, opacity: 0.35 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{
                delay: index * 0.12,
                duration: 0.3,
                ease: "easeOut",
              }}
            >
              <rect
                x={60 + index * 14}
                y={-height / 2}
                width="12"
                height={height}
                rx="4"
                className={color}
              />
              <rect
                x={62 + index * 14}
                y={4 - height / 2}
                width="3"
                height={height - 8}
                rx="1.5"
                fill="white"
                opacity=".3"
              />
            </motion.g>
          ))}
        </g>
      ))}
    </svg>
  );
}

/**
 * Centred loading state for the dashboard below lg: what we are reading, and which sheet it
 * is. The row count is unknown until the read returns, so it stays in the header, where the
 * odometer rolls it as the cards arrive.
 *
 * @param {Object} props
 * @param {"sheet"|"preview"} [props.mode] - Source being loaded.
 * @param {string|null} [props.sheetFilename] - Linked sheet name, known before the read returns.
 * @param {string} [props.className] - Extra classes, e.g. to hide it at larger breakpoints.
 */
export function DashboardLoadingPanel({
  mode = "sheet",
  sheetFilename,
  className = "",
}) {
  const isPreviewMode = mode === "preview";
  const label = isPreviewMode
    ? "Preparing your imported preview"
    : "Reading your workout data";
  const sourceName = isPreviewMode
    ? null
    : (sheetFilename || "Your Google Sheet").trim();

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex min-h-[50vh] flex-col items-center justify-center gap-1.5 text-center ${className}`}
    >
      <div
        aria-hidden="true"
        className="relative mb-3 grid w-56 max-w-full place-items-center"
      >
        <div className="bg-primary/10 absolute inset-0 rounded-full blur-xl motion-safe:animate-pulse" />
        <LoadingBarbell className="relative w-full" />
      </div>
      <p className="text-lg font-semibold tracking-tight">{label}</p>
      {isPreviewMode ? (
        <FileUp className="text-muted-foreground h-4 w-4" aria-hidden />
      ) : (
        <p className="text-muted-foreground flex max-w-full items-center gap-1.5 text-sm">
          <img
            src={GOOGLE_SHEETS_ICON_URL}
            alt=""
            className="h-4 w-4 shrink-0"
            aria-hidden
          />
          <span className="truncate">{sourceName}</span>
        </p>
      )}
    </div>
  );
}
