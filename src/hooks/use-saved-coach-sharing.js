// The saved AI sharing choices: this browser's copy, or the account's when
// another device saved later (see coach-sharing-sync.js).
import { useEffect, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useIsClient, useLocalStorage } from "usehooks-ts";

import { useLogCoachAccount } from "@/hooks/use-log-coach-access";
import {
  cleanSharing,
  currentSharing,
  sharingAccountKey,
} from "@/lib/ai/coach-sharing-sync";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

// Several components read the choices at once. One upload per edit, and a
// failed one waits for the next page load.
const uploadsTried = new Set();

async function uploadSharing(choices) {
  const response = await fetch("/api/coach-sharing", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(choices),
    keepalive: true,
  });
  if (!response.ok) throw new Error(`Sharing save failed: ${response.status}`);
  return (await response.json()).sharing;
}

export function useSavedCoachSharing() {
  const { data: session } = useSession();
  const account = sharingAccountKey(session?.user?.email);
  const { data, isConfirmed, mutate } = useLogCoachAccount();
  const remote = data?.sharing ?? null;
  // Until the browser's copy has been read, the account's could replace an
  // edit that is still waiting to upload.
  const isClient = useIsClient();
  const [local, setLocal] = useLocalStorage(
    LOCAL_STORAGE_KEYS.USER_LIFTING_METADATA,
    null,
    { initializeWithValue: false },
  );
  const saved = useMemo(
    () => (isClient ? currentSharing(local, remote, account) : null),
    [isClient, local, remote, account],
  );

  useEffect(() => {
    if (isClient && saved !== local) setLocal(saved);
  }, [isClient, saved, local, setLocal]);

  const pending = saved?.account === account ? saved?.pending : null;
  useEffect(() => {
    if (!isConfirmed || !pending || uploadsTried.has(pending)) return;
    uploadsTried.add(pending);
    const choices = cleanSharing(saved);
    if (!choices) return;
    uploadSharing(choices)
      // The new stamp makes the account's copy the current one everywhere.
      .then((sharing) =>
        mutate((current) => ({ ...current, sharing }), { revalidate: false }),
      )
      .catch((error) =>
        console.error("Could not save sharing choices:", error?.message),
      );
  }, [isConfirmed, pending, saved, mutate]);

  const save = (choices) =>
    setLocal({
      ...choices,
      ...(account != null && {
        account,
        savedAt: saved?.account === account ? saved.savedAt : remote?.savedAt,
        pending: crypto.randomUUID(),
      }),
    });

  // Only a finished read of both copies can say "never chosen": before that,
  // null may just mean the answer hasn't arrived.
  const hasNeverChosen =
    isClient && isConfirmed && data != null && saved == null && remote == null;

  return [saved, save, hasNeverChosen];
}
