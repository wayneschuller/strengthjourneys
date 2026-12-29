/**
 * Pure coaching helpers for log-session lift suggestions and guidance copy.
 */

import { getDisplayWeight } from "@/lib/processing-utils";
import { getRememberedWorkWeight } from "@/lib/guided-start";
import {
  BIG_FOUR_LIFT_TYPES,
  getCuratedLift,
  getLiftLogVideo,
} from "@/lib/lifts/lift-registry";

const FIRST_TIME_WARMUP_SUBLABELS = [
  "start your engine",
  "ignition set",
  "heat rising",
  "heart rising",
  "keep moving",
  "stepping stone",
  "build the fire",
  "one plate closer",
];
const FIRST_TIME_TARGET_SUBLABELS = [
  "today's target",
  "main event",
  "prove it",
  "no hiding",
  "lock in",
  "reckless optimism",
  "danger button",
  "PR bait",
  "make it count",
  "send it",
  "violence",
  "bad idea",
  "own this",
  "big swing",
  "for the gram",
];
const FIRST_TIME_REPEAT_SUBLABELS = ["repeat", "run it back"];
const FIRST_TIME_SMALL_JUMP_SUBLABELS = [
  "small jump",
  "polite increase",
  "nudge upward",
];
const FIRST_TIME_STRETCH_SUBLABELS = ["if it felt easy", "reckless optimism"];

// The standard is a one-rep max. Fives while learning a lift start below it.
const FIRST_TIME_SHARE_OF_STANDARD = 0.85;

export function isEarlyStrengthJourneyStage(dashboardStage) {
  return (
    dashboardStage === "starter_sample" ||
    dashboardStage === "first_real_week" ||
    dashboardStage === "first_month"
  );
}

function getDaysBetweenDates(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 86400000));
}

export function getJourneyTechniqueAssist({
  liftType,
  dashboardStage,
  priorLiftDates = [],
  sessionDate,
}) {
  const lift = getCuratedLift(liftType);
  const match = lift?.coaching;
  if (!match) return null;

  const defaultCues = match.cues ?? [];
  // A lift can carry several tutorials; the log offers only the first, the
  // one curated as the best introduction. The guide page shows the rest.
  const video = getLiftLogVideo(liftType);
  const videoAssist = video
    ? {
        // Every coached lift has a progress guide, not only the big four.
        slug: `progress-guide/${lift.slug}`,
        videoUrl: video.url,
        videoTitle: video.title,
        prompt: `Need a quick ${liftType} form check?`,
      }
    : null;
  const mostRecentLiftDate = priorLiftDates.length
    ? priorLiftDates[priorLiftDates.length - 1]
    : null;
  const isLiftReintroduction =
    !!mostRecentLiftDate &&
    !!sessionDate &&
    getDaysBetweenDates(mostRecentLiftDate, sessionDate) > 42;
  const shouldShowFullAssist =
    isEarlyStrengthJourneyStage(dashboardStage) ||
    !mostRecentLiftDate ||
    isLiftReintroduction;
  const cues = shouldShowFullAssist ? defaultCues : [];
  // The plain-English summary travels with the cues: whoever needs cues may
  // not know the lift at all, and a regular does not need either.
  const summary = shouldShowFullAssist ? (match.summary ?? null) : null;

  if (!cues.length && !videoAssist) return null;

  return {
    summary,
    cues,
    videoAssist,
  };
}

export function getFirstTimeEmptyButtons({
  liftType,
  barWeight,
  minIncrement,
  unitType,
}) {
  const lightJumpWeight =
    liftType === "Deadlift"
      ? barWeight + minIncrement * 2
      : barWeight + minIncrement;

  if (liftType === "Deadlift") {
    return [
      {
        label: `5@${barWeight}${unitType}`,
        kind: "first-empty-bar",
        sublabel: "bar only",
        reps: 5,
        weight: barWeight,
        unitType,
        variant: "primary",
      },
      {
        label: `5@${barWeight + minIncrement}${unitType}`,
        kind: "first-small-jump",
        sublabel: "small jump",
        reps: 5,
        weight: barWeight + minIncrement,
        unitType,
        variant: "secondary",
      },
      {
        label: `5@${lightJumpWeight}${unitType}`,
        kind: "first-light-starter",
        sublabel: "light starter",
        reps: 5,
        weight: lightJumpWeight,
        unitType,
        variant: "outline",
      },
    ];
  }

  return [
    {
      label: `5@${barWeight}${unitType}`,
      kind: "first-empty-bar",
      sublabel: "empty bar",
      reps: 5,
      weight: barWeight,
      unitType,
      variant: "primary",
    },
    {
      label: `5@${lightJumpWeight}${unitType}`,
      kind: "first-light-starter",
      sublabel: "light starter",
      reps: 5,
      weight: lightJumpWeight,
      unitType,
      variant: "secondary",
    },
    {
      label: `10@${barWeight}${unitType}`,
      kind: "first-more-reps",
      sublabel: "more reps",
      reps: 10,
      weight: barWeight,
      unitType,
      variant: "outline",
    },
  ];
}

/**
 * The weight to work up to on a lift with no sessions yet: from the best the
 * athlete typed in, when there is one, otherwise from the standards.
 */
export function getFirstTimeTargetWeight({
  standards,
  liftType,
  barWeight,
  minIncrement,
  parsedData,
  referenceDate,
  isMetric,
}) {
  const remembered = getRememberedWorkWeight({
    parsedData,
    liftType,
    referenceDate,
    isMetric,
    barWeight,
    minIncrement,
  });
  if (remembered) return remembered;

  let physicallyActiveWeight = standards?.[liftType]?.physicallyActive;

  if (!physicallyActiveWeight || physicallyActiveWeight <= 0) {
    const ref = getCuratedLift(liftType)?.coaching?.standardsRef;
    if (ref) {
      const base = standards?.[ref.liftType]?.physicallyActive;
      if (base > 0) physicallyActiveWeight = base * ref.ratio;
    }
  }

  if (!physicallyActiveWeight || physicallyActiveWeight <= 0) return null;

  return Math.max(
    barWeight,
    Math.round(
      (physicallyActiveWeight * FIRST_TIME_SHARE_OF_STANDARD) / minIncrement,
    ) * minIncrement,
  );
}

export function getFirstTimeProgressionButtons({
  progression,
  realSets,
  isMetric,
  unitType,
  minIncrement,
}) {
  if (!progression?.length) return [];

  const loggedSets = realSets.filter((set) => set.weight > 0);
  const loggedWeights = loggedSets.map(
    (set) => getDisplayWeight(set, isMetric).value,
  );
  let nextWarmupIdx = 0;

  if (loggedWeights.length > 0) {
    const maxLogged = Math.max(...loggedWeights);
    nextWarmupIdx = progression.findIndex((set) => set.weight > maxLogged);
    if (nextWarmupIdx === -1) nextWarmupIdx = progression.length;
  }

  const buttons = [];
  const seen = new Set();
  const pushButton = ({ kind, reps, weight, sublabel, variant }) => {
    const key = `${reps}-${weight}`;
    if (seen.has(key)) return;
    seen.add(key);
    buttons.push({
      kind,
      label: `${reps}@${weight}${unitType}`,
      sublabel,
      reps,
      weight,
      unitType,
      variant,
    });
  };

  if (nextWarmupIdx < progression.length) {
    const nextSet = progression[nextWarmupIdx];
    const followingSet = progression[nextWarmupIdx + 1];
    const topSet = progression[progression.length - 1];

    pushButton({
      kind: nextSet.isTopSet ? "first-target" : "first-next-warmup",
      reps: nextSet.reps,
      weight: nextSet.weight,
      sublabel: nextSet.isTopSet
        ? getIndexedSublabel(FIRST_TIME_TARGET_SUBLABELS, nextWarmupIdx)
        : getIndexedSublabel(FIRST_TIME_WARMUP_SUBLABELS, nextWarmupIdx),
      variant: "primary",
    });

    if (followingSet && !followingSet.isTopSet) {
      pushButton({
        kind: "first-then-this",
        reps: followingSet.reps,
        weight: followingSet.weight,
        sublabel: "then this",
        variant: "secondary",
      });
    }

    if (!nextSet.isTopSet) {
      pushButton({
        kind: "first-target",
        reps: topSet.reps,
        weight: topSet.weight,
        sublabel: getIndexedSublabel(
          FIRST_TIME_TARGET_SUBLABELS,
          nextWarmupIdx + 1,
        ),
        variant: "outline",
      });
    }

    return buttons;
  }

  const lastLoggedSet = loggedSets[loggedSets.length - 1];
  if (!lastLoggedSet) return [];

  const lastLoggedWeight = getDisplayWeight(lastLoggedSet, isMetric).value;
  const lastLoggedReps = lastLoggedSet.reps ?? 5;

  pushButton({
    kind: "first-repeat",
    reps: lastLoggedReps,
    weight: lastLoggedWeight,
    sublabel: getIndexedSublabel(
      FIRST_TIME_REPEAT_SUBLABELS,
      Math.round(lastLoggedWeight),
    ),
    variant: "secondary",
  });
  pushButton({
    kind: "first-small-jump",
    reps: lastLoggedReps,
    weight: lastLoggedWeight + minIncrement,
    sublabel: getIndexedSublabel(
      FIRST_TIME_SMALL_JUMP_SUBLABELS,
      Math.round(lastLoggedWeight + minIncrement),
    ),
    variant: "primary",
  });
  pushButton({
    kind: "first-double-jump",
    reps: lastLoggedReps,
    weight: lastLoggedWeight + minIncrement * 2,
    sublabel: getIndexedSublabel(
      FIRST_TIME_STRETCH_SUBLABELS,
      Math.round(lastLoggedWeight + minIncrement * 2),
    ),
    variant: "outline",
  });

  return buttons;
}

/**
 * Whether we know enough about a lift to say how its bar should be loaded, so
 * a new athlete can work up from the empty bar on it.
 */
export function canFindStartingWeight(liftType) {
  return (
    BIG_FOUR_LIFT_TYPES.includes(liftType) ||
    Boolean(getCuratedLift(liftType)?.coaching?.standardsRef)
  );
}

/**
 * A new athlete's first day on a lift, once the bar has moved: fives from the
 * empty bar, a little heavier each set, until it slows down. That weight is
 * their starting weight, and the rest of the work sets are done there. Staying
 * at a weight, or falling short of five, says it has been found.
 */
export function getFindWeightStep({
  liftType,
  realSets,
  barWeight,
  minIncrement,
  isMetric,
  unitType,
}) {
  const isDeadlift = liftType === "Deadlift";
  const jump = minIncrement * (isDeadlift ? 4 : 2);
  const needed = isDeadlift ? 1 : 3;
  const sets = realSets
    .map((set) => ({
      reps: set.reps ?? 0,
      weight: getDisplayWeight(set, isMetric).value,
    }))
    .filter(({ reps, weight }) => reps > 0 && weight > 0);
  if (!sets.length) return null;

  const fives = sets.filter(({ reps }) => reps >= 5);
  const heaviest = Math.max(...sets.map(({ weight }) => weight));
  const found = Math.max(0, ...fives.map(({ weight }) => weight));
  // No five yet: step back to a weight that leaves room for one.
  const weight = found || Math.max(barWeight, heaviest - jump);
  const count = fives.filter((set) => set.weight === found).length;
  const fellShort = heaviest > found;
  // Two sets with the empty bar is a normal warmup.
  const isFound = fellShort || count >= (weight > barWeight ? 2 : 3);
  const remaining = Math.max(0, needed - count);

  const button = (kind, load, sublabel, variant) => ({
    kind,
    label: `5@${load}${unitType}`,
    sublabel,
    reps: 5,
    weight: load,
    unitType,
    variant,
  });
  const repeat = (sublabel) =>
    button("first-repeat", weight, sublabel, "secondary");
  const smallJump = button(
    "first-small-jump",
    weight + minIncrement,
    "small jump",
    "outline",
  );
  const copy = (body, effortCue) => ({
    eyebrow: null,
    title: null,
    body,
    effortCue,
  });

  if (!isFound) {
    return {
      buttons: [
        button("first-double-jump", weight + jump, "moved fast", "primary"),
        smallJump,
        repeat(isDeadlift ? "one more here" : "slowed down, stay here"),
      ],
      coaching: copy(
        "If the bar moved fast, you could add a little for the next set of 5.",
        isDeadlift
          ? "Where it slows down is a good starting weight, and a good place to stop."
          : "Where it slows down is a good starting weight. Maybe 2 more sets of 5 there.",
      ),
    };
  }
  if (remaining) {
    return {
      buttons: [repeat("stay here"), smallJump],
      coaching: copy(
        `${weight}${unitType} looks like a good starting weight. Maybe ${remaining} more ${remaining === 1 ? "set" : "sets"} of 5 there.`,
        "A few minutes of rest between sets helps.",
      ),
    };
  }
  return {
    buttons: [repeat("one more here"), smallJump],
    coaching: copy(
      `That could be it for ${liftType} today. ${weight}${unitType} is a good starting weight.`,
      "Next time you could add a little more.",
    ),
  };
}

function getIndexedSublabel(labels, index) {
  if (!labels?.length) return "";

  return labels[Math.abs(index) % labels.length];
}

export function getInSessionCoachingCopy({
  mode,
  dashboardStage,
  liftType,
  hasReachedTarget = false,
  workSetCount = 0,
  findsWeight = false,
}) {
  const earlyStage = isEarlyStrengthJourneyStage(dashboardStage);

  if (mode === "firstLiftEmpty") {
    if (findsWeight) {
      return {
        eyebrow: "First lift",
        title: `First time logging ${liftType}?`,
        body: "The empty bar is a good place to start. You could add a little each set of 5.",
        effortCue: "Where it slows down is a good starting weight.",
      };
    }
    return earlyStage
      ? {
          eyebrow: "First lift",
          title: `First time logging ${liftType}?`,
          body: "Start with an empty bar and work up to a moderate weight.",
          effortCue:
            "Keep the weight easy enough that technique stays clean. You should finish with 2-3 reps left if needed.",
        }
      : {
          eyebrow: "New lift",
          title: `${liftType} starts lighter than you think`,
          body: "Use the first set to find the groove, not to impress the logbook.",
          effortCue: "Add only small jumps while the reps stay crisp.",
        };
  }

  if (mode === "firstLiftInProgress") {
    if (hasReachedTarget) {
      if (liftType === "Deadlift") {
        return {
          eyebrow: null,
          title: null,
          body: "Great, that's your top work set.",
          effortCue:
            "Deadlift usually wants just one heavy set of 5. Stop here, or go a little heavier if that felt too easy.",
        };
      }

      if (workSetCount >= 3) {
        return {
          eyebrow: null,
          title: null,
          body: `You can stop doing ${liftType} now.`,
          effortCue:
            "Feel free to go do some curls in the squat rack or hit your local fast food franchise.",
        };
      }

      if (workSetCount === 2) {
        return {
          eyebrow: null,
          title: null,
          body: "Nice, now just do 1 more set of 5 at this weight.",
          effortCue: "Keep it tidy and call the lift there for today.",
        };
      }

      return {
        eyebrow: null,
        title: null,
        body: "Great, that's your first work set.",
        effortCue: "Now aim for 2 more sets of 5 at this same weight.",
      };
    }

    return {
      eyebrow: null,
      title: null,
      body: "Keep adding weight while the reps stay clean and confident.",
      effortCue: "Stop when it feels heavy, not grindy or impossible.",
    };
  }

  return null;
}

export function getNonBigFourThreeByFiveCoaching(liftType) {
  return {
    eyebrow: null,
    title: null,
    body: `${liftType} usually goes well as 3x5.`,
    effortCue:
      "If these sets felt solid, you've probably done enough for today.",
  };
}
