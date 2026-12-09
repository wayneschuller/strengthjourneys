/**
 * GET: may this signed-in lifter use the /log coach? The page asks so it knows
 * whether to draw the coach; /api/log-coach/review checks again for itself.
 */

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { ENTITLEMENTS, hasUserEntitlement } from "@/lib/user-entitlements";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  res.setHeader("Cache-Control", "private, no-store");
  const session = await getServerSession(req, res, authOptions);
  const email = session?.user?.email;
  if (!email) return res.status(200).json({ logCoach: false });

  return res.status(200).json({
    logCoach: await hasUserEntitlement(email, ENTITLEMENTS.LOG_COACH),
  });
}
