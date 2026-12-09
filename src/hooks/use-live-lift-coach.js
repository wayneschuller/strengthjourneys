/**
 * The SJ AI Coach's live line for each lift on /log: one sentence about the
 * sets so far, asked about three seconds after the lifter logs or edits a set
 * of that lift (they often fix the reps straight after adding one). A newer
 * change cancels a line still on its way. Only the lift that changed asks.
 *
 * Opening the log asks nothing: a lift shows the line it had for exactly
 * these sets, kept in localStorage for the day, or none until its next set.
 * A dismissed lift stays quiet for the rest of the day. Offline or failing,
 * a line just doesn't come; the next set tries again.
 *
 * @param {Object} args
 * @param {boolean} args.enabled The coach is on and this is today's session.
 * @param {string} args.sessionDate
 * @param {Record<string, string>} args.signatures liftType -> getLiftSetsSignature.
 * @param {(liftType: string) => { context: string, liftingContext?: string } | null} args.buildContext
 * @returns {{ lines: Record<string, { text: string, loading: boolean }>, dismiss: (liftType: string) => void }}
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
}) {
  // liftType -> { sig, text, dismissed } as stored, plus loading in memory.
  const [lines, setLines] = useState({});
  const [loading, setLoading] = useState({});
  const seenRef = useRef({});
  const timersRef = useRef({});
  const abortsRef = useRef({});
  const buildContextRef = useRef(buildContext);
  useEffect(() => {
    buildContextRef.current = buildContext;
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
      const payload = buildContextRef.current(liftType);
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
        const { text } = await response.json();
        setLines((prev) => {
          if (prev[liftType]?.dismissed) return prev;
          const next = { ...prev, [liftType]: { sig, text: text ?? "" } };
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
    for (const [liftType, sig] of Object.entries(current)) {
      const seen = seenRef.current[liftType];
      seenRef.current[liftType] = sig;
      // First sight of a lift this visit, or nothing changed: no call.
      if (seen === undefined || seen === sig || !sig) continue;
      if (lines[liftType]?.dismissed) continue;
      clearTimeout(timersRef.current[liftType]);
      // Pending from now: the old line fades until the new one lands.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- marks a request the sets just scheduled
      setLoading((prev) => ({ ...prev, [liftType]: true }));
      timersRef.current[liftType] = setTimeout(() => {
        delete timersRef.current[liftType];
        ask(liftType, sig);
      }, SETTLE_MS);
    }
    // `lines` is read for dismissals only; it must not re-arm timers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, signatureKey, ask]);

  const dismiss = useCallback(
    (liftType) => {
      clearTimeout(timersRef.current[liftType]);
      abortsRef.current[liftType]?.abort();
      setLoading((prev) => ({ ...prev, [liftType]: false }));
      setLines((prev) => {
        const next = {
          ...prev,
          [liftType]: { sig: "", text: "", dismissed: true },
        };
        writeStore(sessionDate, next);
        return next;
      });
    },
    [sessionDate],
  );

  // Only a line made for exactly the sets on screen is shown.
  const visible = {};
  if (enabled) {
    for (const [liftType, sig] of Object.entries(signatures ?? {})) {
      const line = lines[liftType];
      if (line?.dismissed) continue;
      const isLoading = Boolean(loading[liftType]);
      const text = line && line.sig === sig ? line.text : "";
      // An older line stays, faded, only while a new one is on its way.
      const shown = text || (isLoading ? (line?.text ?? "") : "");
      if (shown || isLoading) {
        visible[liftType] = { text: shown, loading: isLoading };
      }
    }
  }
  return { lines: visible, dismiss };
}
