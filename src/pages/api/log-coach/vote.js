/**
 * POST { feature, model, sentiment, previous?, transcript? }: a thumbs up or
 * down on one of the /log coach's answers, counted per feature and model (see
 * lib/ai/log-coach-votes.js). Only for accounts with the coach. The count
 * holds no identity and no content.
 *
 * transcript { lift, asked, answer } is dropped unless the account also has
 * the coachTranscripts entitlement; then a thumbs down keeps it for 90 days
 * (see lib/ai/log-coach-transcripts.js).
 */

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { isAllowedOrigin } from "@/lib/ai/chat-origin";
import {
  LOG_COACH_VOTE_FEATURES,
  recordLogCoachVote,
} from "@/lib/ai/log-coach-votes";
import { isLogCoachModelId } from "@/lib/ai/log-coach-models";
import { recordLogCoachTranscript } from "@/lib/ai/log-coach-transcripts";
import { ENTITLEMENTS, hasUserEntitlement } from "@/lib/user-entitlements";

const SENTIMENTS = new Set(["up", "down"]);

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

  const { feature, model, sentiment, previous, transcript } = req.body ?? {};
  if (
    !LOG_COACH_VOTE_FEATURES.includes(feature) ||
    !SENTIMENTS.has(sentiment) ||
    typeof model !== "string" ||
    !isLogCoachModelId(model)
  ) {
    return res.status(400).json({ error: "Invalid vote" });
  }

  const session = await getServerSession(req, res, authOptions);
  const email = session?.user?.email;
  if (!email || !(await hasUserEntitlement(email, ENTITLEMENTS.LOG_COACH))) {
    return res.status(403).json({ error: "Not available on this account." });
  }

  await recordLogCoachVote({
    feature,
    model,
    sentiment,
    previous: SENTIMENTS.has(previous) ? previous : null,
  });
  if (
    transcript &&
    typeof transcript === "object" &&
    (sentiment === "down" || previous === "down") &&
    (await hasUserEntitlement(email, ENTITLEMENTS.COACH_TRANSCRIPTS))
  ) {
    await recordLogCoachTranscript({
      email,
      feature,
      model,
      sentiment,
      transcript,
    });
  }
  return res.status(204).end();
}
