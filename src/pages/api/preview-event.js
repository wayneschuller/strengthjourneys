import { kv } from "@/lib/kv";
import { getRequestClientIp } from "@/lib/playlists/playlist-security";
import {
  isPreviewStep,
  recordPreviewStart,
  recordPreviewStep,
  recordSliderMove,
} from "@/lib/preview-funnel-store";

// A real visitor starts a handful of previews at most; this stops a script
// from filling KV with fake ones.
const EVENT_LIMIT_PER_WINDOW = 30;
const EVENT_WINDOW_SECONDS = 10 * 60;
const MAX_BODY_BYTES = 1024;

async function isThrottled(req) {
  const key = `preview-event-throttle:${getRequestClientIp(req)}`;
  const count = await kv.incr(key);
  if (count === 1) await kv.expire(key, EVENT_WINDOW_SECONDS);
  return count > EVENT_LIMIT_PER_WINDOW;
}

/**
 * Anonymous pre-sign-in funnel events. Reads no session and stores no
 * identity; see lib/preview-funnel-store.js for what a record holds. Answers
 * 204 for any well-formed request, so the page never waits on it.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).end();
  }

  const body = req.body;
  if (
    !body ||
    typeof body !== "object" ||
    (body.event !== "started" &&
      body.event !== "slider_moved" &&
      !isPreviewStep(body.event)) ||
    JSON.stringify(body).length > MAX_BODY_BYTES
  ) {
    return res.status(400).end();
  }

  try {
    if (await isThrottled(req)) return res.status(429).end();
    if (body.event === "slider_moved") await recordSliderMove(body);
    else if (body.event === "started") await recordPreviewStart(body);
    else await recordPreviewStep(body);
  } catch (error) {
    console.error("Preview funnel event failed:", error);
  }
  return res.status(204).end();
}
