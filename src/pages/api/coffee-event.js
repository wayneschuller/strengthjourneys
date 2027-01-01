import { recordCoffeeEvent } from "@/lib/coffee-stats";
import { incrementWindow } from "@/lib/kv";
import { getRequestClientIp } from "@/lib/playlists/playlist-security";

// Nobody clicks a coffee link this often; it stops a script inflating counts.
const EVENT_LIMIT_PER_WINDOW = 20;
const EVENT_WINDOW_SECONDS = 10 * 60;

/**
 * Anonymous Buy Me a Coffee click counts. Reads no session and stores no
 * identity; see lib/coffee-telemetry.js. Answers 204 for any well-formed
 * request, so the page never waits on it.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).end();
  }
  if (!req.body || typeof req.body !== "object") return res.status(400).end();
  try {
    const key = `coffee-event-throttle:${getRequestClientIp(req)}`;
    const count = await incrementWindow(key, EVENT_WINDOW_SECONDS);
    if (count > EVENT_LIMIT_PER_WINDOW) return res.status(429).end();
    await recordCoffeeEvent(req.body);
  } catch (error) {
    console.error("Coffee telemetry failed:", error);
  }
  return res.status(204).end();
}
