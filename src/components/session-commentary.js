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
import {
  describeBestSince,
  describeStandout,
  findDayStandouts,
  getStandoutDays,
  getStandoutWeight,
} from "@/lib/best-since";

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
    bestSince,
    parsedData,
    topLiftsByTypeAndReps,
  } = useUserLiftingData();

  // A session has a date but no finish time. Leave today's workout open.
  const eligible =
    isOwnData(dataSource) && sessionDate && sessionDate < getLocalYmdDaysAgo();
  const meetDay = meetDays?.get(sessionDate);
  const description = useMemo(() => {
    if (!eligible) return null;
    const sets = entries ?? Object.values(workouts ?? {}).flat();
    if (!sets.length) return null;
    if (meetDay) {
      return describeMeet(meetDay, sessionDate, sets.length, bestSince);
    }
    const highlight = pickHighlight(
      sets,
      sessionDate,
      parsedData,
      topLiftsByTypeAndReps,
    );
    return describeSession(sets, highlight, compact);
  }, [
    eligible,
    workouts,
    entries,
    meetDay,
    sessionDate,
    bestSince,
    parsedData,
    topLiftsByTypeAndReps,
    compact,
  ]);

  if (!description) return null;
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
    return (
      <span className="text-muted-foreground block text-xs leading-snug wrap-anywhere italic">
        {`${fact} ${comment}`}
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

// The day's headline set, by the same checks as the log's badges, as of the
// day itself: a lifetime best, then the longest "best in", then the highest
// place in the year before it. Null on an ordinary day.
function pickHighlight(sets, sessionDate, parsedData, topLiftsByTypeAndReps) {
  if (!parsedData?.length) return null;
  let best = null;
  for (const [set, answer] of findDayStandouts(parsedData, sets, sessionDate, {
    includeLifetime: true,
  })) {
    // A lifetime best that still stands is the all-time record for its
    // reps, and leads over one that has been beaten since.
    const record = topLiftsByTypeAndReps?.[set.liftType]?.[set.reps - 1]?.[0];
    const allTime = Boolean(
      answer.lifetime &&
      record?.date === set.date &&
      record.weight === set.weight &&
      record.unitType === set.unitType,
    );
    const weight = getStandoutWeight(answer, sessionDate);
    if (
      !best ||
      weight > best.weight ||
      (weight === best.weight && allTime && !best.allTime)
    )
      best = { set, answer, weight, allTime };
  }
  return best;
}

function describeSession(sets, highlight, compact) {
  const tupleCount = sets.length;

  if (highlight) {
    const { set, answer, allTime } = highlight;
    const result = allTime
      ? "all-time best"
      : answer.lifetime
        ? "a PR on the day"
        : describeStandout(answer, set.date);
    return {
      tupleCount,
      highlight: set,
      category:
        allTime || (!answer.lifetime && !answer.rank)
          ? "best"
          : answer.lifetime
            ? "historical"
            : "ranked",
      fact: `${set.liftType} × ${set.reps} — ${result}.`,
    };
  }

  // Compact surfaces already list the work. Leave ordinary days alone.
  if (compact) return null;
  const completed = sets.filter((set) => set.reps > 0);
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

// The banner already lists the meet name, weights and total. Lead with a
// lifetime best that still stands, then singles that were records on the day,
// even if beaten since, then the lift that had waited longest for a day this
// good. Count each discipline once, however many attempts set a new mark.
function describeMeet({ topSets }, sessionDate, tupleCount, bestSince) {
  const standouts = MEET_LIFTS.map(({ liftType }) => {
    const set = topSets[liftType];
    const record = set && bestSince?.get(set);
    return { set, record, days: getStandoutDays(record, sessionDate) };
  })
    .filter(({ days }) => days > 0)
    .sort((a, b) => (a.days === b.days ? 0 : b.days - a.days));
  const describeBest = ({ set, record }) => {
    const result = describeBestSince(record, sessionDate);
    return {
      tupleCount,
      highlight: set,
      category: "meetBest",
      fact: `Meet day · ${set.liftType} × ${set.reps} — ${result.charAt(0).toLowerCase()}${result.slice(1)}.`,
    };
  };

  const standing = standouts.find(
    ({ record }) => !record.since && record.stands,
  );
  if (standing) return describeBest(standing);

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
  if (standouts.length) return describeBest(standouts[0]);

  return {
    tupleCount,
    fact: "Meet day.",
    category: Object.keys(topSets).length ? "meet" : "meetAttempt",
  };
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
  meetBest: [
    "You brought your best to the platform.",
    "That’s a meet day to remember.",
    "Strong when it counted.",
  ],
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
