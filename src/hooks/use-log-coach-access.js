/**
 * Whether this signed-in lifter's account has the /log coach switched on
 * (see src/lib/user-entitlements.js). Keep unknown distinct from confirmed
 * non-access so neither the coach nor its alternative flashes while loading.
 */
import useSWR from "swr";
import { useSession } from "next-auth/react";

const fetchAccess = async ([url]) => {
  const response = await fetch(url);
  if (!response.ok) return null;
  return response.json();
};

export function useLogCoachAccess() {
  return useLogCoachAccessStatus() === true;
}

/**
 * What the account holds about AI coaching: whether the coach is switched on,
 * and the sharing choices saved from any device. One request serves both.
 */
export function useLogCoachAccount() {
  const { status, data: session } = useSession();
  // Not before the session is confirmed (see resilient-session.js): asking
  // beside it would make the server renew an expired Google token twice.
  const email = session?.isProvisional ? null : session?.user?.email;
  const isConfirmed = status === "authenticated" && Boolean(email);
  const { data, error, mutate } = useSWR(
    isConfirmed ? ["/api/log-coach/access", email] : null,
    fetchAccess,
    { revalidateOnFocus: false, dedupingInterval: 10 * 60 * 1000 },
  );
  return { status, isConfirmed, data, error, mutate };
}

/** True for coach accounts, false without access, null while unresolved. */
export function useLogCoachAccessStatus() {
  const { status, isConfirmed, data, error } = useLogCoachAccount();
  if (status === "unauthenticated") return false;
  if (!isConfirmed || error) return null;
  return typeof data?.logCoach === "boolean" ? data.logCoach : null;
}
