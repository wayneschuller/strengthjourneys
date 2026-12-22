import { hashSeed } from "@/lib/copy-variants";

/**
 * A short one-way stand-in for a Google Sheet's id. It can tell whether two
 * sheets are the same without the user record holding an id it has no other
 * use for. A value that is already a key comes back unchanged, so an id and a
 * key can be compared by passing both through here.
 *
 * @param {string | null | undefined} sheetId A sheet id, or a key.
 * @returns {string | null}
 */
export function sheetKey(sheetId) {
  if (!sheetId) return null;
  if (/^k\d{1,10}$/.test(sheetId)) return sheetId;
  return `k${hashSeed(sheetId)}`;
}
