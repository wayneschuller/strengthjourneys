/**
 * Session commentary for charts, weekly summaries and daily heatmaps.
 * Compact readers supply only the selected day's entries. Charts already
 * have the ranked workouts and can also show the featured strength tier.
 */
import { useMemo } from "react";
import { useReadLocalStorage } from "usehooks-ts";

import { isOwnData, useUserLiftingData } from "@/hooks/use-userlift-data";
import {
  getStrengthLevelForWorkouts,
  getStandardForLiftDate,
  STRENGTH_LEVEL_EMOJI,
} from "@/hooks/use-athlete-biodata";
import { pickVariant } from "@/lib/copy-variants";
import { getLocalYmdDaysAgo } from "@/lib/date-utils";
import {
  LOCAL_STORAGE_KEYS,
  getSheetScopedStorageKey,
} from "@/lib/localStorage-keys";
import { MEET_LIFTS } from "@/lib/meet-detection";
import { getAnalyzedSessionLifts } from "@/lib/processing-utils";

export function SessionCommentary({
  sessionDate,
  workouts,
  entries,
  compact = false,
  isLastDate,
  strengthContext,
}) {
  const {
    dataSource,
    sheetInfo,
    meetDays,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
  } = useUserLiftingData();

  // A session has a date but no finish time. Leave today's workout open.
  const eligible =
    isOwnData(dataSource) && sessionDate && sessionDate < getLocalYmdDaysAgo();
  const meetDay = meetDays?.get(sessionDate);
  const description = useMemo(() => {
    if (!eligible) return null;
    if (workouts) return describeSession(workouts, meetDay);
    if (
      !entries?.length ||
      !topLiftsByTypeAndReps ||
      !topLiftsByTypeAndRepsLast12Months
    )
      return null;
    return describeSession(
      getAnalyzedSessionLifts(
        sessionDate,
        entries,
        topLiftsByTypeAndReps,
        topLiftsByTypeAndRepsLast12Months,
      ),
      meetDay,
    );
  }, [
    eligible,
    sessionDate,
    workouts,
    entries,
    meetDay,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
  ]);

  if (!description?.tupleCount) return null;
  const storageKey = getSheetScopedStorageKey(
    LOCAL_STORAGE_KEYS.SESSION_RATING_CACHE,
    dataSource === "sheet" ? sheetInfo?.ssid : "import",
  );
  return (
    <CommentaryLine
      key={storageKey}
      storageKey={storageKey}
      sessionDate={sessionDate}
      description={description}
      compact={compact}
      isLastDate={isLastDate}
      strengthContext={strengthContext}
    />
  );
}

function CommentaryLine({
  storageKey,
  sessionDate,
  description,
  compact,
  isLastDate,
  strengthContext,
}) {
  const { fact, category, tupleCount, highlight } = description;
  // Honour existing chart choices. Seed new ones by date so several visible
  // sessions never compete for cache space or write storage on every hover.
  const saved = useReadLocalStorage(storageKey, {
    initializeWithValue: false,
  })?.[sessionDate];
  const comment =
    saved?.tupleCount === tupleCount &&
    saved.category === category &&
    saved.comment
      ? saved.comment
      : pickVariant(comments[category], sessionDate);

  if (compact) {
    // Counts already sit above the tooltip, and the weekly row lists the lifts.
    const showFact =
      highlight ||
      category === "meetPR" ||
      category === "meet" ||
      category === "meetAttempt";
    return (
      <span className="text-muted-foreground block text-xs leading-snug wrap-anywhere italic">
        {showFact ? `${fact} ${comment}` : comment}
      </span>
    );
  }
  const strength =
    highlight && strengthContext
      ? getHighlightStrength(highlight, strengthContext)
      : null;
  const line = [strength, fact, comment].filter(Boolean).join(" ");
  return isLastDate ? ` · ${line}` : line;
}

function describeSession(workouts, meetDay) {
  const sets = Object.values(workouts).flat();
  const completed = sets.filter((set) => set.reps > 0);
  const tupleCount = sets.length;
  if (meetDay) return describeMeet(meetDay, tupleCount);
  if (!completed.length) {
    return {
      tupleCount,
      fact:
        tupleCount === 1
          ? "One attempt logged."
          : `${tupleCount} attempts logged.`,
      category: "attempt",
    };
  }

  // Ranks are zero-based within each lift and rep count. A set can have
  // been a PR on the day even if it has since fallen out of both lists.
  const lifetime = bestRankedSet(completed, "lifetimeRanking");
  const recent = bestRankedSet(completed, "yearlyRanking");
  // A ramp up to a record can include several PRs for the same rep count.
  const historical = completed.findLast((set) => set.isHistoricalPR);
  const best = (highlight, result, category) => ({
    tupleCount,
    highlight,
    category,
    fact: `${highlight.liftType} × ${highlight.reps} — ${result}.`,
  });

  if (lifetime?.lifetimeRanking === 0)
    return best(lifetime, "all-time best", "best");
  if (recent?.yearlyRanking === 0)
    return best(recent, "best in the last 12 months", "best");
  if (historical) return best(historical, "a PR on the day", "historical");
  if (lifetime)
    return best(
      lifetime,
      `#${lifetime.lifetimeRanking + 1} all-time`,
      "ranked",
    );
  if (recent)
    return best(
      recent,
      `#${recent.yearlyRanking + 1} in the last 12 months`,
      "ranked",
    );

  const count = completed.length;
  const lifts = new Set(completed.map((set) => set.liftType));
  const volume = count === 1 ? "1 set" : `${count} sets`;
  return {
    tupleCount,
    fact:
      lifts.size === 1
        ? `${completed[0].liftType} · ${volume}.`
        : `${volume} across ${lifts.size} lifts.`,
    category: count <= 5 ? "short" : "training",
  };
}

// The banner already lists the meet name, weights and total. Highlight
// singles that were records on the day, even if beaten since. Count each
// discipline once, regardless of how many attempts set a new mark.
function describeMeet({ topSets }, tupleCount) {
  const records = MEET_LIFTS.filter(({ liftType }) => {
    const set = topSets[liftType];
    return set?.reps === 1 && set.isHistoricalPR;
  }).map(({ name }) => name.toLowerCase());

  if (records.length) {
    const lifts = new Intl.ListFormat("en").format(records);
    return {
      tupleCount,
      fact: `Meet day · ${records.length === 1 ? "PR" : "PRs"} in the ${lifts}.`,
      category: "meetPR",
    };
  }

  return {
    tupleCount,
    fact: "Meet day.",
    category: Object.keys(topSets).length ? "meet" : "meetAttempt",
  };
}

function bestRankedSet(sets, field) {
  return sets.reduce((best, set) => {
    const rank = set[field];
    if (!Number.isInteger(rank) || rank < 0 || rank >= 20) return best;
    return !best || rank < best[field] ? set : best;
  }, null);
}

// Only describe the strength of the featured set, even if another lift
// in the same workout reached a higher standard.
function getHighlightStrength(set, context) {
  const {
    age,
    sessionDate,
    bodyWeight,
    sex,
    isMetric,
    bodyweightSeries,
    e1rmFormula,
    standards,
  } = context;
  const { liftType } = set;
  const standard =
    getStandardForLiftDate(
      age,
      sessionDate,
      bodyWeight,
      sex,
      liftType,
      isMetric,
      bodyweightSeries,
    ) ?? standards[liftType];
  if (!standard) return null;
  const result = getStrengthLevelForWorkouts(
    [set],
    liftType,
    { [liftType]: standard },
    e1rmFormula,
    isMetric,
  );
  const tier = result?.rating;
  return tier === "Advanced" || tier === "Elite"
    ? `${STRENGTH_LEVEL_EMOJI[tier]} ${tier} ·`
    : null;
}

const comments = {
  meetPR: [
    "Saved the best for the platform.",
    "Talk about timing.",
    "That’s one for the scrapbook.",
  ],
  meet: [
    "All those training days led here.",
    "Nothing quite like the platform.",
    "Remember those warm-up room nerves?",
  ],
  meetAttempt: [
    "It takes guts to step onto the platform.",
    "Showing up to compete counts.",
  ],
  best: [
    "Ring the bell!",
    "Get this lifter a steak.",
    "That one goes on the fridge.",
    "Chalk up a win.",
    "Worth a little victory lap.",
  ],
  historical: [
    "Remember that one?",
    "A good day under the bar.",
    "One for the scrapbook.",
    "That was the mark to beat.",
  ],
  ranked: [
    "That’s good company.",
    "A keeper.",
    "Right up there.",
    "Arnold nods approvingly.",
  ],
  short: [
    "Short and sweet.",
    "Quality time with the iron.",
    "A little iron goes a long way.",
    "Straight to the point.",
  ],
  training: [
    "Another brick in the wall.",
    "Protein time.",
    "That’s a shift.",
    "The work behind the PRs.",
    "Chalk on the shirt again?",
  ],
  attempt: [
    "Some days the bar wins.",
    "We’ve all been there.",
    "The bar will be there next time.",
  ],
};
