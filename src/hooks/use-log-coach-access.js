/**
 * Whether this signed-in lifter's account has the /log coach switched on
 * (see src/lib/user-entitlements.js). False while unknown, signed out, or on
 * any error, so the coach never flashes up for someone without it.
 */
import useSWR from "swr";
import { useSession } from "next-auth/react";

const fetchAccess = async (url) => {
  const response = await fetch(url);
  if (!response.ok) return { logCoach: false };
  return response.json();
};

export function useLogCoachAccess() {
  const { status } = useSession();
  const { data } = useSWR(
    status === "authenticated" ? "/api/log-coach/access" : null,
    fetchAccess,
    { revalidateOnFocus: false, dedupingInterval: 10 * 60 * 1000 },
  );
  return Boolean(data?.logCoach);
}
