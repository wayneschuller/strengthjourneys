/**
 * Anonymous counts for the session and week share dialogs, so we can see
 * which buttons athletes actually use and from where.
 *
 * A count is one field in a monthly KV hash (see lib/share-stats.js):
 *   surface|action             e.g. "log-today|copy_text"
 *   surface|action|format      image actions add "story-art-weights" style
 *                              detail: story or square, artwork, weights
 *
 * Nothing else is stored: no user, sheet, lift, date or text. This module is
 * shared: the page builds an event with it and the API route runs the same
 * sanitiser, so a hand-made request can only bump a known counter.
 */

export const SHARE_SURFACES = [
  "log-today",
  "log-past",
  "week-current",
  "week-past",
  "month-current",
  "month-past",
  "long-game",
];

export const SHARE_ACTIONS = [
  "open", // dialog opened
  "copy_text", // social tab: Copy text
  "share_text", // social tab: Share text (native sheet)
  "copy_details", // AI details tab: Copy full details
  "ai_review", // AI details tab: AI review link
  "save_image", // image tab: Save image
  "copy_image", // image tab: Copy image
  "share_image", // image tab: Share image pressed
  "share_image_done", // the share sheet accepted it
  "share_image_cancel",
  "failed", // any copy or share that threw, detail says which
  "image_error", // the poster could not be drawn
];

const ENDPOINT = "/api/share-event";

/** Image detail token, e.g. "story-art-weights" or "square-plain-sets". */
export function shareImageFormat({ square, illustrate, weights }) {
  return [
    square ? "square" : "story",
    illustrate === undefined ? null : illustrate ? "art" : "plain",
    weights === undefined ? null : weights ? "weights" : "sets",
  ]
    .filter(Boolean)
    .join("-");
}

const DETAIL_PATTERN = /^[a-z_]+(-[a-z_]+){0,3}$/;

/**
 * The hash field for an event, or null when it is not one we count.
 * @param {{ surface: string, action: string, detail?: string }} raw
 */
export function shareEventField(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!SHARE_SURFACES.includes(raw.surface)) return null;
  if (!SHARE_ACTIONS.includes(raw.action)) return null;
  const detail =
    typeof raw.detail === "string" &&
    raw.detail.length <= 40 &&
    DETAIL_PATTERN.test(raw.detail)
      ? raw.detail
      : null;
  return [raw.surface, raw.action, detail].filter(Boolean).join("|");
}

/** Fire and forget. Telemetry must never slow or break sharing. */
export function sendShareEvent(surface, action, detail) {
  if (typeof window === "undefined" || !surface) return;
  try {
    fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ surface, action, detail }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // A lost count costs us one data point.
  }
}
