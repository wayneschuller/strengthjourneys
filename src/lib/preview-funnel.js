/**
 * The pre-sign-in funnel: a stranger sees their own data (an imported file, or
 * lifts typed from memory) before they sign in. This module is the browser
 * half: an anonymous preview id, and one small note when a preview starts.
 *
 * What leaves the browser: a random id, the source (an import format id such
 * as "hevy" or "quick-entry"), the page path, and, on the way to sign-in, the
 * step reached and the button's short cta tag. A file that could not be read
 * sends why, the app it matched if any, and its kind ("pdf"). Never lifts, file names or
 * anything about the person. At sign-in the id rides in the sign-in source
 * cookie, so the athlete's record can say when their preview began and the
 * funnel can be read end to end. See lib/preview-funnel-store.js.
 */

import { journey } from "@/lib/analytics/journey";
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

// Kinds of file worth telling apart. Only the kind leaves the browser, and
// anything not listed is "other", since an odd ending could be personal.
const FILE_KINDS = new Set(
  "csv txt xls xlsx pdf json zip numbers ods tsv xml html image".split(" "),
);
const IMAGE_ENDING = /^(png|jpe?g|heic|webp|gif)$/;

export function cleanFileKind(value) {
  const ending = String(value || "").toLowerCase();
  if (IMAGE_ENDING.test(ending)) return "image";
  return FILE_KINDS.has(ending) ? ending : "other";
}

/**
 * Fire and forget: a file was turned away, so no preview started. The file's
 * name is only read here for its ending and is never sent.
 */
export function noteImportFailed({ reason, formatId, fileName }) {
  if (typeof window === "undefined") return;
  const id = ensurePreviewVisitorId();
  if (!id) return;
  fetch("/api/preview-event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id,
      event: "failed",
      reason: reason || "unreadable",
      source: formatId || null,
      fileKind: cleanFileKind(
        String(fileName || "")
          .split(".")
          .pop(),
      ),
      page: window.location.pathname,
    }),
    keepalive: true,
  }).catch(() => {});
}

/**
 * Fire and forget: a visitor who previewed is heading for sign-in. "save" is a
 * click that opened the Drive primer; "google" is leaving for Google's consent
 * screen (which also counts as a save). Only for a browser that has already
 * started a preview: never creates an id.
 */
export function notePreviewStep({ step, cta }) {
  journey(step === "save" ? "primer" : "google", cta);
  if (typeof window === "undefined") return;
  const id = readPreviewVisitorId();
  if (!id) return;
  fetch("/api/preview-event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, event: step, cta: cta || "untagged" }),
    keepalive: true,
  }).catch(() => {});
}
