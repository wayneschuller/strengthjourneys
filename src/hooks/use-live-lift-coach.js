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
 * straight away. A lift's line can be hidden: it folds to a small row the
 * lifter can open again, and new lines keep coming behind it.
 * Offline or failing, a line just doesn't come; the next set tries again.
 *
 * Each lift also has a goal for the day: the top set to work up to. The page
 * passes one from today's AI suggestion when that chose the lift; otherwise
 * the first line asks for one, and it is kept with the lift's lines. Every
 * later line gets that suggestion as context. The lifter’s notes take priority.
 *
 * A line also names the next set it suggests. The page offers that as one of
 * the add-set tiles, only while the sets on screen are the ones it was made
 * for, and holds the tile's place while a new one is on its way.
 *
 * @param {Object} args
 * @param {string|null} args.coachKey Sheet, day and units, or null when inactive.
 * @param {Record<string, string>} args.signatures liftType -> getLiftSetsSignature.
 * @param {(liftType: string, previous: Object) => { context: string, liftingContext?: string, wantGoal?: boolean } | null} args.buildContext
 *   previous holds today's goal and the last comment when sets were appended.
 * @param {(liftType: string, goal: Object) => Object|null} [args.checkGoal]
 *   Turns a goal from the server into { nextTopSet, coachReason, unit }, or
 *   null when it doesn't hold up.
 * @param {(liftType: string, set: Object) => Object|null} [args.checkNextSet]
 *   Turns a suggested next set into { reps, weight }, or null.
 * @returns {{ lines: Record<string, { text: string, loading: boolean }>,
 *   goals: Record<string, Object>,
 *   nextSets: Record<string, { set: Object|null, pending: boolean }>,
 *   setHidden: (liftType: string, hidden: boolean) => void }}
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

const SETTLE_MS = 3000;

function readStore(coachKey) {
  try {
    const raw = JSON.parse(
      localStorage.getItem(LOCAL_STORAGE_KEYS.LOG_COACH_LINES) ?? "null",
    );
    return raw?.coachKey === coachKey && raw.lines ? raw.lines : {};
  } catch {
    return {};
  }
}

function writeStore(coachKey, lines) {
  try {
    localStorage.setItem(
      LOCAL_STORAGE_KEYS.LOG_COACH_LINES,
      JSON.stringify({ coachKey, lines }),
    );
  } catch {
    // A full or blocked storage only costs the line after a reload.
  }
}

export function useLiveLiftCoach({
  coachKey,
  signatures,
  buildContext,
  checkGoal,
  checkNextSet,
}) {
  // liftType -> { sig, text, dismissed } as stored, plus loading in memory.
  const [loadedKey, setLoadedKey] = useState(null);
  const [lines, setLines] = useState({});
  const [loading, setLoading] = useState({});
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
    setLines(readStore(coachKey));
    setLoadedKey(coachKey);
    setLoading({});
    const timers = timersRef.current;
    const aborts = abortsRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
      Object.values(aborts).forEach((controller) => controller.abort());
      timersRef.current = {};
      abortsRef.current = {};
    };
  }, [coachKey]);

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
              goal: checked ?? prev[liftType]?.goal ?? null,
              hidden: isHidden(prev[liftType]),
            },
          };
          writeStore(coachKey, next);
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
    [coachKey],
  );

  const signatureKey = JSON.stringify(signatures ?? {});
  useEffect(() => {
    if (!coachKey) return;
    const current = JSON.parse(signatureKey);
    // Read the day's store directly: state may not hold it yet this render.
    const stored = readStore(coachKey);
    for (const [liftType, sig] of Object.entries(current)) {
      const seen = seenRef.current[liftType];
      seenRef.current[liftType] = sig;
      if (!sig || seen === sig) continue;
      // First sight this visit of a lift the coach already spoke about
      // today (a reload): no call. One it hasn't seen today is asked about.
      if (seen === undefined && stored[liftType]) continue;
      clearTimeout(timersRef.current[liftType]);
      // Pending from now: the old line fades until the new one lands.
      setLoading((prev) => ({ ...prev, [liftType]: true }));
      timersRef.current[liftType] = setTimeout(() => {
        delete timersRef.current[liftType];
        ask(liftType, sig);
      }, SETTLE_MS);
    }
  }, [signatureKey, ask, coachKey]);

  // Fold or unfold a lift's line. Lines keep coming either way.
  const setHidden = useCallback(
    (liftType, hidden) => {
      setLines((prev) => {
        const next = {
          ...prev,
          [liftType]: { sig: "", text: "", ...prev[liftType], hidden },
        };
        delete next[liftType].dismissed;
        writeStore(coachKey, next);
        return next;
      });
    },
    [coachKey],
  );

  // Only a line made for exactly the sets on screen is shown. A goal stays
  // all day.
  const visible = {};
  const goals = {};
  const nextSets = {};
  if (coachKey && loadedKey === coachKey) {
    for (const [liftType, line] of Object.entries(lines)) {
      if (line?.goal) goals[liftType] = line.goal;
    }
    for (const [liftType, sig] of Object.entries(signatures ?? {})) {
      const line = lines[liftType];
      const isLoading = Boolean(loading[liftType]);
      const text = line && line.sig === sig ? line.text : "";
      // A next set only for exactly these sets; a new one on its way holds
      // the tile's place.
      const set = line && line.sig === sig ? (line.nextSet ?? null) : null;
      if (set || isLoading) nextSets[liftType] = { set, pending: isLoading };
      // An older line stays, faded, only while a new one is on its way.
      const shown = text || (isLoading ? (line?.text ?? "") : "");
      if (shown || isLoading) {
        visible[liftType] = {
          text: shown,
          loading: isLoading,
          hidden: isHidden(line),
        };
      }
    }
  }
  return { lines: visible, goals, nextSets, setHidden };
}

// "dismissed" is the old word, from before a line could be opened again.
function isHidden(line) {
  return Boolean(line?.hidden || line?.dismissed);
}
