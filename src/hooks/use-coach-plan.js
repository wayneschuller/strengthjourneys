/**
 * Today's plan from the SJ AI Coach, laid over the rules plan (see
 * lib/ai/coach-plan.js). One plan per day, sheet, unit and recent history, kept in
 * localStorage for the date, so /log and the home dashboard share it, and a
 * second surface mounting while the first asks waits for the same request.
 *
 * Asks only when the coach is on, the plan is for today, the rules plan is a
 * pattern plan (a new lifter keeps the novice workout) and nothing is logged
 * yet today. Until the answer comes, or if it fails or nothing in it holds
 * up, the rules plan shows unchanged. Logging today keeps the plan,
 * with each lift already logged today marked doneToday.
 *
 * When one is set, the compare model (lib/ai/log-coach-models.js)
 * writes its own plan from the same facts, kept apart under its own key and
 * returned as `comparePlan` to show beside the coach's. It never drives the
 * cards or the lift blocks' targets.
 *
 * @param {Object} args
 * @param {Object|null} args.rulesPlan From getNextLiftPlan.
 * @param {string} args.referenceDate YYYY-MM-DD.
 * @returns {Object|null} The coach's plan, or rulesPlan.
 */

import { useMemo } from "react";

import { useEventCallback } from "usehooks-ts";
import useSWR from "swr";

import { useCoachReady } from "@/hooks/use-coach-account";
import { useCoachLiftingSummaryInputs } from "@/hooks/use-coach-lifting-summary";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import {
  buildCoachNextSessionRequest,
  buildCoachPlanRequest,
  getHeaviestByLift,
  mergeCoachPlan,
} from "@/lib/ai/coach-plan";
import { reachedCoachGoal } from "@/lib/ai/coach-session";
import { planTargetsOnly, sharesLess } from "@/lib/ai/coach-sharing";
import {
  LOG_COACH_COMPARE_MODEL_ID,
  LOG_COACH_PRIMARY_MODEL_ID,
} from "@/lib/ai/log-coach-models";
import { getTrainingDayFit } from "@/lib/next-session";
import { hashSeed } from "@/lib/copy-variants";
import {
  formatDateToYmdLocal,
  getDaysBetweenYmd,
  shiftYmd,
} from "@/lib/date-utils";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { devLog } from "@/lib/processing-utils";

// Rows that are not training: a day with only these is still untrained.
const NOT_TRAINING = new Set(["Session Note", "Bodyweight"]);

export function useCoachPlan({ rulesPlan, referenceDate }) {
  const ready = useCoachReady();
  const { parsedData, dataSource, sheetInfo, parsedDataReadAt } =
    useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const today = formatDateToYmdLocal(new Date());
  const summaryInputs = useCoachLiftingSummaryInputs({ today });
  const ssid = sheetInfo?.ssid;

  // Opted in on this sheet, so a plan is likely, though the account and the
  // live rows may still be loading.
  const likely =
    ready !== false &&
    summaryInputs.sharing.automatic &&
    ssid &&
    dataSource === "sheet" &&
    referenceDate === today &&
    rulesPlan?.mode === "pattern";
  const eligible =
    likely &&
    ready &&
    // A phone can open on yesterday's saved sheet. Wait until the live
    // rows themselves have been parsed, even if the fetch already finished.
    parsedDataReadAt != null;

  const { trainedToday, liftsDoneToday, lastSessionDate, dayFit, historyKey } =
    useMemo(() => {
      const done = new Map();
      const recent = [];
      const pastDates = [];
      const cutoff = shiftYmd(today, -7);
      let last = null;
      for (const entry of eligible ? parsedData : []) {
        if (!entry?.date || NOT_TRAINING.has(entry.liftType)) continue;
        if (entry.date === today) {
          if (!done.has(entry.liftType)) done.set(entry.liftType, []);
          done.get(entry.liftType).push(entry);
        } else if (entry.date < today) {
          pastDates.push(entry.date);
          if (!last || entry.date > last) last = entry.date;
          if (entry.date >= cutoff) {
            recent.push([
              entry.date,
              entry.liftType,
              entry.reps,
              entry.weight,
              entry.unitType,
              // Hashed below. Always counted, so switching notes on or off
              // doesn't look like an edited log.
              entry.notes,
            ]);
          }
        }
      }
      const fit = eligible ? getTrainingDayFit(pastDates, today) : null;
      return {
        trainedToday: done.size > 0,
        liftsDoneToday: done,
        lastSessionDate: last,
        dayFit: fit,
        // A backfill or correction must invalidate both caches, but today's
        // own sets only mark targets done. Keep raw notes out of cache keys.
        historyKey: hashSeed(
          JSON.stringify([
            LOG_COACH_PRIMARY_MODEL_ID,
            last,
            recent,
            fit,
            rulesPlan?.lifts.map(({ liftType, lastDate, lastTopSet }) => [
              liftType,
              lastDate,
              lastTopSet,
            ]),
          ]),
        ),
      };
    }, [eligible, parsedData, today, rulesPlan]);

  const heaviestByLift = useMemo(
    () => (eligible ? getHeaviestByLift(parsedData, isMetric) : null),
    [eligible, parsedData, isMetric],
  );

  // Share pending and successful requests across the dashboard and /log.
  // A failed generation costs a model call too. Only retry on user action
  // or a new visit, never in a background loop.
  // A first visit can still be loading the summary module when consent changes.
  const stillAllowed = useEventCallback(
    (id, scope) =>
      eligible && ssid === id && scope === summaryInputs.sharing.cacheKey,
  );
  const fetchPlan = (storageKey, modelId) =>
    loadPlan({
      allowed: () => stillAllowed(ssid, summaryInputs.sharing.cacheKey),
      today,
      ssid,
      isMetric,
      trainedToday,
      historyKey,
      scope: summaryInputs.sharing.cacheKey,
      storageKey,
      modelId,
      valid: (plan) =>
        mergeCoachPlan(rulesPlan, plan, { heaviestByLift, isMetric }),
      buildBody: (buildCoachLiftingSummary) => ({
        request: buildCoachPlanRequest({
          plan: rulesPlan,
          today,
          isMetric,
          lastSessionDate,
          parsedData,
          dayFit,
        }),
        liftingContext: buildCoachLiftingSummary(summaryInputs),
        today,
      }),
    });
  const swrOptions = {
    revalidateIfStale: false,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  };
  const planKey = eligible
    ? [
        "/api/log-coach/plan",
        ssid,
        today,
        isMetric,
        historyKey,
        summaryInputs.sharing.cacheKey,
      ]
    : null;
  const { data: coach, isValidating } = useSWR(
    planKey,
    () => fetchPlan(LOCAL_STORAGE_KEYS.LOG_COACH_PLAN, null),
    swrOptions,
  );
  const { data: compareCoach } = useSWR(
    planKey && LOG_COACH_COMPARE_MODEL_ID
      ? [...planKey, LOG_COACH_COMPARE_MODEL_ID]
      : null,
    () =>
      fetchPlan(
        LOCAL_STORAGE_KEYS.LOG_COACH_PLAN_COMPARE,
        LOG_COACH_COMPARE_MODEL_ID,
      ),
    swrOptions,
  );

  // The compare model's plan as it would stand, for showing only.
  const comparePlan = useMemo(() => {
    if (!eligible || !compareCoach) return null;
    const merged = mergeCoachPlan(rulesPlan, compareCoach, {
      heaviestByLift,
      isMetric,
    });
    if (!merged) return null;
    return {
      model: compareCoach.model ?? LOG_COACH_COMPARE_MODEL_ID,
      note: merged.coachNote,
      lifts: merged.lifts.slice(0, merged.coachLiftCount),
    };
  }, [eligible, compareCoach, rulesPlan, heaviestByLift, isMetric]);

  const plan = useMemo(() => {
    // coachExpected covers the whole wait, from page open. It can stay on if
    // the sheet or account check never answers, so whoever hides the rules
    // plan for it needs a time limit.
    if (!eligible) {
      return likely ? { ...rulesPlan, coachExpected: true } : rulesPlan;
    }
    const merged = mergeCoachPlan(rulesPlan, coach, {
      heaviestByLift,
      isMetric,
    });
    if (!merged) {
      if (trainedToday) {
        return isValidating ? { ...rulesPlan, coachExpected: true } : rulesPlan;
      }
      return {
        ...rulesPlan,
        coachExpected: isValidating,
        coachPending: isValidating,
      };
    }
    return {
      ...merged,
      coachModel: coach?.model ?? null,
      coachAsked: coach?.asked ?? null,
      // "today or tomorrow" when the session could be on either day.
      coachDayLabel: trainedToday ? null : getOtherDayLabel(dayFit, today),
      lifts: merged.lifts.map((lift) =>
        liftsDoneToday.has(lift.liftType)
          ? {
              ...lift,
              doneToday: true,
              targetReached: reachedCoachGoal(
                lift,
                liftsDoneToday.get(lift.liftType),
              ),
            }
          : lift,
      ),
    };
  }, [
    likely,
    eligible,
    liftsDoneToday,
    dayFit,
    today,
    coach,
    rulesPlan,
    heaviestByLift,
    isMetric,
    trainedToday,
    isValidating,
  ]);

  return useMemo(
    () => (plan && comparePlan ? { ...plan, comparePlan } : plan),
    [plan, comparePlan],
  );
}

/**
 * The coach's plan for the session after today's, once the lifter has
 * trained today: the day to lift again, a note for the days between, and
 * the lifts with targets. The compare model, when set, writes one too (see
 * lib/ai/log-coach-models.js), kept for the day in localStorage and asked
 * again only when today's lifts change. Null for anyone without the coach.
 *
 * @param {Object} args
 * @param {Object|null} args.rulesPlan From getNextLiftPlan, for today.
 * @param {string} args.referenceDate YYYY-MM-DD.
 * @param {{ days: number, date: string, label: string }|null} args.rhythm
 *   From getSuggestedNextSession.
 * @returns {{ plans: Array<{ model: string, day: string, note: string|null, lifts: Object[] }>, pending: boolean }|null}
 */
export function useCoachNextSession({ rulesPlan, referenceDate, rhythm }) {
  const ready = useCoachReady();
  const { parsedData, dataSource, sheetInfo, parsedDataReadAt } =
    useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const today = formatDateToYmdLocal(new Date());
  const summaryInputs = useCoachLiftingSummaryInputs({ today });
  const ssid = sheetInfo?.ssid;

  // Today's top set per lift: a lift added later today asks again.
  const todayKey = useMemo(() => {
    const best = {};
    for (const entry of parsedData ?? []) {
      if (entry?.date !== today || NOT_TRAINING.has(entry.liftType)) continue;
      const top = best[entry.liftType];
      if (!top || entry.weight > top[1]) {
        best[entry.liftType] = [entry.reps, entry.weight];
      }
    }
    return Object.keys(best).length
      ? hashSeed(JSON.stringify(Object.entries(best).sort()))
      : null;
  }, [parsedData, today]);

  const eligible =
    ready &&
    summaryInputs.sharing.automatic &&
    ssid &&
    dataSource === "sheet" &&
    parsedDataReadAt != null &&
    referenceDate === today &&
    rulesPlan?.mode === "pattern" &&
    Boolean(todayKey && rhythm);

  const heaviestByLift = useMemo(
    () => (eligible ? getHeaviestByLift(parsedData, isMetric) : null),
    [eligible, parsedData, isMetric],
  );
  // A new lift today or a different suggested day asks again.
  const planKey = `${LOG_COACH_PRIMARY_MODEL_ID}:${summaryInputs.sharing.cacheKey}:${todayKey}:${rhythm?.date ?? ""}`;

  // A first visit can still be loading the summary module when consent changes.
  const stillAllowed = useEventCallback(
    (id, scope) =>
      eligible && ssid === id && scope === summaryInputs.sharing.cacheKey,
  );
  const fetchPlan = (storageKey, modelId) =>
    loadPlan({
      allowed: () => stillAllowed(ssid, summaryInputs.sharing.cacheKey),
      today,
      ssid,
      isMetric,
      trainedToday: false,
      historyKey: planKey,
      storageKey,
      modelId,
      valid: (plan) =>
        typeof plan?.day === "string" &&
        mergeCoachPlan(rulesPlan, plan, { heaviestByLift, isMetric }),
      buildBody: (buildCoachLiftingSummary) => ({
        request: buildCoachNextSessionRequest({
          plan: rulesPlan,
          today,
          isMetric,
          parsedData,
          rhythm,
        }),
        liftingContext: buildCoachLiftingSummary(summaryInputs),
        today,
        forNextSession: true,
      }),
    });
  const swrOptions = {
    revalidateIfStale: false,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  };
  const key = eligible
    ? ["/api/log-coach/plan#next", ssid, today, isMetric, planKey]
    : null;
  const primary = useSWR(
    key,
    () => fetchPlan(LOCAL_STORAGE_KEYS.LOG_COACH_NEXT_PLAN, null),
    swrOptions,
  );
  const compare = useSWR(
    key && LOG_COACH_COMPARE_MODEL_ID
      ? [...key, LOG_COACH_COMPARE_MODEL_ID]
      : null,
    () =>
      fetchPlan(
        LOCAL_STORAGE_KEYS.LOG_COACH_NEXT_PLAN_COMPARE,
        LOG_COACH_COMPARE_MODEL_ID,
      ),
    swrOptions,
  );

  return useMemo(() => {
    if (!eligible) return null;
    const plans = [
      [primary.data, LOG_COACH_PRIMARY_MODEL_ID],
      [compare.data, LOG_COACH_COMPARE_MODEL_ID],
    ]
      .map(([plan, fallbackModel]) => {
        const merged = plan
          ? mergeCoachPlan(rulesPlan, plan, { heaviestByLift, isMetric })
          : null;
        if (!merged) return null;
        return {
          model: plan.model ?? fallbackModel,
          asked: plan.asked ?? null,
          day: plan.day.trim().slice(0, 24),
          note: merged.coachNote,
          lifts: merged.lifts.slice(0, merged.coachLiftCount),
        };
      })
      .filter(Boolean);
    return {
      plans,
      pending: primary.isValidating || compare.isValidating,
    };
  }, [
    eligible,
    primary.data,
    primary.isValidating,
    compare.data,
    compare.isValidating,
    rulesPlan,
    heaviestByLift,
    isMetric,
  ]);
}

// "today or tomorrow", or "today or Monday", when the session could as well
// be on another day. Null when it is simply today's, which includes a usual
// day's session that slipped to today.
function getOtherDayLabel(dayFit, today) {
  if (!dayFit?.otherDate) return null;
  const days = getDaysBetweenYmd(today, dayFit.otherDate);
  if (days === 1) return "today or tomorrow";
  const weekday = new Date(`${dayFit.otherDate}T12:00:00Z`).toLocaleDateString(
    "en-US",
    { weekday: "long", timeZone: "UTC" },
  );
  return `today or ${weekday}`;
}

// Only keep answers that produce at least one usable target. A rejected
// answer must not block another attempt for the rest of the day.
async function loadPlan({
  allowed,
  today,
  ssid,
  isMetric,
  trainedToday,
  historyKey,
  scope = null,
  storageKey,
  modelId,
  valid,
  buildBody,
}) {
  const key = storageKey;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      saved?.date === today &&
      saved.ssid === ssid &&
      saved.isMetric === isMetric &&
      saved.historyKey === historyKey &&
      // Before training, a sharing change earns a fresh plan. Once training
      // has started, keep the day's targets.
      ((saved.scope ?? null) === scope || trainedToday)
    ) {
      if (valid(saved.plan)) {
        devLog("[coach-plan] Using today's saved suggestion");
        return (saved.scope ?? null) !== scope && sharesLess(saved.scope, scope)
          ? planTargetsOnly(saved.plan)
          : saved.plan;
      }
      devLog("[coach-plan] No usable targets in saved suggestion");
      localStorage.removeItem(key);
    }
  } catch {
    devLog("[coach-plan] Could not read saved suggestion");
  }
  if (trainedToday) return null;

  let stage = "building training summary";
  try {
    const { buildCoachLiftingSummary } =
      await import("@/lib/ai/coach-lifting-summary");
    if (!allowed()) return null;
    const facts = buildBody(buildCoachLiftingSummary);
    const body = JSON.stringify({
      ...facts,
      ...(modelId ? { modelId } : {}),
    });
    stage = "requesting suggestion";
    const response = await fetch("/api/log-coach/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) {
      stage = "HTTP " + response.status;
      throw new Error(stage);
    }
    stage = "reading suggestion";
    const { plan: answer, model } = await response.json();
    // What it was sent stays with it, so a vote can say what it was judging.
    const plan = answer
      ? { ...answer, model: model ?? modelId, asked: facts.request }
      : answer;
    stage = "validating targets";
    if (!valid(plan)) throw new Error("No usable targets");
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          date: today,
          ssid,
          isMetric,
          historyKey,
          scope,
          plan,
        }),
      );
    } catch {
      devLog("[coach-plan] Could not save suggestion on this device");
    }
    devLog("[coach-plan] Received a usable suggestion");
    return plan;
  } catch (error) {
    devLog("[coach-plan] Failed while", stage, error?.name);
    throw error;
  }
}

/** The log's lift blocks follow the same validated plan as the cards, even
 * when the browser can't persist it. Never request a second plan here. */
export function useTodaysCoachPlanByLift({ rulesPlan, enabled }) {
  return useMemo(() => {
    const byLift = new Map();
    // The compare model's targets, shown beside the coach's on each lift.
    const compareByLift = new Map();
    if (!enabled) return { byLift, compareByLift, note: null };
    for (const lift of rulesPlan?.comparePlan?.lifts ?? []) {
      compareByLift.set(lift.liftType, {
        ...lift,
        model: rulesPlan.comparePlan.model,
      });
    }
    // A new athlete's session carries its targets onto the log too, so the
    // live lines work towards the same weights.
    if (rulesPlan?.mode === "novice") {
      for (const lift of rulesPlan.lifts) {
        const target = lift.nextTopSet ?? lift.firstTimeTarget;
        if (!target?.weight) continue;
        byLift.set(lift.liftType, {
          nextTopSet: target,
          unit: lift.unit,
          isAppTarget: true,
        });
      }
      return { byLift, compareByLift, note: null };
    }
    if (rulesPlan?.source !== "coach")
      return { byLift, compareByLift, note: null };
    for (const lift of rulesPlan.lifts.slice(0, rulesPlan.coachLiftCount)) {
      byLift.set(lift.liftType, {
        ...lift,
        model: rulesPlan.coachModel,
        asked: rulesPlan.coachAsked,
      });
    }
    return { byLift, compareByLift, note: rulesPlan.coachNote };
  }, [enabled, rulesPlan]);
}
