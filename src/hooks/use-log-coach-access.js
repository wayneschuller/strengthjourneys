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

/** True for coach accounts, false without access, null while unresolved. */
export function useLogCoachAccessStatus() {
  const { status, data: session } = useSession();
  // Not before the session is confirmed (see resilient-session.js): asking
  // beside it would make the server renew an expired Google token twice.
  const email = session?.isProvisional ? null : session?.user?.email;
  const { data, error } = useSWR(
    status === "authenticated" && email
      ? ["/api/log-coach/access", email]
      : null,
    fetchAccess,
    { revalidateOnFocus: false, dedupingInterval: 10 * 60 * 1000 },
  );
  if (status === "unauthenticated") return false;
  if (status !== "authenticated" || !email || error) return null;
  return typeof data?.logCoach === "boolean" ? data.logCoach : null;
}
