/**
 * Lays the AI's words over a new athlete's guided session (see
 * lib/ai/guided-words.js). Asked for once a day per session, before anything is
 * logged, and kept on this device. The session shows at once with the app's own
 * copy, which stays whenever no words come.
 */
import { useMemo } from "react";
import useSWR from "swr";
import { useEventCallback } from "usehooks-ts";

import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useCoachReady } from "@/hooks/use-coach-account";
import { useCoachLiftingSummaryInputs } from "@/hooks/use-coach-lifting-summary";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { buildGuidedRequest, checkGuidedWords } from "@/lib/ai/guided-words";
import { hashSeed } from "@/lib/copy-variants";
import { formatDateToYmdLocal } from "@/lib/date-utils";
import { getBigFourRanks } from "@/lib/guided-start";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { devLog } from "@/lib/processing-utils";
import { isRememberedBest } from "@/lib/remembered-bests";

export function useGuidedWords({ plan, referenceDate }) {
  const ready = useCoachReady();
  const { parsedData, dataSource, sheetInfo, parsedDataReadAt } =
    useUserLiftingData();
  const { bioDataIsDefault } = useAthleteBio();
  const today = formatDateToYmdLocal(new Date());
  const inputs = useCoachLiftingSummaryInputs({ today });
  const { sharing, standards, isMetric, e1rmFormula } = inputs;
  const ssid = sheetInfo?.ssid;

  const eligible =
    ready === true &&
    sharing.automatic &&
    ssid &&
    dataSource === "sheet" &&
    parsedDataReadAt != null &&
    referenceDate === today &&
    plan?.mode === "novice";

  const request = useMemo(() => {
    if (!eligible) return null;
    const dates = [
      ...new Set(
        parsedData.filter((e) => !isRememberedBest(e)).map(({ date }) => date),
      ),
    ].sort();
    // Once training has started the lifts on screen are the athlete's own.
    if (dates.includes(today)) return null;
    return buildGuidedRequest({
      plan,
      // A rank says something about the body it was worked out from.
      ranks: getBigFourRanks({ parsedData, standards, isMetric, e1rmFormula }),
      hasProfile: sharing.bio && !bioDataIsDefault,
      sessionCount: dates.length,
      lastSessionDate: dates.at(-1) ?? null,
      today,
    });
  }, [
    eligible,
    parsedData,
    plan,
    standards,
    isMetric,
    e1rmFormula,
    sharing.bio,
    bioDataIsDefault,
    today,
  ]);

  const stillAllowed = useEventCallback((id) =>
    Boolean(eligible && ssid === id),
  );
  const key = request
    ? [
        "/api/log-coach/plan#guided",
        ssid,
        today,
        hashSeed(request),
        sharing.cacheKey,
      ]
    : null;
  const { data: words } = useSWR(
    key,
    () =>
      loadWords({
        cacheKey: JSON.stringify(key),
        request,
        today,
        plan,
        allowed: () => stillAllowed(ssid),
        inputs,
      }),
    {
      revalidateIfStale: false,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      shouldRetryOnError: false,
    },
  );

  return useMemo(() => (words ? { ...plan, words } : plan), [plan, words]);
}

async function loadWords({ cacheKey, request, today, plan, allowed, inputs }) {
  const storageKey = LOCAL_STORAGE_KEYS.LOG_COACH_GUIDED_WORDS;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (saved?.cacheKey === cacheKey) {
      return checkGuidedWords(saved.words, plan, request);
    }
  } catch {
    devLog("[guided-words] Could not read saved words");
  }
  const { buildCoachLiftingSummary } =
    await import("@/lib/ai/coach-lifting-summary");
  if (!allowed()) return null;
  const response = await fetch("/api/log-coach/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      request,
      liftingContext: buildCoachLiftingSummary(inputs),
      today,
      isGuided: true,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { plan: words } = await response.json();
  try {
    localStorage.setItem(storageKey, JSON.stringify({ cacheKey, words }));
  } catch {
    devLog("[guided-words] Could not save words on this device");
  }
  return checkGuidedWords(words, plan, request);
}
