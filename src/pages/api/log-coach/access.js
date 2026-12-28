/**
 * GET: what this signed-in lifter has chosen to share with the AI, saved on
 * their account from any device. Null when they have never chosen.
 */

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { readUserRecord } from "@/lib/user-kv-keys";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  res.setHeader("Cache-Control", "private, no-store");
  const session = await getServerSession(req, res, authOptions);
  const email = session?.user?.email;
  if (!email) return res.status(401).json({ error: "Sign in first." });

  try {
    const { record } = await readUserRecord(email);
    return res.status(200).json({ sharing: record?.aiSharing ?? null });
  } catch (error) {
    // Never answer "no choice" here: AI is on by default for someone who has
    // never chosen, so a failed read must not pass for one.
    console.error("Coach account lookup failed:", error?.message);
    return res.status(503).json({ error: "Account lookup failed." });
  }
}
