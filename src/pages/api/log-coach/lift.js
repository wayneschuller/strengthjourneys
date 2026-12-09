/**
 * POST: the SJ AI Coach's live line for one lift on /log, a sentence about
 * the sets so far, asked a few seconds after the lifter logs or edits a set.
 *
 * Only for a signed-in lifter whose account has the logCoach entitlement
 * (see lib/user-entitlements.js), checked here on every request. Lines have
 * their own generous daily cap, so they never use up the chat allowance, and
 * their tokens are counted (lib/ai/log-coach-usage.js) for pricing later.
 *
 * Body: { context, liftingContext, today, wantGoal }
 *   context         this lift's sets today, its recent sessions, records and
 *                   the app's comparisons (lib/ai/lift-coach-context.js),
 *                   plus today's goal for the lift when it has one
 *   liftingContext  the training summary before today, optional
 *   today           the lifter's local date, YYYY-MM-DD
 *   wantGoal        the lift has no goal today yet: also suggest one
 * Answer: { text, goal } — text "" when the coach has nothing worth saying;
 *   goal { reps, weight, reason } or null, only when asked for.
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
import { getChatModel, getFallbackChatModel } from "@/lib/ai/models";
import {
  LOG_COACH_BASELINE_PROMPTS,
  getLogCoachPrompt,
} from "@/lib/ai/log-coach-prompt";
import { getUtcDateKey, incrementUsage } from "@/lib/ai/chat-quota";
import { MAX_CHAT_METADATA_CHARS } from "@/lib/ai/chat-metadata-limit";
import { recordLogCoachUsage } from "@/lib/ai/log-coach-usage";
import { ENTITLEMENTS, hasUserEntitlement } from "@/lib/user-entitlements";

// Sonnet over Haiku: about a second either way for a line, and it reads a
// lifter's pattern far better (timed Dec 9 2026).
const LINE_MODEL_ID = "claude-sonnet-5.5";
const MAX_CONTEXT_CHARS = 5000;
const MAX_LINE_TOKENS = 400;
// Generous while the coach is tried; a runaway loop still stops here.
const DAILY_LINE_CAP = 1000;
const QUIET = /^[\s\-–—.]*$/;

// When the lift has no goal for today yet, the line comes with one.
const LINE_WITH_GOAL_SCHEMA = z.object({
  line: z
    .string()
    .describe("The line about the sets so far, or a single hyphen."),
  goal: z
    .object({
      reps: z.number().describe("Reps in the top set to work up to today."),
      weight: z.number().describe("Its weight, in the lifter's unit."),
      reason: z.string().describe("One short sentence: why this target."),
    })
    .nullable()
    .describe(
      "A tentative goal for this lift today: the top set to work up to. Null if their history gives nothing to go on.",
    ),
});
const MAX_LINE_CHARS = 360;

// A line or two is the contract: the answer is joined onto one line, and a
// very long one is cut back to whole sentences that fit.
function tidyLine(raw) {
  let text = String(raw ?? "")
    .trim()
    .replace(/\s*\n+\s*/g, " ")
    .trim();
  text = text.replace(/^the facts (say|show)( that)?,?\s*/i, "");
  if (text.length > MAX_LINE_CHARS) {
    const sentences = text.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [text];
    let kept = "";
    for (const sentence of sentences) {
      if ((kept + sentence).length > MAX_LINE_CHARS && kept) break;
      kept += sentence;
    }
    text = kept.trim();
  }
  if (!text || QUIET.test(text)) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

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
  if (!(await hasUserEntitlement(email, ENTITLEMENTS.LOG_COACH))) {
    return res.status(403).json({ error: "Not available on this account." });
  }

  const { context, liftingContext, today, wantGoal } = req.body ?? {};
  if (
    typeof context !== "string" ||
    !context.trim() ||
    context.length > MAX_CONTEXT_CHARS
  ) {
    return res.status(400).json({ error: "Nothing to read." });
  }
  const summary =
    typeof liftingContext === "string" &&
    liftingContext.length <= MAX_CHAT_METADATA_CHARS
      ? liftingContext
      : "";

  try {
    const used = await incrementUsage(
      `sj:ai:log-coach:lines:${email}:${getUtcDateKey()}`,
      2 * 24 * 60 * 60,
    );
    if (used > DAILY_LINE_CAP) {
      return res.status(429).json({ error: "That's today's live lines." });
    }
  } catch {
    return res.status(503).json({ error: "Quota service unavailable" });
  }

  const stored = await getLogCoachPrompt("lift");
  const { instructions, messages } = buildLogCoachPrompt({
    promptText: stored?.text || LOG_COACH_BASELINE_PROMPTS.lift,
    today: readLifterToday(today),
    liftingContext: summary,
    request: wantGoal
      ? `${context}\n\nThis lift has no goal for today yet. Along with the line, suggest one: the top set to work up to today.`
      : context,
    // The page sends the summary without today's sets, the same for every
    // set of a session, so after the first line it is read from the cache.
    cacheLiftingContext: true,
  });

  const model = getChatModel(LINE_MODEL_ID, { isSignedIn: true });
  const fallback = getFallbackChatModel({ isSignedIn: true });
  for (const picked of [model, fallback]) {
    if (!picked || (picked !== model && picked.id === model?.id)) continue;
    try {
      const result = await generateText({
        model: picked.model,
        instructions,
        messages,
        maxOutputTokens: wantGoal ? MAX_LINE_TOKENS * 2 : MAX_LINE_TOKENS,
        ...(wantGoal && {
          output: Output.object({ schema: LINE_WITH_GOAL_SCHEMA }),
        }),
        providerOptions: picked.providerOptions,
        reasoning: picked.reasoning,
      });
      await recordLogCoachUsage({
        email,
        feature: "lift",
        model: picked.id,
        usage: result.totalUsage ?? result.usage,
      });
      if (wantGoal) {
        const { line, goal } = result.output ?? {};
        return res.status(200).json({
          text: tidyLine(line),
          goal: goal ?? null,
        });
      }
      return res.status(200).json({ text: tidyLine(result.text) });
    } catch (error) {
      console.error(
        `Log coach line model ${picked.id} failed:`,
        error?.message ?? error,
      );
    }
  }
  return res.status(502).json({ error: "The coach couldn't answer just now." });
}
