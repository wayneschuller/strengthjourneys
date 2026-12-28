/**
 * POST: today's plan from the SJ AI Coach, for /log and the home dashboard.
 * Which big four lifts to train, in order, the top set to work up to, and a
 * short reason each (see lib/ai/coach-plan.js, which merges it over the
 * rules plan and drops anything that doesn't hold up).
 *
 * Only for a signed-in lifter. The client
 * asks once a day and keeps the answer; the cap here only stops a loop.
 *
 * Body: { request, liftingContext, today, modelId, forNextSession }
 *   request         the plain facts from buildCoachPlanRequest
 *   liftingContext  the whole training summary the review reads
 *   today           the lifter's local date, YYYY-MM-DD
 *   modelId         optional chat catalog ID or the compare model
 *                   (lib/ai/log-coach-models.js); anything else gets the
 *                   plan's default
 *   forNextSession  true once the lifter has trained today: the request is
 *                   from buildCoachNextSessionRequest, and the answer also
 *                   names the day for the next session
 * Answer: { plan: { note, lifts: [{ liftType, reps, weight, reason }], day? },
 *   model } — model is the catalog ID that wrote it, which differs from
 *   modelId when it fell back
 */

import { Output, generateText } from "ai";
import { z } from "zod";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { isAllowedOrigin } from "@/lib/ai/chat-origin";
import {
  buildLogCoachPrompt,
  readLifterToday,
} from "@/lib/ai/chat-instructions";
import { getFallbackChatModel, getLogCoachModel } from "@/lib/ai/models";
import { getAppPrompt } from "@/lib/ai/app-prompts";
import { getUtcDateKey, incrementUsage } from "@/lib/ai/chat-quota";
import { MAX_CHAT_METADATA_CHARS } from "@/lib/ai/chat-metadata-limit";
import { recordLogCoachUsage } from "@/lib/ai/log-coach-usage";
import { MAX_PLAN_LIFTS } from "@/lib/ai/coach-plan";

const MAX_REQUEST_CHARS = 4000;
const MAX_PLAN_TOKENS = 3000;
// One plan a day is the design; this only stops a runaway client.
const DAILY_PLAN_CAP = 30;

// The answer's shape. Kept loose on lengths: the merge trims, and a schema
// failure would cost the whole plan.
const PLAN_SCHEMA = z.object({
  note: z
    .string()
    .describe("One or two sentences about today's session as a whole."),
  lifts: z
    .array(
      z.object({
        liftType: z
          .string()
          .describe("Exactly as named in the list of lifts the app can start."),
        reps: z.number().describe("Reps in the top set."),
        weight: z.number().describe("Top set weight, in the lifter's unit."),
        reason: z.string().describe("One short sentence: why this target."),
      }),
    )
    .min(1)
    .max(MAX_PLAN_LIFTS)
    .describe("Today's lifts, in the order to train them."),
});

// The session after today's, for a lifter who has already trained today.
const NEXT_SESSION_SCHEMA = PLAN_SCHEMA.extend({
  day: z
    .string()
    .describe(
      "The weekday you suggest for the next session, such as Wednesday, or Tomorrow.",
    ),
  note: z
    .string()
    .describe(
      "One or two sentences for the days until the next session and for the session itself.",
    ),
  lifts: PLAN_SCHEMA.shape.lifts.describe(
    "The next session's lifts, in the order to train them.",
  ),
});

// The words on a new lifter's session. The app has already chosen the lifts and
// weights, so the answer has no field for them (see lib/ai/guided-words.js).
const GUIDED_SCHEMA = z.object({
  headline: z.string().describe("At most eight words."),
  note: z.string().describe("One or two sentences about the session."),
  lines: z
    .array(
      z.object({
        liftType: z.string().describe("Exactly as named in the session."),
        line: z.string().describe("One short sentence about this lift today."),
      }),
    )
    .max(MAX_PLAN_LIFTS),
});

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
  res.setHeader("Cache-Control", "private, no-store");

  const session = await getServerSession(req, res, authOptions);
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return res.status(401).json({ error: "Sign in first." });

  const { request, liftingContext, today, modelId, forNextSession, isGuided } =
    req.body ?? {};
  const isGuidedSession = isGuided === true;
  if (
    typeof request !== "string" ||
    !request.trim() ||
    request.length > MAX_REQUEST_CHARS
  ) {
    return res.status(400).json({ error: "Nothing to plan from." });
  }
  const summary =
    typeof liftingContext === "string" &&
    liftingContext.length <= MAX_CHAT_METADATA_CHARS
      ? liftingContext
      : "";

  try {
    const used = await incrementUsage(
      `sj:ai:log-coach:plans:${email}:${getUtcDateKey()}`,
      2 * 24 * 60 * 60,
    );
    if (used > DAILY_PLAN_CAP) {
      return res.status(429).json({ error: "That's today's plans." });
    }
  } catch {
    return res.status(503).json({ error: "Quota service unavailable" });
  }

  const { text: promptText } = await getAppPrompt(
    isGuidedSession ? "guided" : "plan",
  );
  const { instructions, messages } = buildLogCoachPrompt({
    promptText,
    today: readLifterToday(today),
    liftingContext: summary,
    request,
  });

  const model = getLogCoachModel(modelId);
  const fallback = getFallbackChatModel({ isSignedIn: true });
  for (const picked of [model, fallback]) {
    if (!picked || (picked !== model && picked.id === model?.id)) continue;
    try {
      const result = await generateText({
        model: picked.model,
        instructions,
        messages,
        output: Output.object({
          schema: isGuidedSession
            ? GUIDED_SCHEMA
            : forNextSession === true
              ? NEXT_SESSION_SCHEMA
              : PLAN_SCHEMA,
        }),
        maxOutputTokens: MAX_PLAN_TOKENS,
        providerOptions: picked.providerOptions,
        reasoning: picked.reasoning,
      });
      await recordLogCoachUsage({
        feature: isGuidedSession ? "guided" : "plan",
        model: picked.id,
        usage: result.totalUsage ?? result.usage,
      });
      return res.status(200).json({ plan: result.output, model: picked.id });
    } catch (error) {
      console.error(
        `Log coach plan model ${picked.id} failed:`,
        error?.message ?? error,
      );
    }
  }
  return res.status(502).json({ error: "The coach couldn't plan just now." });
}
