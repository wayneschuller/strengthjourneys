/**
 * POST the AI sharing switches: keeps the signed-in athlete's choices on
 * their account, so their other devices follow. Read back with the rest of
 * the account by /api/log-coach/access. Stores the switches alone (see
 * lib/ai/coach-sharing-sync.js).
 */

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { isAllowedOrigin } from "@/lib/ai/chat-origin";
import { cleanSharing } from "@/lib/ai/coach-sharing-sync";
import { getUserKvKey, mergeUserRecord } from "@/lib/user-kv-keys";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  if (
    process.env.NODE_ENV === "production" &&
    !isAllowedOrigin(req.headers.origin)
  ) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const choices = cleanSharing(req.body);
  if (!choices) return res.status(400).json({ error: "Invalid choices" });

  const session = await getServerSession(req, res, authOptions);
  const email = session?.user?.email;
  if (!email) return res.status(401).json({ error: "Not signed in" });

  try {
    const { aiSharing } = await mergeUserRecord(
      getUserKvKey(email),
      (latest) => ({
        aiSharing: {
          ...choices,
          // Always later than the version it replaces, whichever server ran.
          savedAt: Math.max(Date.now(), (latest.aiSharing?.savedAt ?? 0) + 1),
        },
      }),
    );
    return res.status(200).json({ sharing: aiSharing });
  } catch (error) {
    console.error("Saving sharing choices failed:", error?.message);
    return res.status(503).json({ error: "Could not save choices" });
  }
}
