/**
 * Today's plan from the SJ AI Coach, laid over the rules plan (see
 * lib/ai/coach-plan.js). One request a day: the answer is kept in
 * localStorage for the date, so /log and the home dashboard share it, and a
 * second surface mounting while the first asks waits for the same request.
 *
 * Asks only when the coach is on, the plan is for today, the rules plan is a
 * pattern plan (a new lifter keeps the novice workout) and nothing is logged
 * yet today. Until the answer comes, or if it fails or nothing in it holds
 * up, the rules plan shows unchanged. Once asked, the plan stays for the day,
 * with each lift already logged today marked doneToday.
 *
 * @param {Object} args
 * @param {Object|null} args.rulesPlan From getNextLiftPlan.
 * @param {string} args.referenceDate YYYY-MM-DD.
 * @returns {Object|null} The coach's plan, or rulesPlan.
 */

import { useEffect, useMemo, useState } from "react";

import { useLogCoachAccess } from "@/hooks/use-log-coach-access";
import { useCoachLiftingSummaryInputs } from "@/hooks/use-coach-lifting-summary";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import {
  buildCoachPlanRequest,
  getHeaviestByLift,
  mergeCoachPlan,
} from "@/lib/ai/coach-plan";
import { formatDateToYmdLocal } from "@/lib/date-utils";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

// Rows that are not training: a day with only these is still untrained.
const NOT_TRAINING = new Set(["Session Note", "Bodyweight"]);

// Fired when a plan is stored, so a lift block already on screen picks it up.
const PLAN_STORED_EVENT = "sj-coach-plan-stored";

// date -> the request on its way, shared by every mounted surface.
const inflight = new Map();

function readStored(date) {
  try {
    const raw = JSON.parse(
      localStorage.getItem(LOCAL_STORAGE_KEYS.LOG_COACH_PLAN) ?? "null",
    );
    return raw?.date === date && raw.plan ? raw.plan : null;
  } catch {
    return null;
  }
}

function writeStored(date, plan) {
  try {
    localStorage.setItem(
      LOCAL_STORAGE_KEYS.LOG_COACH_PLAN,
      JSON.stringify({ date, plan }),
    );
  } catch {
    // A full or blocked storage only costs another request on reload.
  }
  window.dispatchEvent(new Event(PLAN_STORED_EVENT));
}

// The summary builder is loaded only when a plan is asked for, so the home
// dashboard carries none of it for anyone else.
function requestPlan(date, buildBody) {
  if (!inflight.has(date)) {
    const promise = import("@/lib/ai/coach-lifting-summary")
      .then(({ buildCoachLiftingSummary }) =>
        fetch("/api/log-coach/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildBody(buildCoachLiftingSummary)),
        }),
      )
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const plan = data?.plan ?? null;
        if (plan) writeStored(date, plan);
        return plan;
      })
      .catch(() => null);
    inflight.set(date, promise);
  }
  return inflight.get(date);
}

export function useCoachPlan({ rulesPlan, referenceDate }) {
  const hasLogCoach = useLogCoachAccess();
  const { parsedData, dataSource } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const today = formatDateToYmdLocal(new Date());
  const summaryInputs = useCoachLiftingSummaryInputs({ today });
  const [coach, setCoach] = useState(null);

  const { trainedToday, liftsDoneToday, lastSessionDate } = useMemo(() => {
    const done = new Set();
    let last = null;
    for (const entry of parsedData ?? []) {
      if (!entry?.date || NOT_TRAINING.has(entry.liftType)) continue;
      if (entry.date === today) done.add(entry.liftType);
      else if (entry.date < today && (!last || entry.date > last)) {
        last = entry.date;
      }
    }
    return {
      trainedToday: done.size > 0,
      liftsDoneToday: done,
      lastSessionDate: last,
    };
  }, [parsedData, today]);

  const eligible =
    hasLogCoach &&
    dataSource === "sheet" &&
    referenceDate === today &&
    rulesPlan?.mode === "pattern";

  useEffect(() => {
    if (!eligible) return undefined;
    const stored = readStored(today);
    if (stored) {
      // Read after mount: localStorage is not there during server render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCoach({ date: today, plan: stored });
      return undefined;
    }
    // A plan for a day already trained is no use; the rules plan stays.
    if (trainedToday) return undefined;
    let cancelled = false;
    requestPlan(today, (buildCoachLiftingSummary) => ({
      request: buildCoachPlanRequest({
        plan: rulesPlan,
        today,
        isMetric,
        lastSessionDate,
        parsedData,
      }),
      liftingContext: buildCoachLiftingSummary(summaryInputs),
      today,
    })).then((plan) => {
      if (!cancelled && plan) setCoach({ date: today, plan });
    });
    return () => {
      cancelled = true;
    };
    // Asks once per day: the rules plan and summary are read when it asks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligible, today, trainedToday]);

  const heaviestByLift = useMemo(
    () => getHeaviestByLift(parsedData, isMetric),
    [parsedData, isMetric],
  );

  return useMemo(() => {
    // The plan stays all day; lifts already logged today are marked done.
    if (!eligible || coach?.date !== today) return rulesPlan;
    const merged = mergeCoachPlan(rulesPlan, coach.plan, {
      heaviestByLift,
      isMetric,
    });
    if (!merged) return rulesPlan;
    return {
      ...merged,
      lifts: merged.lifts.map((lift) =>
        liftsDoneToday.has(lift.liftType) ? { ...lift, doneToday: true } : lift,
      ),
    };
  }, [
    eligible,
    liftsDoneToday,
    coach,
    today,
    rulesPlan,
    heaviestByLift,
    isMetric,
  ]);
}

/**
 * Today's coach plan for each lift it chose, for the lift blocks on /log, so
 * the target and reason stay in sight once the lift is started (the plan
 * cards only show before anything is logged). Never asks for a plan: it
 * reads the one stored today, checked against the rules plan the same way.
 *
 * @param {Object} args
 * @param {Object|null} args.rulesPlan Today's plan from useNextLiftPlan.
 * @param {boolean} args.enabled The coach is on and this is today's log.
 * @returns {{ byLift: Map<string, { nextTopSet: { reps: number, weight: number },
 *   coachReason: string|null, unit: string }>, note: string|null }} The
 *   lifts it chose, and its note on the day as a whole (which a lift it left
 *   out still hears, so its goal fits the day).
 */
export function useTodaysCoachPlanByLift({ rulesPlan, enabled }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const today = formatDateToYmdLocal(new Date());
  const [stored, setStored] = useState(null);

  useEffect(() => {
    if (!enabled) return undefined;
    const read = () => setStored({ date: today, plan: readStored(today) });
    read();
    window.addEventListener(PLAN_STORED_EVENT, read);
    return () => window.removeEventListener(PLAN_STORED_EVENT, read);
  }, [enabled, today]);

  const heaviestByLift = useMemo(
    () => getHeaviestByLift(parsedData, isMetric),
    [parsedData, isMetric],
  );

  return useMemo(() => {
    const byLift = new Map();
    if (!enabled || stored?.date !== today || !stored.plan) {
      return { byLift, note: null };
    }
    const merged = mergeCoachPlan(rulesPlan, stored.plan, {
      heaviestByLift,
      isMetric,
    });
    for (const lift of merged?.lifts.slice(0, merged.coachLiftCount) ?? []) {
      byLift.set(lift.liftType, lift);
    }
    return { byLift, note: merged?.coachNote ?? null };
  }, [enabled, stored, today, rulesPlan, heaviestByLift, isMetric]);
}
