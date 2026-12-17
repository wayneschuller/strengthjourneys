/**
 * POST: the /log coach's review of one session, streamed as plain text.
 *
 * Only for a signed-in lifter whose account has the logCoach entitlement
 * (see lib/user-entitlements.js), checked here on every request. Reviews have
 * their own generous daily cap, apart from the chat allowance, and their
 * tokens are counted (lib/ai/log-coach-usage.js) for pricing later.
 *
 * Body: { liftingContext, request, today, pastSessionDate, modelId }
 *   liftingContext  their training summary, built in the browser like the chat's
 *   request         the session to review: its sets, tonnage and notes
 *   today           the lifter's local date, YYYY-MM-DD
 *   pastSessionDate an older session's date, YYYY-MM-DD, when they look back
 *                   at one; the summary then stops at that date
 *   modelId         optional chat catalog ID (lib/ai/chat-model-catalog.js),
 *                   to compare models while the coach is tried; anything
 *                   else gets the review's default
 *
 * The X-Log-Coach-Model header names the catalog model that wrote the review,
 * which differs from the one asked for when it fell back.
 */

import { streamText } from "ai";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { isAllowedOrigin } from "@/lib/ai/chat-origin";
import {
  buildLogCoachPrompt,
  readLifterToday,
} from "@/lib/ai/chat-instructions";
import { MAX_CHAT_METADATA_CHARS } from "@/lib/ai/chat-metadata-limit";
import { findChatModel } from "@/lib/ai/chat-model-catalog";
import { getChatModel, getFallbackChatModel } from "@/lib/ai/models";
import {
  LOG_COACH_BASELINE_PROMPTS,
  getLogCoachPrompt,
} from "@/lib/ai/log-coach-prompt";
import { getUtcDateKey, incrementUsage } from "@/lib/ai/chat-quota";
import { recordLogCoachUsage } from "@/lib/ai/log-coach-usage";
import { ENTITLEMENTS, hasUserEntitlement } from "@/lib/user-entitlements";

// Room for a full review; the prompt sets the length.
const MAX_REVIEW_TOKENS = 2500;
// Generous while the coach is tried; a runaway loop still stops here.
const DAILY_REVIEW_CAP = 100;
const MAX_REQUEST_CHARS = 6000;
const REVIEW_MODEL_ID = "claude-sonnet-5.5";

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

  const session = await getServerSession(req, res, authOptions);
  const email = session?.user?.email;
  if (!email) return res.status(401).json({ error: "Sign in first." });
  if (!(await hasUserEntitlement(email, ENTITLEMENTS.LOG_COACH))) {
    return res.status(403).json({ error: "Not available on this account." });
  }

  const { liftingContext, request, today, pastSessionDate, modelId } =
    req.body ?? {};
  const lifterToday = readLifterToday(today);
  const pastDate =
    typeof pastSessionDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(pastSessionDate) &&
    pastSessionDate < (lifterToday ?? new Date().toISOString().slice(0, 10))
      ? pastSessionDate
      : null;
  if (
    typeof request !== "string" ||
    !request.trim() ||
    request.length > MAX_REQUEST_CHARS
  ) {
    return res.status(400).json({ error: "Nothing to review." });
  }
  if (
    liftingContext != null &&
    (typeof liftingContext !== "string" ||
      liftingContext.length > MAX_CHAT_METADATA_CHARS)
  ) {
    return res.status(400).json({ error: "Training summary too long." });
  }

  const model = getChatModel(
    typeof modelId === "string" && findChatModel(modelId)
      ? modelId
      : REVIEW_MODEL_ID,
    { isSignedIn: true },
  );
  if (!model) return res.status(500).json({ error: "No AI API key is set" });

  try {
    const used = await incrementUsage(
      `sj:ai:log-coach:reviews:${email.trim().toLowerCase()}:${getUtcDateKey()}`,
      2 * 24 * 60 * 60,
    );
    if (used > DAILY_REVIEW_CAP) {
      return res
        .status(429)
        .json({ error: "That's today's reviews. Try again tomorrow." });
    }
  } catch {
    return res.status(503).json({ error: "Quota service unavailable" });
  }

  // An older session has its own prompt, falling back to today's.
  const stored =
    (pastDate ? await getLogCoachPrompt("reviewPast") : null) ??
    (await getLogCoachPrompt("review"));
  const { instructions, messages } = buildLogCoachPrompt({
    promptText: stored?.text || LOG_COACH_BASELINE_PROMPTS.review,
    today: lifterToday,
    pastSessionDate: pastDate,
    liftingContext: liftingContext ?? "",
    request,
    // No name: the review is saved into the lifter's own note, where opening
    // with their name reads oddly.
  });

  const streamFrom = (picked) =>
    streamText({
      model: picked.model,
      instructions,
      messages,
      maxOutputTokens: MAX_REVIEW_TOKENS,
      providerOptions: picked.providerOptions,
      reasoning: picked.reasoning,
      onError: ({ error }) => {
        console.error(
          `Log coach model ${picked.id} failed:`,
          error?.message ?? error,
        );
      },
    }).fullStream;

  // The head goes out with the first word, so it can name the model that
  // actually wrote it, fallback or not.
  const writeHead = (modelIdUsed) => {
    if (res.headersSent) return;
    res.status(200);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    // no-transform: next dev would otherwise gzip the stream into one chunk.
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Log-Coach-Prompt", stored?.updatedAt ?? "baseline");
    res.setHeader("X-Log-Coach-Model", modelIdUsed);
  };

  // A model that fails before writing a word hands over to the fallback, as
  // in the chat; one that fails midway just ends the review where it got to.
  const fallback = getFallbackChatModel({ isSignedIn: true });
  let wrote = false;
  for (const picked of [model, fallback]) {
    if (!picked || (picked !== model && picked.id === model.id)) continue;
    let failed = false;
    let usage = null;
    for await (const part of streamFrom(picked)) {
      if (part.type === "text-delta") {
        const text = part.text ?? part.delta ?? "";
        if (text) {
          writeHead(picked.id);
          res.write(text);
          wrote = true;
        }
      } else if (part.type === "finish") {
        usage = part.totalUsage ?? part.usage ?? null;
      } else if (part.type === "error") {
        failed = true;
        break;
      }
    }
    if (wrote) {
      await recordLogCoachUsage({
        email,
        feature: "review",
        model: picked.id,
        usage,
      });
    }
    if (wrote || !failed) break;
  }
  writeHead(model.id);
  res.end();
}
