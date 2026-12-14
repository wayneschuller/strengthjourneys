/**
 * Whether this signed-in lifter's account has the /log coach switched on
 * (see src/lib/user-entitlements.js). False while unknown, signed out, or on
 * any error, so the coach never flashes up for someone without it.
 */
import useSWR from "swr";
import { useSession } from "next-auth/react";

const fetchAccess = async ([url]) => {
  const response = await fetch(url);
  if (!response.ok) return { logCoach: false };
  return response.json();
};

export function useLogCoachAccess() {
  const { status, data: session } = useSession();
  const email = session?.user?.email;
  const { data, error } = useSWR(
    status === "authenticated" && email
      ? ["/api/log-coach/access", email]
      : null,
    fetchAccess,
    { revalidateOnFocus: false, dedupingInterval: 10 * 60 * 1000 },
  );
  return !error && data?.logCoach === true;
}
