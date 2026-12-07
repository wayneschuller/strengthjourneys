/**
 * Server storage for the pre-sign-in funnel (browser half: lib/preview-funnel.js).
 *
 * One small record per anonymous preview id, `sj:preview:<id>`:
 *   firstStartedAt, lastStartedAt, starts   when and how often they previewed
 *   firstSource, lastSource                 which app: "wodify", "hevy", ...,
 *                                           "quick-entry" or "own-spreadsheet"
 *   firstPage                               the path the first preview began on
 *   signedInAt                              set when the id arrives at sign-in
 *
 * No email, lifts or file names. The link to a person lives only on their own
 * `sj:user` record (previewStartedAt and friends), written at sign-in. Records
 * expire after 180 days. Dev and preview deployments write their own keys.
 *
 * Read it with `node scripts/preview-funnel-stats.mjs`.
 */

import { kv } from "@/lib/kv";
import { IMPORT_SOURCES } from "@/lib/import/import-sources";
import { isPreviewVisitorId } from "@/lib/preview-funnel";

const RECORD_TTL_SECONDS = 180 * 24 * 60 * 60;
// Every import app, lifts typed from memory ("quick-entry"), and a lifter's
// own spreadsheet, which imports through the Strength Journeys format.
const KNOWN_SOURCES = new Set([
  ...IMPORT_SOURCES.map((source) => source.id),
  "own-spreadsheet",
]);

/** Production writes the real records; dev and preview get their own. */
export function previewKey(id, env = process.env.VERCEL_ENV) {
  return env === "production" ? `sj:preview:${id}` : `sj:preview:dev:${id}`;
}

function cleanSource(value) {
  const source = String(value || "").toLowerCase();
  return KNOWN_SOURCES.has(source) ? source : "external";
}

// A public page path only: no query string, no hash, nothing long.
function cleanPage(value) {
  const path = String(value || "").split(/[?#]/)[0];
  return /^\/[a-z0-9\-/_]{0,100}$/i.test(path) ? path : "/unknown";
}

/**
 * Records that a preview started.
 * @returns {Promise<boolean>} false when the request was not valid.
 */
export async function recordPreviewStart({ id, source, page }) {
  if (!isPreviewVisitorId(id)) return false;
  const key = previewKey(id);
  const now = new Date().toISOString();
  const current = (await kv.get(key)) || {};
  const cleanedSource = cleanSource(source);
  await kv.set(
    key,
    {
      firstStartedAt: current.firstStartedAt || now,
      lastStartedAt: now,
      starts: (Number(current.starts) || 0) + 1,
      firstSource: current.firstSource || cleanedSource,
      lastSource: cleanedSource,
      firstPage: current.firstPage || cleanPage(page),
      signedInAt: current.signedInAt || null,
    },
    { ex: RECORD_TTL_SECONDS },
  );
  return true;
}

/**
 * Marks the preview as signed in and returns what the athlete's own record
 * should keep about it, or null when there is no such preview.
 */
export async function linkPreviewToSignIn(id) {
  if (!isPreviewVisitorId(id)) return null;
  const key = previewKey(id);
  const record = await kv.get(key);
  if (!record?.firstStartedAt) return null;
  if (!record.signedInAt) {
    await kv.set(
      key,
      { ...record, signedInAt: new Date().toISOString() },
      { ex: RECORD_TTL_SECONDS },
    );
  }
  return {
    previewId: id,
    previewStartedAt: record.firstStartedAt,
    previewSource: record.firstSource || null,
    previewPage: record.firstPage || null,
  };
}
