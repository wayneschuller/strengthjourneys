/**
 * The athlete's AI sharing choices, kept on their account as well as in the
 * browser so a second device opens already set up.
 *
 *   sj:user:<email> -> { ..., aiSharing: { records, ..., bio, notes,
 *                                          coachSheet, savedAt } }
 *
 * Only the switches are stored: never the summary, the profile values or
 * anything read from the sheet. The sheet the coach was approved for is kept
 * as a one-way short key (see coachSheetKey), not its Google id.
 */
import { hashSeed } from "@/lib/copy-variants";
import { TRAINING_SECTIONS } from "@/lib/ai/coach-sharing";

const SWITCHES = [...Object.keys(TRAINING_SECTIONS), "bio", "notes"];

/** Marks the browser's copy with its account, since browsers get shared. */
export function sharingAccountKey(email) {
  return email ? hashSeed(String(email).trim().toLowerCase()) : null;
}

/** The storable part of a choice, or null unless every switch is a boolean. */
export function cleanSharing(value) {
  if (!value || typeof value !== "object") return null;
  if (SWITCHES.some((name) => typeof value[name] !== "boolean")) return null;
  const { coachSheet = null } = value;
  if (coachSheet !== null && !/^k\d{1,10}$/.test(coachSheet)) return null;
  return {
    ...Object.fromEntries(SWITCHES.map((name) => [name, value[name]])),
    coachSheet,
  };
}

/**
 * Which copy counts. `savedAt` is the server's stamp on the version a copy
 * holds or was edited from, so device clocks never decide. An edit still
 * waiting to upload keeps the stamp it started from: it wins unless another
 * device has saved since, so an old offline "on" can't undo a newer "off".
 */
export function currentSharing(local, remote, account) {
  if (account == null) return local;
  const isTheirs = local?.account === account;
  // A copy saved before accounts were marked could be anyone's, so it stands
  // until this account has choices of its own. Another athlete's never does.
  if (!remote) return isTheirs || local?.account == null ? local : null;
  if (isTheirs && (local.savedAt ?? 0) >= remote.savedAt) return local;
  return { ...remote, account };
}
