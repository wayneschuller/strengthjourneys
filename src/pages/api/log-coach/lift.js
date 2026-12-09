/**
 * POST: the SJ AI Coach's live line for one lift on /log, a sentence about
 * the sets so far, asked a few seconds after the lifter logs or edits a set.
 *
 * Only for a signed-in lifter whose account has the logCoach entitlement
 * (see lib/user-entitlements.js), checked here on every request. Lines have
 * their own daily cap, so they never use up the chat allowance.
 *
 * Body: { context, today }
 *   context  this lift's sets today, its recent sessions and records
 *            (built by lib/ai/lift-coach-context.js in the browser)
 *   today    the lifter's local date, YYYY-MM-DD
 * Answer: { text } — "" when the coach has nothing worth saying.
 */

import { generateText } from "ai";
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
import { ENTITLEMENTS, hasUserEntitlement } from "@/lib/user-entitlements";

const LINE_MODEL_ID = "claude-haiku-5.5";
const MAX_CONTEXT_CHARS = 5000;
const MAX_LINE_TOKENS = 120;
// About eight sessions of thirty sets; a runaway loop stops here.
const DAILY_LINE_CAP = 250;
const QUIET = /^[\s\-–—.]*$/;
const MAX_LINE_CHARS = 180;

// One sentence is the contract; a model that runs on keeps its first line,
// and its first sentence when that line is still long.
function tidyLine(raw) {
  let text = String(raw ?? "")
    .trim()
    .split(/\n+/)[0]
    .trim();
  text = text.replace(/^the facts (say|show)( that)?,?\s*/i, "");
  if (text.length > MAX_LINE_CHARS) {
    const first = text.match(/^.+?[.!?](?=\s|$)/);
    if (first) text = first[0];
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

  const { context, today } = req.body ?? {};
  if (
    typeof context !== "string" ||
    !context.trim() ||
    context.length > MAX_CONTEXT_CHARS
  ) {
    return res.status(400).json({ error: "Nothing to read." });
  }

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
    liftingContext: "",
    request: context,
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
        maxOutputTokens: MAX_LINE_TOKENS,
        providerOptions: picked.providerOptions,
        reasoning: picked.reasoning,
      });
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
