/**
 * POST: the SJ AI Coach's live line for one lift on /log, a sentence about
 * the sets so far, asked a few seconds after the lifter logs or edits a set.
 *
 * Only for a signed-in lifter whose account has the logCoach entitlement
 * (see lib/user-entitlements.js), checked here on every request. Lines have
 * their own generous daily cap, so they never use up the chat allowance, and
 * their tokens are counted (lib/ai/log-coach-usage.js) for pricing later.
 *
 * Body: { context, liftingContext, today, wantGoal, modelId }
 *   context         this lift's sets today, its recent sessions, records and
 *                   the app's comparisons (lib/ai/lift-coach-context.js),
 *                   plus today's goal for the lift when it has one
 *   liftingContext  the training summary before today, optional
 *   today           the lifter's local date, YYYY-MM-DD
 *   wantGoal        the lift has no goal today yet: also suggest one
 *   modelId         optional chat catalog ID or the compare model
 *                   (lib/ai/log-coach-models.js), to compare models while the
 *                   coach is tried; anything else gets the line's default
 * Answer: { text, nextSet, goal, model } — model is the catalog ID that
 *   wrote it, which differs from modelId when it fell back; text "" when the coach has nothing worth
 *   saying; nextSet { reps, weight } is the set the line suggests next (the
 *   page offers it as a tile), or null; goal { reps, weight, reason } or
 *   null, only when asked for.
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
import {
  LOG_COACH_BASELINE_PROMPTS,
  getLogCoachPrompt,
} from "@/lib/ai/log-coach-prompt";
import { getUtcDateKey, incrementUsage } from "@/lib/ai/chat-quota";
import { MAX_CHAT_METADATA_CHARS } from "@/lib/ai/chat-metadata-limit";
import { recordLogCoachUsage } from "@/lib/ai/log-coach-usage";
import { ENTITLEMENTS, hasUserEntitlement } from "@/lib/user-entitlements";

const MAX_CONTEXT_CHARS = 5000;
// Reasoning counts towards this, and Sonnet 5.6 always reasons a little: at
// 400, 7 of 31 lines were cut off before the answer; at 1,600, none were
// (Dec 22 2026). Only tokens written are billed, so the room is free.
const MAX_LINE_TOKENS = 1600;
// Generous while the coach is tried; a runaway loop still stops here.
const DAILY_LINE_CAP = 1000;
const QUIET = /^[\s\-–—.]*$/;

// Every line has the same shape, so every call shares one prompt cache: the
// goal (only when the lift has none), the line and the next set it suggests.
// The goal is written first so the line and next set build toward it, and the
// lifter's own intention next, which is otherwise forgotten when the note
// saying it sits on the first set of the day. It is not sent to the page.
const LINE_SCHEMA = z.object({
  goal: z
    .object({
      reps: z.number().describe("Reps in the top set to work up to today."),
      weight: z.number().describe("Its weight, in the lifter's unit."),
      reason: z.string().describe("One short sentence: why this target."),
    })
    .nullable()
    .describe(
      "Only when asked to suggest a goal: a tentative top set to work up to today. Otherwise null.",
    ),
  intention: z
    .string()
    .nullable()
    .describe(
      "What the lifter's notes from today, on any set, say they mean to do with this lift, in a few of their words. Null when no note from today says. Never from another day, a target or earlier advice.",
    ),
  line: z
    .string()
    .describe("The line about the sets so far, or a single hyphen."),
  nextSet: z
    .object({
      reps: z.number().describe("Reps."),
      weight: z.number().describe("Weight, in the lifter's unit."),
    })
    .nullable()
    .describe(
      "The very next set your line suggests they log, exactly as the line says it; the first one if the line names several. Null if the line suggests no set or they are done.",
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

  const { context, liftingContext, today, wantGoal, modelId } = req.body ?? {};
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
    promptText: [
      stored?.text || LOG_COACH_BASELINE_PROMPTS.lift,
      "When describing a record for the latest set, use its log badge wording and time span if supplied. The 12-month table covers only one year and cannot establish how long since a set was last matched.",
      "Earlier AI targets, plans and advice are optional. Base the line and nextSet on today's logged work and the lifter's latest stated intent for this lift. A newer set note overrides earlier plans. If they want to repeat the last set, keep its reps and weight unless they specify a change. If they settle on a working weight, respect it until they change their mind. Never push a heavier set just to reach an AI target. Respect pain, fatigue and requests to stop. Apply the same guidance to any new goal.",
    ].join("\n\n"),
    today: readLifterToday(today),
    liftingContext: summary,
    request: wantGoal
      ? `${context}\n\nThere is no earlier AI suggestion for this lift. If appropriate, suggest a tentative top set consistent with the lifter’s notes, even if already logged.`
      : context,
    // The page sends the summary without today's sets, the same for every
    // set of a session, so after the first line it is read from the cache.
    cacheLiftingContext: true,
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
        maxOutputTokens: MAX_LINE_TOKENS,
        output: Output.object({ schema: LINE_SCHEMA }),
        providerOptions: picked.providerOptions,
        reasoning: picked.reasoning,
      });
      await recordLogCoachUsage({
        email,
        feature: "lift",
        model: picked.id,
        usage: result.totalUsage ?? result.usage,
      });
      const { line, nextSet, goal } = result.output ?? {};
      const text = tidyLine(line);
      return res.status(200).json({
        text,
        // A set offered with no line to explain it would be a mystery tile.
        nextSet: text ? (nextSet ?? null) : null,
        goal: wantGoal ? (goal ?? null) : null,
        model: picked.id,
      });
    } catch (error) {
      console.error(
        `Log coach line model ${picked.id} failed:`,
        error?.message ?? error,
      );
    }
  }
  return res.status(502).json({ error: "The coach couldn't answer just now." });
}
