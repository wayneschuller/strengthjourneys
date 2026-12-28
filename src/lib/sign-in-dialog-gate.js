/**
 * Gate for the sign-in education dialog.
 *
 * Returning lifters should never see the dialog — they already know what
 * Strength Journeys does. We take a synchronous localStorage snapshot at
 * module load so first paint never flashes the dialog for returners while
 * React hydrates.
 *
 * "Returning" here means any of:
 *   - This browser was marked after a sign-in attempt (until Dec 2026). No
 *     longer written: an athlete who left Google without ticking the Drive
 *     box needs the primer again, not less.
 *   - A linked sheet still exists in SHEET_INFO (legacy returners)
 *   - A deprecated ssid key is still present (very old returners)
 */

import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

function readSignedInBefore() {
  if (typeof window === "undefined") return false;

  try {
    if (localStorage.getItem(LOCAL_STORAGE_KEYS.SIGNED_IN_BEFORE) === "1") {
      return true;
    }

    const sheetInfoRaw = localStorage.getItem(LOCAL_STORAGE_KEYS.SHEET_INFO);
    if (sheetInfoRaw && JSON.parse(sheetInfoRaw)?.ssid) return true;

    if (localStorage.getItem(LOCAL_STORAGE_KEYS.SSID)) return true;
  } catch {
    // localStorage blocked or JSON parse failed — treat as first-time.
  }
  return false;
}

// Snapshot once at import time so the very first render for returners
// skips the dialog without waiting on a mount effect.
const _snapshotAtLoad = readSignedInBefore();

export function isReturningLifter() {
  // The live read catches a sheet linked since the page loaded.
  return _snapshotAtLoad || readSignedInBefore();
}
