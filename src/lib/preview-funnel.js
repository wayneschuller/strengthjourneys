/**
 * The pre-sign-in funnel: a stranger sees their own data (an imported file, or
 * lifts typed from memory) before they sign in. This module is the browser
 * half: an anonymous preview id, and one small note when a preview starts.
 *
 * What leaves the browser: a random id, the source (an import format id such
 * as "hevy" or "quick-entry") and the page path. Never lifts, file names or
 * anything about the person. At sign-in the id rides in the sign-in source
 * cookie, so the athlete's record can say when their preview began and the
 * funnel can be read end to end. See lib/preview-funnel-store.js.
 */

const VISITOR_KEY = "sj_previewVisitorId";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isPreviewVisitorId(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/** The id, if this browser has ever started a preview. Never creates one. */
export function readPreviewVisitorId() {
  try {
    const id = localStorage.getItem(VISITOR_KEY);
    return isPreviewVisitorId(id) ? id : null;
  } catch {
    return null;
  }
}

function ensurePreviewVisitorId() {
  const existing = readPreviewVisitorId();
  if (existing) return existing;
  if (typeof crypto?.randomUUID !== "function") return null;
  const id = crypto.randomUUID();
  try {
    localStorage.setItem(VISITOR_KEY, id);
  } catch {
    return null;
  }
  return id;
}

/** Fire and forget: the page never waits on or reacts to this. */
export function notePreviewStarted({ source }) {
  if (typeof window === "undefined") return;
  const id = ensurePreviewVisitorId();
  if (!id) return;
  fetch("/api/preview-event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id,
      event: "started",
      source: source || "unknown",
      page: window.location.pathname,
    }),
    keepalive: true,
  }).catch(() => {});
}
