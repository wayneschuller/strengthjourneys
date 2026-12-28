/**
 * The signed-in lifter's AI choices as saved on their account, and whether the
 * AI features are ready for them. The features are part of the app for every
 * signed-in lifter; what is sent is decided by their sharing choices (see
 * use-coach-lifting-summary.js).
 */
import useSWR from "swr";
import { useSession } from "next-auth/react";

const fetchAccount = async ([url]) => {
  const response = await fetch(url);
  if (!response.ok) return null;
  return response.json();
};

/** What the account holds: the sharing choices saved from any device. */
export function useCoachAccount() {
  const { status, data: session } = useSession();
  // Not before the session is confirmed (see resilient-session.js): asking
  // beside it would make the server renew an expired Google token twice.
  const email = session?.isProvisional ? null : session?.user?.email;
  const isConfirmed = status === "authenticated" && Boolean(email);
  const { data, error, mutate } = useSWR(
    isConfirmed ? ["/api/log-coach/access", email] : null,
    fetchAccount,
    { revalidateOnFocus: false, dedupingInterval: 10 * 60 * 1000 },
  );
  return { status, isConfirmed, data, error, mutate };
}

/**
 * True once a signed-in lifter's account choices have been read, false when
 * signed out, null while neither is known, so nothing flashes meanwhile.
 */
export function useCoachReady() {
  const { status, isConfirmed, data, error } = useCoachAccount();
  if (status === "unauthenticated") return false;
  return isConfirmed && !error && data ? true : null;
}
