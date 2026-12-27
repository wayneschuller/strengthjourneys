/**
 * The SJ AI Coach's live line for each lift on /log: one sentence about the
 * sets so far, asked about three seconds after the lifter logs or edits a set
 * of that lift (they often fix the reps straight after adding one). A newer
 * change cancels a line still on its way. Only the lift that changed asks.
 *
 * Opening the log asks nothing when the day's line, kept in localStorage, is
 * for exactly the sets on screen. If they have changed since (a set deleted
 * just before a reload), it asks again. A lift the coach has not seen today (just started, often from the dashboard) is asked about
 * straight away. A lift's line can be hidden: it folds to a small row the
 * lifter can open again, and new lines keep coming behind it.
 * Offline or failing, a line just doesn't come; the next set tries again.
 *
 * Each lift also has a goal for the day: the top set to work up to. The page
 * passes one from today's AI suggestion when that chose the lift; otherwise
 * the first line asks for one, and it is kept with the lift's lines. Every
 * later line gets that suggestion as context. The lifter’s notes take priority.
 *
 * That goal comes in the same answer as the first line, so while it is on its
 * way goalsPending lets the page hold the goal's place above the sets.
 *
 * A line also names the next set it suggests. The page offers that as one of
 * the add-set tiles, only while the sets on screen are the ones it was made
 * for, and holds the tile's place while a new one is on its way.
 *
 * When one is set, each ask also goes to the compare model (see
 * lib/ai/log-coach-models.js) with the same facts. Its line, next set and
 * goal are kept beside the coach's as `compare` and shown labeled; only
 * the coach's line and goal are carried into the next ask.
 *
 * @param {Object} args
 * @param {string|null} args.coachKey Sheet, day and units, or null when inactive.
 * @param {string} args.scope The sharing cacheKey. A change cancels asks on
 *   their way and keeps the day's goals.
 * @param {Record<string, string>} args.signatures liftType -> getLiftSetsSignature.
 * @param {(liftType: string, previous: Object) => { context: string, liftingContext?: string, wantGoal?: boolean, canHaveGoal?: boolean } | null} args.buildContext
 *   previous holds today's goal and the last comment when sets were appended.
 * @param {(liftType: string, goal: Object) => Object|null} [args.checkGoal]
 *   Turns a goal from the server into { nextTopSet, coachReason, unit }, or
 *   null when it doesn't hold up.
 * @param {(liftType: string, set: Object) => Object|null} [args.checkNextSet]
 *   Turns a suggested next set into { reps, weight }, or null.
 * @returns {{ lines: Record<string, { text: string, loading: boolean, model: string|null, compare: { text: string, loading: boolean, model: string|null }|null }>,
 *   goals: Record<string, Object>,
 *   goalsPending: Record<string, boolean>,
 *   compareGoals: Record<string, Object>,
 *   nextSets: Record<string, { set: Object|null, pending: boolean, compareSet: Object|null, compareModel: string|null }>,
 *   setHidden: (liftType: string, hidden: boolean) => void }}
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { liveGoalsOnly, sharesLess } from "@/lib/ai/coach-sharing";
import {
  LOG_COACH_COMPARE_MODEL_ID,
  LOG_COACH_PRIMARY_MODEL_ID,
} from "@/lib/ai/log-coach-models";

const SETTLE_MS = 3000;

function readStore(coachKey, scope) {
  try {
    const raw = JSON.parse(
      localStorage.getItem(LOCAL_STORAGE_KEYS.LOG_COACH_LINES) ?? "null",
    );
    if (raw?.coachKey !== coachKey || !raw.lines) return {};
    // Sharing less keeps the goals but drops wording that may quote what
    // was withdrawn. Lifts already coached today are not asked about again.
    return raw.scope !== scope && sharesLess(raw.scope, scope)
      ? liveGoalsOnly(raw.lines)
      : raw.lines;
  } catch {
    return {};
  }
}

function writeStore(coachKey, scope, lines) {
  try {
    localStorage.setItem(
      LOCAL_STORAGE_KEYS.LOG_COACH_LINES,
      JSON.stringify({ coachKey, scope, lines }),
    );
  } catch {
    // A full or blocked storage only costs the line after a reload.
  }
}

export function useLiveLiftCoach({
  coachKey,
  scope,
  signatures,
  buildContext,
  checkGoal,
  checkNextSet,
}) {
  // liftType -> { sig, text, dismissed } as stored, plus loading in memory.
  const [loadedKey, setLoadedKey] = useState(null);
  const [lines, setLines] = useState({});
  const [loading, setLoading] = useState({});
  const [comparing, setComparing] = useState({});
  const seenRef = useRef({});
  const timersRef = useRef({});
  const abortsRef = useRef({});
  const linesRef = useRef(lines);
  const buildContextRef = useRef(buildContext);
  const checkGoalRef = useRef(checkGoal);
  const checkNextSetRef = useRef(checkNextSet);
  useEffect(() => {
    linesRef.current = lines;
    buildContextRef.current = buildContext;
    checkGoalRef.current = checkGoal;
    checkNextSetRef.current = checkNextSet;
  });

  // A new day (or the coach switching on): start from that day's store.
  useEffect(() => {
    if (!coachKey) return undefined;
    seenRef.current = {};
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is the external source for the day's lines
    setLines(readStore(coachKey, scope));
    setLoadedKey(coachKey);
    setLoading({});
    setComparing({});
    const timers = timersRef.current;
    const aborts = abortsRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
      Object.values(aborts).forEach((controller) => controller.abort());
      timersRef.current = {};
      abortsRef.current = {};
    };
  }, [coachKey, scope]);

  // The compare model's line for the same facts. It is asked for a goal
  // when the coach is, keeps its own all day, and shares the main ask's
  // abort, so a newer set cancels both.
  const askCompare = useCallback(
    async (liftType, sig, body, controller, wantGoal) => {
      setComparing((prev) => ({ ...prev, [liftType]: true }));
      try {
        const response = await fetch("/api/log-coach/lift", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...body,
            wantGoal,
            modelId: LOG_COACH_COMPARE_MODEL_ID,
          }),
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { text, nextSet, goal, model } = await response.json();
        if (controller.signal.aborted) return;
        const checkedNext =
          nextSet && checkNextSetRef.current
            ? checkNextSetRef.current(liftType, nextSet)
            : null;
        const checkedGoal =
          goal && checkGoalRef.current
            ? checkGoalRef.current(liftType, goal)
            : null;
        setLines((prev) => {
          const line = prev[liftType] ?? { sig: "", text: "" };
          const compareModel = model ?? LOG_COACH_COMPARE_MODEL_ID;
          const next = {
            ...prev,
            [liftType]: {
              ...line,
              compare: {
                sig,
                text: text ?? "",
                nextSet: checkedNext,
                model: compareModel,
              },
              compareGoal: checkedGoal
                ? { ...checkedGoal, model: compareModel }
                : (line.compareGoal ?? null),
            },
          };
          writeStore(coachKey, scope, next);
          return next;
        });
      } catch {
        // Offline, aborted or failed: no compare line this time.
      } finally {
        if (!controller.signal.aborted) {
          setComparing((prev) => ({ ...prev, [liftType]: false }));
        }
      }
    },
    [coachKey, scope],
  );

  const ask = useCallback(
    async (liftType, sig) => {
      const previous = linesRef.current[liftType];
      // Edits and deletions can invalidate the old advice. Carry it forward
      // only when the old sets are still the start of this lift's log.
      const appended = previous?.sig && sig.startsWith(previous.sig + "|");
      const payload = buildContextRef.current(liftType, {
        goal: previous?.goal,
        text: appended ? previous.text : null,
        nextSet: appended ? previous.nextSet : null,
      });
      if (!payload) {
        setLoading((prev) => ({ ...prev, [liftType]: false }));
        setComparing((prev) => ({ ...prev, [liftType]: false }));
        return;
      }
      abortsRef.current[liftType]?.abort();
      const controller = new AbortController();
      abortsRef.current[liftType] = controller;
      setLoading((prev) => ({ ...prev, [liftType]: true }));
      const { canHaveGoal, ...facts } = payload;
      const body = {
        ...facts,
        today: new Intl.DateTimeFormat("en-CA").format(new Date()),
      };
      // The compare model asks for its own goal until it has one.
      const wantCompareGoal =
        !previous?.compareGoal && Boolean(payload.wantGoal || canHaveGoal);
      if (LOG_COACH_COMPARE_MODEL_ID) {
        askCompare(liftType, sig, body, controller, wantCompareGoal);
      }
      try {
        const response = await fetch("/api/log-coach/lift", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { text, goal, nextSet, model } = await response.json();
        if (controller.signal.aborted) return;
        const checkedNext =
          nextSet && checkNextSetRef.current
            ? checkNextSetRef.current(liftType, nextSet)
            : null;
        const checked =
          goal && checkGoalRef.current
            ? checkGoalRef.current(liftType, goal)
            : null;
        setLines((prev) => {
          const next = {
            ...prev,
            [liftType]: {
              sig,
              text: text ?? "",
              nextSet: checkedNext,
              // What it was sent, so a vote can say what it was judging.
              asked: payload.context,
              model: model ?? LOG_COACH_PRIMARY_MODEL_ID,
              goal: checked
                ? { ...checked, asked: payload.context }
                : (prev[liftType]?.goal ?? null),
              hidden: isHidden(prev[liftType]),
              compare: prev[liftType]?.compare ?? null,
              compareGoal: prev[liftType]?.compareGoal ?? null,
            },
          };
          writeStore(coachKey, scope, next);
          return next;
        });
      } catch {
        // Offline, aborted or failed: no line this time.
      } finally {
        if (abortsRef.current[liftType] === controller) {
          delete abortsRef.current[liftType];
          setLoading((prev) => ({ ...prev, [liftType]: false }));
        }
      }
    },
    [coachKey, scope, askCompare],
  );

  // Stop a line that is waiting or on its way: its sets are gone.
  const cancel = useCallback((liftType) => {
    clearTimeout(timersRef.current[liftType]);
    delete timersRef.current[liftType];
    abortsRef.current[liftType]?.abort();
    delete abortsRef.current[liftType];
    const settle = (prev) =>
      prev[liftType] ? { ...prev, [liftType]: false } : prev;
    setLoading(settle);
    setComparing(settle);
  }, []);

  const signatureKey = JSON.stringify(signatures ?? {});
  useEffect(() => {
    if (!coachKey) return;
    const current = JSON.parse(signatureKey);
    // Read the day's store directly: state may not hold it yet this render.
    const stored = readStore(coachKey, scope);
    // A lift whose sets were all deleted: forget them, or logging the same
    // set again would look like no change and get no line.
    for (const liftType of Object.keys(seenRef.current)) {
      if (current[liftType] || !seenRef.current[liftType]) continue;
      seenRef.current[liftType] = "";
      cancel(liftType);
    }
    for (const [liftType, sig] of Object.entries(current)) {
      const seen = seenRef.current[liftType];
      seenRef.current[liftType] = sig;
      if (!sig || seen === sig) continue;
      const line = stored[liftType];
      // No call when the day's line is already for exactly these sets (a
      // reload, or a set added and deleted again), nor on first sight of a
      // line whose wording was withdrawn (see liveGoalsOnly).
      if (line && (line.sig === sig || (seen === undefined && !line.sig))) {
        cancel(liftType);
        continue;
      }
      clearTimeout(timersRef.current[liftType]);
      // Pending from now: the old line fades until the new one lands.
      setLoading((prev) => ({ ...prev, [liftType]: true }));
      if (LOG_COACH_COMPARE_MODEL_ID) {
        setComparing((prev) => ({ ...prev, [liftType]: true }));
      }
      timersRef.current[liftType] = setTimeout(() => {
        delete timersRef.current[liftType];
        ask(liftType, sig);
      }, SETTLE_MS);
    }
  }, [signatureKey, ask, cancel, coachKey, scope]);

  // Fold or unfold a lift's line. Lines keep coming either way.
  const setHidden = useCallback(
    (liftType, hidden) => {
      setLines((prev) => {
        const next = {
          ...prev,
          [liftType]: { sig: "", text: "", ...prev[liftType], hidden },
        };
        delete next[liftType].dismissed;
        writeStore(coachKey, scope, next);
        return next;
      });
    },
    [coachKey, scope],
  );

  // Only a line made for exactly the sets on screen is shown. A goal stays
  // all day.
  const visible = {};
  const goals = {};
  const goalsPending = {};
  const compareGoals = {};
  const nextSets = {};
  if (coachKey && loadedKey === coachKey) {
    for (const [liftType, line] of Object.entries(lines)) {
      if (line?.goal) goals[liftType] = line.goal;
      if (line?.compareGoal) compareGoals[liftType] = line.compareGoal;
    }
    for (const [liftType, sig] of Object.entries(signatures ?? {})) {
      const line = lines[liftType];
      const isLoading = Boolean(loading[liftType]);
      // Only the first answer holds the goal's place: a lift the coach gave no
      // goal would otherwise flash the row on every later set.
      if (isLoading && !line?.goal && !line?.sig) goalsPending[liftType] = true;
      const text = line && line.sig === sig ? line.text : "";
      // A next set only for exactly these sets; a new one on its way holds
      // the tile's place.
      const set = line && line.sig === sig ? (line.nextSet ?? null) : null;
      const compare = line?.compare;
      const compareCurrent = compare && compare.sig === sig;
      const compareSet = compareCurrent ? (compare.nextSet ?? null) : null;
      const isComparing = Boolean(comparing[liftType]);
      if (set || isLoading || compareSet) {
        nextSets[liftType] = {
          set,
          pending: isLoading,
          compareSet,
          compareModel: compareSet ? (compare.model ?? null) : null,
        };
      }
      // An older line stays, faded, only while a new one is on its way.
      const shown = text || (isLoading ? (line?.text ?? "") : "");
      const compareText = compareCurrent
        ? compare.text
        : isComparing
          ? (compare?.text ?? "")
          : "";
      if (shown || isLoading || compareText || isComparing) {
        visible[liftType] = {
          text: shown,
          loading: isLoading,
          model: line?.model ?? LOG_COACH_PRIMARY_MODEL_ID,
          asked: line?.asked ?? "",
          nextSet: set,
          hidden: isHidden(line),
          compare:
            compareText || isComparing
              ? {
                  text: compareText,
                  loading: isComparing,
                  model: compare?.model ?? LOG_COACH_COMPARE_MODEL_ID,
                }
              : null,
        };
      }
    }
  }
  return {
    lines: visible,
    goals,
    goalsPending,
    compareGoals,
    nextSets,
    setHidden,
  };
}

// "dismissed" is the old word, from before a line could be opened again.
function isHidden(line) {
  return Boolean(line?.hidden || line?.dismissed);
}
