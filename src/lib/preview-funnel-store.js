/**
 * Server storage for the pre-sign-in funnel (browser half: lib/preview-funnel.js).
 *
 * One small record per anonymous preview id, `sj:preview:<id>`:
 *   firstStartedAt, lastStartedAt, starts   when and how often they previewed
 *   firstSource, lastSource                 which app: "wodify", "hevy", ...,
 *                                           "quick-entry" or "own-spreadsheet"
 *   firstPage                               the path the first preview began on
 *   firstSaveAt, saves, firstSaveCta        clicks toward sign-in (a click that
 *                                           opened the Drive primer, or one that
 *                                           went straight to Google)
 *   firstGoogleAt, googleTrips              times they left for Google's consent
 *   signedInAt                              set when the id arrives at sign-in
 *   driveGrantedAtSignIn                    whether that sign-in granted Drive
 *   failures, firstFailedAt, lastFailedAt   files turned away, from 2026-12-22
 *   failedFiles                             the last few: { at, reason, source,
 *                                           fileKind, page }. The page often
 *                                           names the app they meant, such as
 *                                           /import/strong
 *   signedInAfterFailureAt                  signed in with no preview, only
 *                                           failed files
 *
 * A record with failures and no firstStartedAt never saw a preview.
 *
 * So: saved but never went to Google = the primer lost them; went to Google
 * but never signed in = Google's screen lost them (cancel or tab closed look
 * the same); signed in without Drive = the checkbox lost them.
 *
 * No email, lifts or file names. The link to a person lives only on their own
 * `sj:user` record (previewStartedAt and friends), written at sign-in. Records
 * expire after 180 days. Dev and preview deployments write their own keys.
 *
 * Read it with `node scripts/preview-funnel-stats.mjs`.
 */

import { kv } from "@/lib/kv";
import { IMPORT_SOURCES } from "@/lib/import/import-sources";
import { cleanFileKind, isPreviewVisitorId } from "@/lib/preview-funnel";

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
      ...current,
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

// Why a file was turned away: the dispatcher's reasons, or "unreadable" when
// it broke before that (a damaged workbook, say).
const FAILURE_REASONS = new Set([
  "file_type",
  "empty",
  "unrecognized",
  "no_entries",
  "parser_error",
  "unreadable",
]);
const MAX_FAILED_FILES = 5;

/**
 * Records a file that could not be read, whether or not a preview ever starts.
 * @returns {Promise<boolean>} false when the request was not valid.
 */
export async function recordImportFailure({
  id,
  reason,
  source,
  fileKind,
  page,
}) {
  if (!isPreviewVisitorId(id)) return false;
  const key = previewKey(id);
  const now = new Date().toISOString();
  const current = (await kv.get(key)) || {};
  await kv.set(
    key,
    {
      ...current,
      failures: (Number(current.failures) || 0) + 1,
      firstFailedAt: current.firstFailedAt || now,
      lastFailedAt: now,
      failedFiles: [
        ...(current.failedFiles || []),
        {
          at: now,
          reason: FAILURE_REASONS.has(reason) ? reason : "unreadable",
          source: source ? cleanSource(source) : null,
          fileKind: cleanFileKind(fileKind),
          page: cleanPage(page),
        },
      ].slice(-MAX_FAILED_FILES),
    },
    { ex: RECORD_TTL_SECONDS },
  );
  return true;
}

// A sign-in button's cta tag, such as "quick_lifts_ranked".
function cleanCta(value) {
  const cta = String(value || "");
  return /^[a-z0-9_]{1,40}$/i.test(cta) ? cta : "untagged";
}

const PREVIEW_STEPS = new Set(["save", "google"]);

export function isPreviewStep(value) {
  return PREVIEW_STEPS.has(value);
}

/**
 * Records a step toward sign-in on a preview that already started. "google"
 * also counts as a save, because a button can skip the primer and go straight
 * to Google. Ignores ids with no preview behind them.
 * @returns {Promise<boolean>} false when the request was not valid.
 */
export async function recordPreviewStep({ id, event, cta }) {
  if (!isPreviewVisitorId(id) || !isPreviewStep(event)) return false;
  const key = previewKey(id);
  const current = await kv.get(key);
  if (!current?.firstStartedAt) return true;
  const now = new Date().toISOString();
  const next = {
    ...current,
    firstSaveAt: current.firstSaveAt || now,
    saves: (Number(current.saves) || 0) + 1,
    firstSaveCta: current.firstSaveCta || cleanCta(cta),
  };
  // Opening the primer and then pressing Continue is one save, not two.
  if (
    event === "google" &&
    Number(current.saves) > (Number(current.googleTrips) || 0)
  ) {
    next.saves = current.saves;
  }
  if (event === "google") {
    next.firstGoogleAt = current.firstGoogleAt || now;
    next.googleTrips = (Number(current.googleTrips) || 0) + 1;
  }
  await kv.set(key, next, { ex: RECORD_TTL_SECONDS });
  return true;
}

/**
 * Marks the preview as signed in (keeping whether Drive was granted on that
 * first sign-in) and returns what the athlete's own record
 * should keep about it, or null when there is no such preview.
 */
export async function linkPreviewToSignIn(id, { driveGranted = null } = {}) {
  if (!isPreviewVisitorId(id)) return null;
  const key = previewKey(id);
  const record = await kv.get(key);
  if (!record?.firstStartedAt) {
    if (record?.failures && !record.signedInAfterFailureAt) {
      await kv.set(
        key,
        { ...record, signedInAfterFailureAt: new Date().toISOString() },
        { ex: RECORD_TTL_SECONDS },
      );
    }
    return null;
  }
  if (!record.signedInAt) {
    await kv.set(
      key,
      {
        ...record,
        signedInAt: new Date().toISOString(),
        driveGrantedAtSignIn:
          typeof driveGranted === "boolean" ? driveGranted : null,
      },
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
