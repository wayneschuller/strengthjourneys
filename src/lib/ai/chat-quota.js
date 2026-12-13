/**
 * Server-side quota tracking for the public AI lifting assistant chat.
 *
 * Anonymous visitors get a limited daily allowance keyed by an HttpOnly cookie;
 * signed-in users get a higher daily cap keyed by email. Counts live in KV so
 * limits cannot be bypassed by trimming the client message array.
 *
 * SERVER ONLY: import this from API routes, never from a page or component.
 * It imports Node's crypto and the KV client, and the bundler ships both to
 * the browser for any page that imports it, even for one constant. Pages read
 * the limits and the quota object from chat-quota-limits.js, which this file
 * re-exports so the API routes keep one import.
 */

import { createHash, randomUUID } from "crypto";
import { incrementWindowLua, kv } from "@/lib/kv";
import { devLog } from "@/lib/processing-utils";
import {
  AI_CHAT_ANON_LIMIT,
  AI_CHAT_ANON_IP_LIMIT,
  AI_CHAT_ANON_WARN_AT_REMAINING,
  AI_CHAT_AUTH_DAILY_LIMIT,
  buildAiChatQuota,
} from "@/lib/ai/chat-quota-limits";

export { incrementWindow as incrementUsage } from "@/lib/kv";
export * from "@/lib/ai/chat-quota-limits";

export const AI_CHAT_ANON_COOKIE = "sj_ai_anon";

const ANON_COOKIE_TTL_SECONDS = 60 * 60 * 24 * 365;
const USAGE_TTL_SECONDS = 60 * 60 * 48;

export function getUtcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function appendAiChatQuotaHeaders(res, quota) {
  res.setHeader("X-AI-Chat-Tier", quota.tier);
  res.setHeader("X-AI-Chat-Limit", String(quota.limit));
  res.setHeader("X-AI-Chat-Used", String(quota.used));
  res.setHeader("X-AI-Chat-Remaining", String(quota.remaining));
}

function appendAnonCookie(res, anonId) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${AI_CHAT_ANON_COOKIE}=${anonId}; Path=/; Max-Age=${ANON_COOKIE_TTL_SECONDS}; HttpOnly; SameSite=Lax${secure}`,
  );
}

function getAnonIdFromRequest(req) {
  return req.cookies?.[AI_CHAT_ANON_COOKIE] || null;
}

// Reserve both anonymous counters together. Concurrent requests must not
// take the last IP allowance twice or charge only one of the two buckets.
// ARGV contains the TTL followed by one limit per key.
const reserveTurn = `${incrementWindowLua}
local counts = redis.call('MGET', unpack(KEYS))
local allowed = true
for i = 1, #KEYS do
  counts[i] = tonumber(counts[i] or '0')
  if counts[i] >= tonumber(ARGV[i + 1]) then allowed = false end
end
if allowed then
  for i = 1, #KEYS do counts[i] = incrementWindow(KEYS[i], ARGV[1]) end
end
return counts`;

export function getForwardedIp(req) {
  const forwardedFor =
    req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"];
  const firstForwardedIp = Array.isArray(forwardedFor)
    ? forwardedFor[0]
    : forwardedFor?.split(",")[0];

  return firstForwardedIp?.trim() || req.socket?.remoteAddress || "unknown";
}

export function hashRateLimitIdentity(value) {
  const salt =
    process.env.AI_RATE_LIMIT_SALT || process.env.NEXTAUTH_SECRET || "";
  return createHash("sha256")
    .update(`${salt}:${value}`)
    .digest("hex")
    .slice(0, 32);
}

function mergeAnonymousQuota(cookieQuota, ipUsed) {
  const ipRemaining = Math.max(
    0,
    AI_CHAT_ANON_IP_LIMIT - (Number(ipUsed) || 0),
  );
  const remaining = Math.min(cookieQuota.remaining, ipRemaining);
  const used = Math.max(cookieQuota.used, AI_CHAT_ANON_LIMIT - remaining);

  return {
    ...cookieQuota,
    used,
    remaining,
    warn: remaining > 0 && remaining <= AI_CHAT_ANON_WARN_AT_REMAINING,
    blocked: remaining <= 0,
    code: remaining <= 0 ? "SIGN_IN_REQUIRED" : null,
  };
}

/**
 * Reads or reserves one chat turn against the caller's quota bucket.
 * @param {{ req: import("http").IncomingMessage, res: import("http").ServerResponse, session: object|null, increment?: boolean }} params
 */
export async function resolveAiChatQuota({
  req,
  res,
  session,
  increment = false,
}) {
  try {
    if (session?.user?.email) {
      const email = session.user.email.trim().toLowerCase();
      const kvKey = `sj:ai:auth:${email}:${getUtcDateKey()}`;
      const used = increment
        ? (
            await kv.eval(
              reserveTurn,
              [kvKey],
              [USAGE_TTL_SECONDS, AI_CHAT_AUTH_DAILY_LIMIT],
            )
          )[0]
        : await kv.get(kvKey);
      return buildAiChatQuota({
        tier: "authenticated",
        limit: AI_CHAT_AUTH_DAILY_LIMIT,
        used,
      });
    }

    let anonId = getAnonIdFromRequest(req);
    if (!anonId) {
      anonId = randomUUID();
      appendAnonCookie(res, anonId);
    }

    const dateKey = getUtcDateKey();
    const kvKey = `sj:ai:anon:${anonId}:${dateKey}`;
    const ipHash = hashRateLimitIdentity(getForwardedIp(req));
    const ipKvKey = `sj:ai:anon-ip:${ipHash}:${dateKey}`;
    const [current, currentIp] = increment
      ? await kv.eval(
          reserveTurn,
          [kvKey, ipKvKey],
          [USAGE_TTL_SECONDS, AI_CHAT_ANON_LIMIT, AI_CHAT_ANON_IP_LIMIT],
        )
      : await kv.mget(kvKey, ipKvKey);
    const cookieQuota = buildAiChatQuota({
      tier: "anonymous",
      limit: AI_CHAT_ANON_LIMIT,
      used: current,
    });
    return mergeAnonymousQuota(cookieQuota, currentIp);
  } catch (error) {
    devLog("AI chat quota KV error:", error);

    if (process.env.NODE_ENV !== "production") {
      return buildAiChatQuota({
        tier: session?.user?.email ? "authenticated" : "anonymous",
        limit: session?.user?.email
          ? AI_CHAT_AUTH_DAILY_LIMIT
          : AI_CHAT_ANON_LIMIT,
        used: 0,
      });
    }

    throw error;
  }
}
