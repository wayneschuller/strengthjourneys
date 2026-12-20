import { incrementWindow } from "@/lib/kv";
import { getRequestClientIp } from "@/lib/playlists/playlist-security";
import { recordShareEvent } from "@/lib/share-stats";

// A real athlete presses a few share buttons a session; this stops a script
// from inflating the counts.
const EVENT_LIMIT_PER_WINDOW = 60;
const EVENT_WINDOW_SECONDS = 10 * 60;
const MAX_BODY_BYTES = 512;

async function isThrottled(req) {
  const key = `share-event-throttle:${getRequestClientIp(req)}`;
  const count = await incrementWindow(key, EVENT_WINDOW_SECONDS);
  return count > EVENT_LIMIT_PER_WINDOW;
}

/**
 * Anonymous share-dialog button counts. Reads no session and stores no
 * identity; see lib/share-telemetry.js. Answers 204 for any well-formed
 * request, so the page never waits on it.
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
    JSON.stringify(body).length > MAX_BODY_BYTES
  ) {
    return res.status(400).end();
  }
  try {
    if (await isThrottled(req)) return res.status(429).end();
    await recordShareEvent(body);
  } catch (error) {
    console.error("Share telemetry failed:", error);
  }
  return res.status(204).end();
}
