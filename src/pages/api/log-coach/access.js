/**
 * GET: may this signed-in lifter use the /log coach, and what have they chosen
 * to share with the AI? The page asks so it knows whether to draw the coach;
 * /api/log-coach/review checks again for itself.
 */

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { ENTITLEMENTS, entitlementsOf } from "@/lib/user-entitlements";
import { readUserRecord } from "@/lib/user-kv-keys";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  res.setHeader("Cache-Control", "private, no-store");
  const session = await getServerSession(req, res, authOptions);
  const email = session?.user?.email;
  if (!email) return res.status(200).json({ logCoach: false });

  try {
    const { record } = await readUserRecord(email);
    return res.status(200).json({
      logCoach: Boolean(entitlementsOf(record)[ENTITLEMENTS.LOG_COACH]),
      sharing: record.aiSharing ?? null,
    });
  } catch (error) {
    // A gated feature stays shut, and the browser keeps its own choices.
    console.error("Coach account lookup failed:", error?.message);
    return res.status(200).json({ logCoach: false });
  }
}
