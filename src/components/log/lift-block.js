/**
 * Per-lift session block for the log page.
 * Owns lift-level suggestions, strength context, PR celebration, and set rows.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isEarlyStrengthJourneyStage } from "@/components/log/coaching-utils";
import Link from "next/link";

import { ChevronRight } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useReadLocalStorage } from "usehooks-ts";

import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { getTopLiftStats, useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useLiftColors } from "@/hooks/use-lift-colors";
import { getDefaultBarbellWeight } from "@/lib/barbell-defaults";
import { getSetIdentityKey } from "@/lib/pr-ranking";
import {
  CELEBRATION_TIERS,
  fireSetCelebrationConfetti,
  getCelebrationTier,
  getTrainingAgeYears,
} from "@/lib/celebration";
import { buzzForCelebration } from "@/lib/haptics";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { estimateE1RM, estimateEntryE1RM } from "@/lib/estimate-e1rm";
import { convertWeight } from "@/lib/weight-units";
import { getDisplayWeight } from "@/lib/processing-utils";
import {
  getLiftSessionHistory,
  getProgressionBadges,
} from "@/lib/log-progression";
import { getVideoSourceMeta } from "@/lib/video-thumbnails";
import { isValidLiftWeight } from "@/lib/import/parsers/parser-utilities";
import {
  StrengthBar,
  StrengthLevelTooltipBody,
} from "@/components/log/strength-bar";
import { LiftPercentileLine } from "@/components/log/lift-percentile-line";
import {
  LiftStrengthLevel,
  LiftTonnageRow,
} from "@/components/home-dashboard/session-exercise-block";
import { getLiftDetailUrl } from "@/components/lift-type-indicator";
import {
  LiftSuggestions,
  LiftTechniqueAssist,
  LiftVideoThumb,
  SmartAddButtons,
} from "@/components/log/add-controls";
import { CustomSetDraftRow } from "@/components/log/custom-set-draft-row";
import {
  buildLogSuggestionRecord,
  sendLogSuggestionRecord,
} from "@/lib/log-suggestion-telemetry";
import { SetRow } from "@/components/log/set-row";
import { getLiftBlockCoachingState } from "@/components/log/lift-block-coaching-state";
import {
  LOG_COACH_COMPARE_MODEL_ID,
  LOG_COACH_PRIMARY_MODEL_ID,
  SHOW_LOG_COACH_MODEL_NAMES,
  getLogCoachModelShortLabel,
} from "@/lib/ai/log-coach-models";
import { getAutoTimestampNotes } from "@/components/log/sheet-snapshot-utils";
import { getLiftArtwork, LiftArtworkImage } from "@/components/lift-artwork";

const YEARS_LOGGED_FOR_YEAR_BEST = 5;

export function LiftBlock({
  liftType,
  sets,
  rankings,
  highlights,
  parsedData,
  sessionDate,
  isMetric,
  topLiftsByTypeAndReps,
  topLiftsByTypeAndRepsLast12Months,
  tonnageStats,
  dashboardStage,
  sessionCount = 0,
  isPastSession,
  isWriteBlocked = false,
  isDeleteCooldownActive = false,
  collapseSuggestions = false,
  onUpdateSet,
  onDeleteSet,
  onAddSet,
  onNavigateToDate,
  previewMode = false,
  usedSessionUrls,
  onSessionUrlAccepted,
  onSessionUrlReleased,
  // The SJ AI Coach's live line, drawn under the sets (see LiveCoachLine).
  coachLine = null,
  coachGoal = null,
  // The live AI line's next set, offered as one of the add-set tiles:
  // { set: { reps, weight } | null, pending }, or null when it is off.
  aiNextSet = null,
}) {
  const { dataSource } = useUserLiftingData();
  const { age, bodyWeight, sex, standards, bioDataIsDefault } = useAthleteBio();
  const isNewAthlete = isEarlyStrengthJourneyStage(dashboardStage);
  // Stand-in details would set a stranger's starting weight. Without their own
  // a new athlete starts a new lift from the empty bar.
  const startingStandards = isNewAthlete && bioDataIsDefault ? null : standards;
  const { getColor } = useLiftColors();
  const prefersReducedMotion = useReducedMotion();
  const e1rmFormula =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
      initializeWithValue: false,
    }) ?? "Brzycki";
  const hasBioData =
    age && bodyWeight && standards && Object.keys(standards).length > 0;

  // Only use confirmed (non-pending) sets for last-set reference
  const realSets = sets.filter((s) => !s._pending);
  const lastRealSet = realSets[realSets.length - 1];
  // Any lift we have drawn gets its diagram, not only the Big Four.
  const artworkSrc = getLiftArtwork(liftType);
  const liftColor = getColor(liftType);
  const liftBlockRef = useRef(null);
  const shakeTimerRef = useRef(null);
  const activeCelebrationTimerRef = useRef(null);
  const initialCelebrationPassRef = useRef(true);
  const previousCelebrationKeysRef = useRef(new Map());
  const [isCelebrationShaking, setIsCelebrationShaking] = useState(false);
  const [activeCelebrationKey, setActiveCelebrationKey] = useState(null);
  const [customDraftSeed, setCustomDraftSeed] = useState(0);
  const [customDraftConfig, setCustomDraftConfig] = useState(null);
  const [initialPassiveRowKeys] = useState(
    () =>
      new Set(
        sets.map((set, index) => getSetIdentityKey(set, `initial-${index}`)),
      ),
  );
  const [initialPassiveRowOrder] = useState(
    () =>
      new Map(
        sets.map((set, index) => [
          getSetIdentityKey(set, `initial-${index}`),
          index,
        ]),
      ),
  );
  // A save in progress never locks a row; the sync queues what the lifter
  // does next. See isWriteBlocked in pages/log.js for what does.
  const canEditSets =
    !previewMode && !isWriteBlocked && typeof onUpdateSet === "function";
  const canDeleteSets =
    !previewMode && !isWriteBlocked && typeof onDeleteSet === "function";
  const canAddSets = !previewMode && typeof onAddSet === "function";
  const trainingAgeYears = useMemo(
    () => getTrainingAgeYears(parsedData, sessionDate),
    [parsedData, sessionDate],
  );

  // Show a one-time hint for new users (first ~20 sessions)
  const showSuggestionHint = useMemo(() => {
    if (!parsedData) return false;
    const dates = new Set();
    for (const e of parsedData) {
      dates.add(e.date);
    }
    return dates.size <= 20;
  }, [parsedData]);

  const closeCustomSetDraft = useCallback(() => {
    setCustomDraftConfig(null);
  }, []);

  // Reserve the video column for the whole lift once any of its sets carries a
  // playable link, so the marks line up and the notes column stops jumping
  // between filmed and unfilmed rows.
  const hasAnyVideo = useMemo(
    () => sets.some((set) => Boolean(getVideoSourceMeta(set.URL ?? ""))),
    [sets],
  );

  const { sessionTopWeight, topSetLabel, standouts, level } = highlights;

  // Recompute tonnage stats using optimistic reps/weight so the tonnage
  // row updates instantly as the user edits inline.
  const optimisticTonnageStats = useMemo(() => {
    if (!tonnageStats) return null;
    const optimisticTonnage = sets.reduce(
      (sum, s) => sum + (s.weight ?? 0) * (s.reps ?? 0),
      0,
    );
    if (optimisticTonnage === tonnageStats.currentLiftTonnage)
      return tonnageStats;
    const { avgLiftTonnage } = tonnageStats;
    return {
      ...tonnageStats,
      currentLiftTonnage: optimisticTonnage,
      pctDiff:
        avgLiftTonnage > 0
          ? ((optimisticTonnage - avgLiftTonnage) / avgLiftTonnage) * 100
          : null,
      shouldShowComparison:
        sets.length >= 4 ||
        (avgLiftTonnage > 0 && optimisticTonnage >= avgLiftTonnage * 0.4),
    };
  }, [tonnageStats, sets]);

  // The heaviest this lift has ever gone, in the unit a custom set would be
  // entered in. The draft row uses it to catch a slipped extra digit.
  const customSetUnitType = lastRealSet?.unitType ?? (isMetric ? "kg" : "lb");
  const heaviestWeight = useMemo(() => {
    const lanes = topLiftsByTypeAndReps?.[liftType];
    if (!Array.isArray(lanes)) return null;
    let heaviest = 0;
    for (const lane of lanes) {
      const top = lane?.[0];
      if (!top) continue;
      const { value } = getDisplayWeight(top, customSetUnitType === "kg");
      if (value > heaviest) heaviest = value;
    }
    return heaviest > 0 ? heaviest : null;
  }, [topLiftsByTypeAndReps, liftType, customSetUnitType]);

  const openCustomSetDraft = useCallback(
    (suggestion) => {
      if (!canAddSets) return;
      setCustomDraftSeed((prev) => prev + 1);
      setCustomDraftConfig({
        suggestion,
        unitType: suggestion?.unitType ?? customSetUnitType,
        notes: getAutoTimestampNotes(),
      });
    },
    [canAddSets, customSetUnitType],
  );

  // Read warmup settings from localStorage (shared with warmup calculator page)
  const storedBarType =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.WARMUPS_BAR_TYPE, {
      initializeWithValue: false,
    }) ?? null;
  const storedPlatePreference =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.WARMUPS_PLATE_PREFERENCE, {
      initializeWithValue: false,
    }) ?? "blue";
  const defaultBarWeight = getDefaultBarbellWeight({
    isMetric,
    sex,
    storedBarType,
  });

  const rulesCoachState = useMemo(
    () =>
      getLiftBlockCoachingState({
        dashboardStage,
        isMetric,
        lastRealSet,
        liftType,
        parsedData,
        realSets,
        sessionDate,
        sex,
        standards: startingStandards,
        storedBarType,
        storedPlatePreference,
        topLiftsByTypeAndReps,
        topLiftsByTypeAndRepsLast12Months,
      }),
    [
      dashboardStage,
      isMetric,
      lastRealSet,
      liftType,
      parsedData,
      realSets,
      sessionDate,
      sex,
      startingStandards,
      storedBarType,
      storedPlatePreference,
      topLiftsByTypeAndReps,
      topLiftsByTypeAndRepsLast12Months,
    ],
  );
  const inSessionCoachState = useMemo(
    () =>
      withAiNextSetTile(rulesCoachState, aiNextSet, {
        isPastSession,
        isMetric,
        fallbackUnitType: customSetUnitType,
      }),
    [rulesCoachState, aiNextSet, isPastSession, isMetric, customSetUnitType],
  );

  // Anonymous suggestion telemetry: what we offered, and what the athlete
  // chose or typed instead. Built before the set lands, so "today" is the
  // session as the suggestions saw it.
  const recordSuggestionTelemetry = useCallback(
    (event, details) => {
      sendLogSuggestionRecord(
        buildLogSuggestionRecord({
          event,
          coachState: inSessionCoachState,
          liftType,
          sessionDate,
          isMetric,
          isPastSession,
          realSets,
          ...details,
        }),
      );
    },
    [
      inSessionCoachState,
      liftType,
      sessionDate,
      isMetric,
      isPastSession,
      realSets,
    ],
  );

  // `suggestion` arrives only from a suggested set button, never from the
  // plain "Add set" shown when there is nothing to suggest.
  const handleSuggestedAddSet = useCallback(
    async (setFields, suggestion) => {
      if (!canAddSets) return;
      setCustomDraftConfig(null);
      if (Number.isInteger(suggestion?.index)) {
        recordSuggestionTelemetry("suggestion", {
          pickedIndex: suggestion.index,
        });
      }
      await onAddSet(setFields);
    },
    [canAddSets, onAddSet, recordSuggestionTelemetry],
  );

  const handleCustomDraftCommit = useCallback(
    async (setFields) => {
      if (!canAddSets) return;
      const suggestion = customDraftConfig?.suggestion;
      if (
        suggestion &&
        suggestion.reps === setFields.reps &&
        suggestion.weight === setFields.weight &&
        inSessionCoachState?.buttons?.[suggestion.index]?.kind ===
          suggestion.kind
      ) {
        return handleSuggestedAddSet(setFields, suggestion);
      }
      setCustomDraftConfig(null);
      recordSuggestionTelemetry("custom", { entered: setFields });
      await onAddSet(setFields);
    },
    [
      canAddSets,
      onAddSet,
      recordSuggestionTelemetry,
      customDraftConfig,
      handleSuggestedAddSet,
      inSessionCoachState,
    ],
  );

  // Find the set index with the heaviest e1RM for the strength badge
  const canShowStrength =
    (isOwnData(dataSource) || dataSource === "demo") && hasBioData;
  const { bestE1rmIndex, bestE1rmValue } = useMemo(() => {
    if (!canShowStrength) return { bestE1rmIndex: -1, bestE1rmValue: 0 };
    let bestIdx = -1;
    let bestVal = 0;
    sets.forEach((s, i) => {
      const reps = s.reps ?? 0;
      // In the unit the badge and percentile line read it in (isMetric), not
      // the unit the set was logged in: a kg set under an lb preference was
      // being rated as that many pounds.
      const weight = getDisplayWeight(s, isMetric).value ?? 0;
      if (reps > 0 && weight > 0) {
        const e1rm = estimateE1RM(reps, weight, e1rmFormula);
        if (e1rm > bestVal) {
          bestVal = e1rm;
          bestIdx = i;
        }
      }
    });
    return { bestE1rmIndex: bestIdx, bestE1rmValue: bestVal };
  }, [sets, canShowStrength, e1rmFormula, isMetric]);

  // The lift's best ever, for the mark on the strength bar. After years of
  // training that can be a long way off, so those lifters also get the best
  // of the last 12 months to chase.
  const { bestEverSet, yearBestSet } = useMemo(() => {
    const loggedYears = getTrainingAgeYears(
      parsedData,
      parsedData?.at(-1)?.date,
    );
    const options = { e1rmFormula, isMetric };
    return {
      bestEverSet: getBestE1rmSet(topLiftsByTypeAndReps?.[liftType], options),
      yearBestSet:
        loggedYears > YEARS_LOGGED_FOR_YEAR_BEST
          ? getBestE1rmSet(
              topLiftsByTypeAndRepsLast12Months?.[liftType],
              options,
            )
          : null,
    };
  }, [
    parsedData,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    liftType,
    e1rmFormula,
    isMetric,
  ]);

  const prMeta = useMemo(() => {
    return sets.map((s, index) => {
      const effectiveSet = s;
      const rankingMeta = rankings[index];
      if (
        s._pending ||
        !effectiveSet.reps ||
        !isValidLiftWeight(liftType, effectiveSet.weight)
      ) {
        return {
          status: null,
          message: null,
          scope: null,
          badges: [],
          celebration: {
            tier: "none",
            score: CELEBRATION_TIERS.none,
            reason: null,
          },
          celebrationKey: null,
        };
      }

      const standout = standouts[index] && {
        scope: "since",
        message: standouts[index].message,
        previous: standouts[index].previous,
        since: standouts[index].since,
        reps: effectiveSet.reps,
      };
      const rankingBadges = getLogRankingBadges({
        lifetime: rankingMeta?.lifetime,
        standout,
        trainingAgeYears,
      }).map((badge) => ({
        ...badge,
        detail: getPrBadgeDetail({
          badge,
          set: s,
          effectiveSet,
          lane: topLiftsByTypeAndReps?.[liftType]?.[effectiveSet.reps - 1],
          isMetric,
        }),
      }));
      const primaryBadge = rankingBadges[0] ?? null;
      const celebration = getCelebrationTier({
        rankingMeta,
        isStandout: Boolean(standout && !standouts[index].rank),
        reps: effectiveSet.reps,
        trainingAgeYears,
      });
      const celebrationKey =
        celebration.tier !== "none"
          ? [
              getSetIdentityKey(
                s,
                `${liftType}-${effectiveSet.reps}-${effectiveSet.weight}`,
              ),
              celebration.tier,
              primaryBadge?.scope ?? "lifetime",
              primaryBadge?.rank ?? primaryBadge?.since ?? "na",
            ].join(":")
          : null;

      if (s.isHistoricalPR) {
        return {
          status: primaryBadge?.scope ?? "lifetime",
          message: primaryBadge?.message ?? null,
          scope: primaryBadge?.scope ?? "lifetime",
          badges: rankingBadges,
          celebration,
          celebrationKey,
        };
      }

      if (primaryBadge) {
        return {
          status: primaryBadge.scope,
          message: primaryBadge.message,
          scope: primaryBadge.scope,
          badges: rankingBadges,
          celebration,
          celebrationKey,
        };
      }
      return {
        status: null,
        message: null,
        scope: null,
        badges: [],
        celebration,
        celebrationKey,
      };
    });
  }, [
    sets,
    liftType,
    isMetric,
    topLiftsByTypeAndReps,
    trainingAgeYears,
    rankings,
    standouts,
  ]);

  const liftSessionHistory = useMemo(
    () => getLiftSessionHistory(parsedData, liftType, sessionDate),
    [parsedData, liftType, sessionDate],
  );

  // A #1 PR already says it beat last time, so a single progression only
  // speaks up for the quieter wins. A streak is news a PR badge cannot carry,
  // so it shows either way.
  const progressionBadges = useMemo(() => {
    const badges = getProgressionBadges({
      sets: sets,
      history: liftSessionHistory,
      sessionDate,
      liftType,
    });
    return badges.map((badge, index) =>
      badge &&
      badge.streak < 2 &&
      prMeta[index]?.badges?.some((pr) => pr.rank === 0)
        ? null
        : badge,
    );
  }, [sets, liftSessionHistory, sessionDate, liftType, prMeta]);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      if (activeCelebrationTimerRef.current)
        clearTimeout(activeCelebrationTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const currentKeys = new Map(
      sets.map((set, index) => [
        getSetIdentityKey(set, `pending-${index}`),
        prMeta[index]?.celebrationKey ?? null,
      ]),
    );

    if (initialCelebrationPassRef.current || isPastSession) {
      initialCelebrationPassRef.current = false;
      previousCelebrationKeysRef.current = currentKeys;
      return;
    }

    const newlyQualified = sets
      .map((set, index) => {
        const rowKey = getSetIdentityKey(set, `pending-${index}`);
        const meta = prMeta[index];
        const previousKey = previousCelebrationKeysRef.current.get(rowKey);

        if (!meta?.celebrationKey || meta.celebrationKey === previousKey) {
          return null;
        }

        return {
          rowKey,
          celebration: meta.celebration,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.celebration.score - a.celebration.score);

    previousCelebrationKeysRef.current = currentKeys;

    if (!newlyQualified.length) return;

    const winner = newlyQualified[0];
    setActiveCelebrationKey(winner.rowKey);
    if (activeCelebrationTimerRef.current)
      clearTimeout(activeCelebrationTimerRef.current);
    activeCelebrationTimerRef.current = setTimeout(() => {
      setActiveCelebrationKey(null);
    }, 2200);

    // Felt, not seen, so it plays whatever the motion setting.
    buzzForCelebration(winner.celebration.tier);

    if (prefersReducedMotion) return;

    fireSetCelebrationConfetti(winner.celebration.tier, liftBlockRef.current);

    if (winner.celebration.tier === "confettiLargeShake") {
      setIsCelebrationShaking(true);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = setTimeout(() => {
        setIsCelebrationShaking(false);
      }, 600);
    }
  }, [sets, prMeta, isPastSession, prefersReducedMotion]);

  const shouldShowTonnage = useMemo(() => {
    if (!tonnageStats) return false;
    if (sessionCount >= 10) return true;
    if (!hasBioData || !topLiftsByTypeAndReps?.[liftType]) return false;

    const { strengthRating } = getTopLiftStats(
      topLiftsByTypeAndReps[liftType],
      liftType,
      standards,
      e1rmFormula,
    );

    return (
      strengthRating === "Intermediate" ||
      strengthRating === "Advanced" ||
      strengthRating === "Elite"
    );
  }, [
    tonnageStats,
    sessionCount,
    hasBioData,
    topLiftsByTypeAndReps,
    liftType,
    standards,
    e1rmFormula,
  ]);

  const guideUrl = getLiftDetailUrl(liftType);
  const headerVideoAssist =
    inSessionCoachState?.journeyTechniqueAssist?.videoAssist ?? null;

  return (
    <div
      ref={liftBlockRef}
      // `lift-card` owns the colour wash and border tint so the alphas can differ
      // per theme — see the .lift-card block in globals.css.
      // Without the add-set footer (a preview) the card needs its own floor.
      className={`lift-card bg-card relative overflow-hidden rounded-xl border ${
        canAddSets ? "" : "pb-4 md:pb-5"
      }`}
      style={{
        "--lift-color": liftColor,
        animation: isCelebrationShaking
          ? "log-pr-shake 0.6s ease-in-out"
          : undefined,
      }}
    >
      <div
        className="absolute inset-x-0 top-0 h-1 rounded-t-xl dark:h-1.5"
        style={{ backgroundColor: liftColor }}
      />
      {/* Header: the lift's face. Drawing, name and today's top set, the
          last session with a way on to the full guide, and on desktop the
          form-check video to the right. */}
      <div className="flex gap-3 px-3 pt-3 sm:px-4 sm:pt-4 md:gap-6 md:px-5 md:pt-6">
        {artworkSrc && (
          <Link
            href={getLiftDetailUrl(liftType)}
            // On a phone the drawing takes a good share of the row's width
            // and sits centred against the text beside it, however many
            // lines that text wraps to.
            aria-label={`View ${liftType} history`}
            style={{
              background:
                "radial-gradient(ellipse closest-side, color-mix(in srgb, var(--lift-color) 18%, transparent), transparent)",
            }}
            className="flex w-[42%] max-w-48 shrink-0 items-center justify-center self-stretch md:w-auto md:max-w-none md:self-start"
          >
            <LiftArtworkImage
              src={artworkSrc}
              alt=""
              // 5:3 like the drawings, so the lifter fills the box.
              width={213}
              height={128}
              // PNG drawings would otherwise go through the optimiser, which
              // costs more bytes than the indexed file (see lift-artwork.js).
              unoptimized
              className="h-auto w-full object-contain md:h-32 md:w-[13.3rem]"
            />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 pb-1">
            <Link
              href={getLiftDetailUrl(liftType)}
              className="text-foreground flex items-center gap-2 text-lg font-bold tracking-tight hover:underline md:text-2xl"
              style={{ textDecorationColor: liftColor }}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: liftColor }}
              />
              {liftType}
            </Link>
            {topSetLabel && (
              <span className="text-muted-foreground inline-flex flex-wrap items-baseline gap-x-1 rounded-lg bg-[color-mix(in_srgb,var(--lift-color)_10%,transparent)] px-2 py-0.5 text-xs">
                Top set{" "}
                <span className="text-foreground text-sm font-semibold tabular-nums">
                  {topSetLabel}
                </span>
              </span>
            )}
          </div>
          <LiftSuggestions
            liftType={liftType}
            sessionDate={sessionDate}
            parsedData={parsedData}
            isMetric={isMetric}
            onNavigateToDate={onNavigateToDate}
          />
          {guideUrl && (
            <Link
              href={guideUrl}
              aria-label={`${liftType} progress guide`}
              className="text-muted-foreground hover:text-foreground mt-1 inline-flex items-center gap-1 text-xs font-medium"
            >
              Progress guide
              <ChevronRight className="h-3.5 w-3.5 -rotate-45" />
            </Link>
          )}
        </div>
        {headerVideoAssist && (
          <div className="hidden w-60 shrink-0 md:block">
            <LiftVideoThumb videoAssist={headerVideoAssist} />
          </div>
        )}
      </div>

      {coachGoal}

      <LiftTechniqueAssist
        techniqueAssist={inSessionCoachState?.journeyTechniqueAssist}
        videoBesideHeader
      />

      {/* Set rows */}
      <div className="mx-3 mt-3 space-y-2 sm:mx-4 md:mx-5">
        {sets.map((set, idx) => {
          const rowIdentityKey = getSetIdentityKey(set, `pending-${idx}`);
          const shouldPassiveAnimate =
            !prefersReducedMotion && initialPassiveRowKeys.has(rowIdentityKey);
          const passiveDelay = shouldPassiveAnimate
            ? Math.min(
                (initialPassiveRowOrder.get(rowIdentityKey) ?? idx) * 0.06,
                0.3,
              )
            : 0;

          return (
            <SetRow
              key={rowIdentityKey}
              set={set}
              isMetric={isMetric}
              prMeta={prMeta[idx]}
              celebration={prMeta[idx]?.celebration ?? null}
              isActiveCelebration={activeCelebrationKey === rowIdentityKey}
              shouldPassiveAnimate={shouldPassiveAnimate}
              passiveDelay={passiveDelay}
              onUpdate={
                canEditSets
                  ? (patch) => onUpdateSet(rowIdentityKey, patch)
                  : undefined
              }
              onDelete={
                canDeleteSets ? () => onDeleteSet(rowIdentityKey) : null
              }
              isDeleteDisabled={isDeleteCooldownActive}
              usedSessionUrls={usedSessionUrls}
              onSessionUrlAccepted={onSessionUrlAccepted}
              onSessionUrlReleased={onSessionUrlReleased}
              reserveVideoSlot={hasAnyVideo}
              progressionBadge={progressionBadges[idx] ?? null}
              weightFraction={
                sessionTopWeight > 0
                  ? getDisplayWeight(set, isMetric).value / sessionTopWeight
                  : null
              }
              strengthTooltip={
                idx === bestE1rmIndex ? (
                  <StrengthLevelTooltipBody
                    liftType={liftType}
                    e1rmValue={bestE1rmValue}
                    standard={level?.standard}
                    isMetric={isMetric}
                    reps={set.reps}
                    e1rmFormula={e1rmFormula}
                  />
                ) : null
              }
              strengthBadge={
                idx === bestE1rmIndex ? (
                  <LiftStrengthLevel
                    badgeData={level}
                    liftType={liftType}
                    workouts={sets}
                    standards={standards}
                    e1rmFormula={e1rmFormula}
                    sessionDate={sessionDate}
                    age={age}
                    bodyWeight={bodyWeight}
                    sex={sex}
                    isMetric={isMetric}
                    asBadge
                    badgeClassName="h-8 rounded-full px-3 text-xs font-semibold"
                  />
                ) : null
              }
            />
          );
        })}
        {canAddSets && customDraftConfig && (
          <CustomSetDraftRow
            key={`custom-${liftType}-${customDraftSeed}`}
            liftType={liftType}
            unitType={customDraftConfig.unitType}
            defaultWeight={defaultBarWeight}
            defaultNotes={customDraftConfig.notes}
            initialReps={customDraftConfig.suggestion?.reps}
            initialWeight={customDraftConfig.suggestion?.weight}
            focusField={customDraftConfig.suggestion ? "notes" : "reps"}
            heaviestWeight={heaviestWeight}
            onCommit={handleCustomDraftCommit}
            onCancel={closeCustomSetDraft}
            disabled={isWriteBlocked}
          />
        )}
      </div>
      {coachLine}
      {canShowStrength && bestE1rmValue > 0 && (
        <div className="mx-3 mt-3 sm:mx-4 md:mx-5">
          <StrengthBar
            liftType={liftType}
            e1rmValue={bestE1rmValue}
            standards={standards}
            age={age}
            sessionDate={sessionDate}
            bodyWeight={bodyWeight}
            sex={sex}
            isMetric={isMetric}
            reps={sets[bestE1rmIndex]?.reps}
            e1rmFormula={e1rmFormula}
            bestSet={bestEverSet}
            yearBestSet={yearBestSet}
            showNextLevel={!isNewAthlete}
          />
        </div>
      )}
      {canShowStrength && bestE1rmValue > 0 && (
        <div className="mx-3 mt-2 sm:mx-4 md:mx-5">
          <LiftPercentileLine
            liftType={liftType}
            e1rmValue={bestE1rmValue}
            age={age}
            bodyWeight={bodyWeight}
            sex={sex}
            isMetric={isMetric}
          />
        </div>
      )}
      {shouldShowTonnage && (
        <div className="mx-3 mt-3 sm:mx-4 md:mx-5">
          <LiftTonnageRow
            liftType={liftType}
            stats={optimisticTonnageStats}
            isMetric={isMetric}
          />
        </div>
      )}

      {/* Add-set buttons — card footer (hidden in preview mode) */}
      {canAddSets && (
        <SmartAddButtons
          inSessionCoachState={inSessionCoachState}
          lastRealSet={lastRealSet}
          liftType={liftType}
          onAddSet={handleSuggestedAddSet}
          onStartCustomSet={openCustomSetDraft}
          showHint={showSuggestionHint}
          isPastSession={isPastSession}
          collapseSuggestions={collapseSuggestions}
          disabled={isWriteBlocked}
        />
      )}
    </div>
  );
}

/**
 * The add-set tiles with the live AI line's next set among them. A rules
 * tile for the same set keeps its own words; otherwise the AI's set takes
 * the last of the four places. While a new line is on its way the last place
 * is held by a quiet placeholder, so no tile moves under a thumb. Every tile
 * looks the same: `ai` and `kind` are for placing and telemetry, not display.
 *
 * When one is set, the compare model's next set (see
 * lib/ai/log-coach-models.js) is offered the same way, in the place before
 * the coach's, and each AI tile names its model. A set both models chose is one
 * tile naming both. Telemetry tells them apart by kind: DeepSeek
 * Flash's are "ds-...", as they were while it was the compare model. Sonnet's
 * were "ai-..." and shared ones "ai-ds-..." until Dec 22 2026; a compare
 * model now takes "ai-...".
 */
function withAiNextSetTile(
  state,
  aiNextSet,
  { isPastSession, isMetric, fallbackUnitType },
) {
  const buttons = state?.buttons;
  // "history" means the lift has prior sessions, even when logging today.
  if (!aiNextSet || !buttons?.length || isPastSession) return state;
  const unitType = buttons[0]?.unitType ?? fallbackUnitType;
  const increment = unitType === "kg" ? 2.5 : 5;
  const toTile = (set) =>
    set
      ? {
          reps: set.reps,
          weight:
            Math.round(
              convertWeight(set.weight, isMetric ? "kg" : "lb", unitType) /
                increment,
            ) * increment,
        }
      : null;
  const primary = toTile(aiNextSet.set);
  const compare = toTile(aiNextSet.compareSet);
  const coach = getLogCoachModelShortLabel(LOG_COACH_PRIMARY_MODEL_ID);
  const other = getLogCoachModelShortLabel(
    aiNextSet.compareModel ?? LOG_COACH_COMPARE_MODEL_ID,
  );
  const same = (a, b) => a && b && a.reps === b.reps && a.weight === b.weight;
  const both = same(primary, compare);

  // Each pick: mark a matching rules tile, or add its own tile.
  let tiles = buttons.map((button) => ({ ...button }));
  const extra = [];
  const pick = (set, prefix, label) => {
    const modelLabel = SHOW_LOG_COACH_MODEL_NAMES ? `AI · ${label}` : null;
    const match = tiles.findIndex((button) => same(button, set));
    if (match !== -1) {
      const tile = tiles[match];
      tiles[match] = {
        ...tile,
        kind: `${prefix}-${tile.kind ?? "rule"}`,
        ai: true,
        sublabel: modelLabel ?? tile.sublabel,
      };
      return;
    }
    extra.push({
      kind: `${prefix}-next`,
      ai: true,
      label: `${set.reps}@${set.weight}${unitType}`,
      sublabel: modelLabel ?? "try this",
      reps: set.reps,
      weight: set.weight,
      unitType,
    });
  };
  if (both) pick(primary, "ai-ds", `${coach} + ${other}`);
  else {
    if (compare) pick(compare, "ai", other);
    if (primary) pick(primary, "ds", coach);
  }
  const pending =
    !primary && aiNextSet.pending
      ? [{ kind: "ai-pending", pending: true, unitType }]
      : [];
  const added = [...extra, ...pending];
  if (!added.length) return { ...state, buttons: tiles };
  // The added tiles take the last places of the four, keeping marked tiles.
  const room = Math.max(
    1,
    Math.min(4, tiles.length + added.length) - added.length,
  );
  const marked = tiles.filter((tile) => tile.ai).slice(0, room);
  const plain = tiles.filter((tile) => !tile.ai).slice(0, room - marked.length);
  const keptSet = new Set([...marked, ...plain]);
  tiles = tiles.filter((tile) => keptSet.has(tile));
  return { ...state, buttons: [...tiles, ...added] };
}

// One line of context for a PR badge's tooltip. A "best in" badge names the
// set that last did as much, a #1 names the record it just passed, and anything
// below #1 names the record it is chasing.
function getPrBadgeDetail({ badge, set, effectiveSet, lane, isMetric }) {
  const describe = (entry) => {
    const { value, unit } = getDisplayWeight(entry, isMetric);
    const date = new Date(`${entry.date}T00:00:00`).toLocaleDateString(
      "en-US",
      { month: "short", day: "numeric", year: "numeric" },
    );
    return `${entry.reps}@${value}${unit} on ${date}`;
  };
  if (badge.previous) {
    return `The last set to match or beat this was ${describe(badge.previous)}.`;
  }
  if (!Array.isArray(lane) || lane.length === 0) return null;
  const reps = effectiveSet.reps;

  // The lane holds the saved version of this set, so skip it by row, by
  // object, or by its exact values when there is no row yet.
  const isThisSet = (entry) =>
    entry === set ||
    (set.rowIndex != null
      ? entry.rowIndex === set.rowIndex
      : entry.date === effectiveSet.date &&
        entry.reps === effectiveSet.reps &&
        entry.weight === effectiveSet.weight &&
        entry.unitType === effectiveSet.unitType);

  const other = lane.find((entry) => !isThisSet(entry));
  if (badge.rank === 0) {
    return other
      ? `New lifetime best ${reps}RM. It passes ${describe(other)}.`
      : `Your first ${reps}RM on record. Every one from here builds on it.`;
  }
  return other ? `Your lifetime best ${reps}RM is ${describe(other)}.` : null;
}

// A lifetime ranking never goes stale, and a "best in" badge is fixed to the
// day of the lift. A lifetime #1 needs no second badge saying it was a while.
function getLogRankingBadges({ lifetime, standout, trainingAgeYears }) {
  if (lifetime?.rank === 0) return [lifetime];
  if (trainingAgeYears > 2) return [lifetime, standout].filter(Boolean);
  return [standout ?? lifetime].filter(Boolean);
}

// The set with the highest e1RM in one lift's PR table, in the display unit.
function getBestE1rmSet(lanes, { e1rmFormula, isMetric }) {
  let best = null;
  for (const lane of lanes ?? []) {
    const top = lane?.[0];
    if (!top) continue;
    const e1rm = estimateEntryE1RM(top, e1rmFormula, isMetric ? "kg" : "lb");
    if (e1rm > (best?.e1rm ?? 0)) {
      best = {
        e1rm,
        reps: top.reps,
        weight: getDisplayWeight(top, isMetric).value,
        date: top.date,
      };
    }
  }
  return best;
}
