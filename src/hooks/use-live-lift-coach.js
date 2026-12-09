/**
 * The SJ AI Coach's live line for each lift on /log: one sentence about the
 * sets so far, asked about three seconds after the lifter logs or edits a set
 * of that lift (they often fix the reps straight after adding one). A newer
 * change cancels a line still on its way. Only the lift that changed asks.
 *
 * Opening the log asks nothing for a lift the coach already spoke about
 * today: it shows the line it had for exactly these sets, kept in
 * localStorage for the day, or none until its next set. A lift the coach has
 * not seen today (just started, often from the dashboard) is asked about
 * straight away. A dismissed lift stays quiet for the rest of the day.
 * Offline or failing, a line just doesn't come; the next set tries again.
 *
 * Each lift also has a goal for the day: the top set to work up to. The page
 * passes one from today's AI suggestion when that chose the lift; otherwise
 * the first line asks for one, and it is kept with the lift's lines. Every
 * later line is told the goal, so the lines coach toward it.
 *
 * A line also names the next set it suggests. The page offers that as one of
 * the add-set tiles, only while the sets on screen are the ones it was made
 * for, and holds the tile's place while a new one is on its way.
 *
 * @param {Object} args
 * @param {boolean} args.enabled The coach is on and this is today's session.
 * @param {string} args.sessionDate
 * @param {Record<string, string>} args.signatures liftType -> getLiftSetsSignature.
 * @param {(liftType: string, storedGoal: Object|null) => { context: string, liftingContext?: string, wantGoal?: boolean } | null} args.buildContext
 *   storedGoal is the goal an earlier line set for this lift today, if any.
 * @param {(liftType: string, goal: Object) => Object|null} [args.checkGoal]
 *   Turns a goal from the server into { nextTopSet, coachReason, unit }, or
 *   null when it doesn't hold up.
 * @param {(liftType: string, set: Object) => Object|null} [args.checkNextSet]
 *   Turns a suggested next set into { reps, weight }, or null.
 * @returns {{ lines: Record<string, { text: string, loading: boolean }>,
 *   goals: Record<string, Object>,
 *   nextSets: Record<string, { set: Object|null, pending: boolean }>,
 *   dismiss: (liftType: string) => void }}
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

const SETTLE_MS = 3000;

function readStore(date) {
  try {
    const raw = JSON.parse(
      localStorage.getItem(LOCAL_STORAGE_KEYS.LOG_COACH_LINES) ?? "null",
    );
    return raw?.date === date && raw.lines ? raw.lines : {};
  } catch {
    return {};
  }
}

function writeStore(date, lines) {
  try {
    localStorage.setItem(
      LOCAL_STORAGE_KEYS.LOG_COACH_LINES,
      JSON.stringify({ date, lines }),
    );
  } catch {
    // A full or blocked storage only costs the line after a reload.
  }
}

export function useLiveLiftCoach({
  enabled,
  sessionDate,
  signatures,
  buildContext,
  checkGoal,
  checkNextSet,
}) {
  // liftType -> { sig, text, dismissed } as stored, plus loading in memory.
  const [lines, setLines] = useState({});
  const [loading, setLoading] = useState({});
  const seenRef = useRef({});
  const timersRef = useRef({});
  const abortsRef = useRef({});
  const buildContextRef = useRef(buildContext);
  const checkGoalRef = useRef(checkGoal);
  const checkNextSetRef = useRef(checkNextSet);
  useEffect(() => {
    buildContextRef.current = buildContext;
    checkGoalRef.current = checkGoal;
    checkNextSetRef.current = checkNextSet;
  });

  // A new day (or the coach switching on): start from that day's store.
  useEffect(() => {
    if (!enabled) return undefined;
    seenRef.current = {};
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is the external source for the day's lines
    setLines(readStore(sessionDate));
    setLoading({});
    const timers = timersRef.current;
    const aborts = abortsRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
      Object.values(aborts).forEach((controller) => controller.abort());
      timersRef.current = {};
      abortsRef.current = {};
    };
  }, [enabled, sessionDate]);

  const ask = useCallback(
    async (liftType, sig) => {
      const storedGoal = readStore(sessionDate)[liftType]?.goal ?? null;
      const payload = buildContextRef.current(liftType, storedGoal);
      if (!payload) {
        setLoading((prev) => ({ ...prev, [liftType]: false }));
        return;
      }
      abortsRef.current[liftType]?.abort();
      const controller = new AbortController();
      abortsRef.current[liftType] = controller;
      setLoading((prev) => ({ ...prev, [liftType]: true }));
      try {
        const response = await fetch("/api/log-coach/lift", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            today: new Intl.DateTimeFormat("en-CA").format(new Date()),
          }),
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { text, goal, nextSet } = await response.json();
        const checkedNext =
          nextSet && checkNextSetRef.current
            ? checkNextSetRef.current(liftType, nextSet)
            : null;
        const checked =
          goal && checkGoalRef.current
            ? checkGoalRef.current(liftType, goal)
            : null;
        setLines((prev) => {
          if (prev[liftType]?.dismissed) return prev;
          const next = {
            ...prev,
            [liftType]: {
              sig,
              text: text ?? "",
              nextSet: checkedNext,
              goal: checked ?? prev[liftType]?.goal ?? null,
            },
          };
          writeStore(sessionDate, next);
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
    [sessionDate],
  );

  const signatureKey = JSON.stringify(signatures ?? {});
  useEffect(() => {
    if (!enabled) return;
    const current = JSON.parse(signatureKey);
    // Read the day's store directly: state may not hold it yet this render.
    const stored = readStore(sessionDate);
    for (const [liftType, sig] of Object.entries(current)) {
      const seen = seenRef.current[liftType];
      seenRef.current[liftType] = sig;
      if (!sig || seen === sig) continue;
      // First sight this visit of a lift the coach already spoke about
      // today (a reload): no call. One it hasn't seen today is asked about.
      if (seen === undefined && stored[liftType]) continue;
      if (stored[liftType]?.dismissed) continue;
      clearTimeout(timersRef.current[liftType]);
      // Pending from now: the old line fades until the new one lands.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- marks a request the sets just scheduled
      setLoading((prev) => ({ ...prev, [liftType]: true }));
      timersRef.current[liftType] = setTimeout(() => {
        delete timersRef.current[liftType];
        ask(liftType, sig);
      }, SETTLE_MS);
    }
  }, [enabled, signatureKey, ask, sessionDate]);

  const dismiss = useCallback(
    (liftType) => {
      clearTimeout(timersRef.current[liftType]);
      abortsRef.current[liftType]?.abort();
      setLoading((prev) => ({ ...prev, [liftType]: false }));
      setLines((prev) => {
        const next = {
          ...prev,
          [liftType]: {
            sig: "",
            text: "",
            dismissed: true,
            goal: prev[liftType]?.goal ?? null,
          },
        };
        writeStore(sessionDate, next);
        return next;
      });
    },
    [sessionDate],
  );

  // Only a line made for exactly the sets on screen is shown. A goal stays
  // all day, even for a dismissed lift.
  const visible = {};
  const goals = {};
  const nextSets = {};
  if (enabled) {
    for (const [liftType, line] of Object.entries(lines)) {
      if (line?.goal) goals[liftType] = line.goal;
    }
    for (const [liftType, sig] of Object.entries(signatures ?? {})) {
      const line = lines[liftType];
      if (line?.dismissed) continue;
      const isLoading = Boolean(loading[liftType]);
      const text = line && line.sig === sig ? line.text : "";
      // A next set only for exactly these sets; a new one on its way holds
      // the tile's place.
      const set = line && line.sig === sig ? (line.nextSet ?? null) : null;
      if (set || isLoading) nextSets[liftType] = { set, pending: isLoading };
      // An older line stays, faded, only while a new one is on its way.
      const shown = text || (isLoading ? (line?.text ?? "") : "");
      if (shown || isLoading) {
        visible[liftType] = { text: shown, loading: isLoading };
      }
    }
  }
  return { lines: visible, goals, nextSets, dismiss };
}
