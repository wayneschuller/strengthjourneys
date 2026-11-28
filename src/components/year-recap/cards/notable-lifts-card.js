// Strength Unwrapped card for the year's most interesting sets outside its
// lifetime PRs. Few lifts with something to say about each: the claim that got
// a set chosen leads, and the context that gives the weight meaning follows.
// The deck leaves this card out of a year with none (see recap-cards.js), so it
// has no empty state.

import { motion } from "motion/react";
import { Sparkles } from "lucide-react";

import {
  pickRecapPhrase,
  NOTABLE_LIFTS_PHRASES,
} from "@/components/year-recap/phrases";
import { useRecapNotableLifts } from "@/components/year-recap/use-recap-notable-lifts";
import { LiftArtwork } from "@/components/lift-artwork";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { getDisplayWeight } from "@/lib/processing-utils";
import { getReadableDateString } from "@/lib/date-utils";

// More than this and the chips wrap onto a second line.
const MAX_CHIPS = 3;

/**
 * Recap slide of up to three notable lifts, each with its best claim, strength
 * level, bodyweight multiple, plates and percentile where they are known.
 * @param {Object} props
 * @param {number|string} props.year - The recap year to surface notable lifts for.
 * @param {boolean} [props.isActive] - Controls entrance animations; should be true only when this carousel slide is visible.
 */
export function NotableLiftsCard({ year, isActive = true }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const lifts = useRecapNotableLifts(year);

  const phrase = pickRecapPhrase(
    NOTABLE_LIFTS_PHRASES,
    "notable-lifts",
    year,
    parsedData?.length ?? 0,
  );

  const isCurrentYear = Number(year) === new Date().getFullYear();
  const yearLabel = isCurrentYear ? "this year" : `in ${year}`;

  return (
    <div className="flex w-full flex-col items-center justify-center text-center">
      <motion.div
        initial={{ opacity: 0, y: -24 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: -24 }}
        transition={{ type: "spring", stiffness: 220, damping: 22 }}
      >
        <Sparkles className="text-chart-1 mb-3 h-10 w-10" />
      </motion.div>
      <motion.p
        className="text-chart-2 text-xl font-semibold"
        initial={{ opacity: 0, x: -12 }}
        animate={isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: -12 }}
        transition={{
          type: "spring",
          stiffness: 200,
          damping: 20,
          delay: isActive ? 0.1 : 0,
        }}
      >
        Notable lifts {yearLabel}
      </motion.p>
      <ul className="mt-4 w-full space-y-2.5">
        {lifts.map((lift, i) => (
          <NotableLift
            key={lift.entry.liftType}
            lift={lift}
            year={year}
            isMetric={isMetric}
            index={i}
            isActive={isActive}
          />
        ))}
      </ul>
      <motion.p
        className="text-muted-foreground mt-4 text-sm italic"
        initial={{ opacity: 0, y: 8 }}
        animate={isActive ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
        transition={{ delay: isActive ? 0.7 : 0 }}
      >
        {phrase}
      </motion.p>
    </div>
  );
}

function NotableLift({ lift, year, isMetric, index, isActive }) {
  const { entry, percentile } = lift;
  const { value, unit } = getDisplayWeight(entry, isMetric);
  return (
    <motion.li
      className="bg-background/60 rounded-lg border px-3 py-2 text-left"
      initial={{ opacity: 0, x: -16 }}
      animate={isActive ? { opacity: 1, x: 0 } : { opacity: 0, x: -16 }}
      transition={{
        type: "spring",
        stiffness: 220,
        damping: 22,
        delay: isActive ? 0.2 + index * 0.12 : 0,
      }}
    >
      <div className="flex items-center gap-3">
        <LiftArtwork liftType={entry.liftType} size="sm" animate={false} />
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">
            {entry.liftType} {entry.reps}@{value}
            {unit} · {getReadableDateString(entry.date)}
          </p>
          <p className="text-foreground text-base leading-tight font-bold">
            {getHeadlineText(lift, year)}
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {getChips(lift, isMetric).map((chip) => (
          <span
            key={chip}
            className="bg-chart-2/15 text-foreground rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
          >
            {chip}
          </span>
        ))}
      </div>
      {percentile && (
        <p className="text-muted-foreground mt-1.5 text-xs">
          Stronger than {percentile.percentile}% of {percentile.label}
        </p>
      )}
    </motion.li>
  );
}

// --- Supporting functions ---

const SET_NAMES = { 1: "single", 2: "double", 3: "triple" };
const RANK_NAMES = ["Best", "2nd best", "3rd best", "4th best", "5th best"];

function getHeadlineText({ entry, headline }, year) {
  const set = SET_NAMES[entry.reps] ?? `set of ${entry.reps}`;
  // "Since 2025" undersells a set from 2026.
  const gap =
    Number(entry.date.slice(0, 4)) - Number(headline.sinceYear) >= 2
      ? `since ${headline.sinceYear}`
      : "in over a year";
  switch (headline.type) {
    case "rank":
      return `${RANK_NAMES[headline.rank]} ${set} ${headline.stillTrue ? "ever" : "at the time"}`;
    case "plates":
      return `First ${headline.plates} plate ${entry.liftType.toLowerCase()} ${gap}`;
    case "matched":
      return `Matched your best ${set}`;
    case "heaviest":
      return `Heaviest ${set} ${gap}`;
    case "year-best":
      return `Your strongest set of ${year}`;
    default:
      return `Close to your ${year} best`;
  }
}

function getChips(lift, isMetric) {
  const { entry, headline, level, bodyweightMultiple, plates } = lift;
  const chips = [];
  if (level) chips.push(level);
  if (bodyweightMultiple >= 1) {
    // Rounded down, so it never claims more than was on the bar.
    const multiple = (Math.floor(bodyweightMultiple * 10) / 10).toFixed(1);
    chips.push(`${multiple}× bodyweight`);
  }
  // Not when the headline has just said it.
  if (plates > 0 && headline.type !== "plates") {
    chips.push(`${plates} plate${plates === 1 ? "" : "s"} a side`);
  }
  // A single is its own max, so only longer sets need the estimate.
  if (entry.reps > 1) {
    const { value, unit } = getDisplayWeight(lift.estimate, isMetric);
    chips.push(`Est. max ${Math.round(value)} ${unit}`);
  }
  return chips.slice(0, MAX_CHIPS);
}
