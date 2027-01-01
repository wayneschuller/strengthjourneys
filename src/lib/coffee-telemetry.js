/**
 * Anonymous counts of Buy Me a Coffee link clicks, so clicks can be compared
 * with the donations Buy Me a Coffee reports.
 *
 * A count is one field in a monthly KV hash (see lib/coffee-stats.js):
 *   surface|click     every click
 *   surface|browser   that browser's first coffee click of the UTC month,
 *                     so five clicks by one athlete still read as one
 *
 * Nothing else is stored: no user, page, sheet or ID. The month marker stays in
 * the browser. Signed-in athletes are counted too, which is why this is not a
 * journey event: those stop at sign-in.
 *
 * One listener on the document covers every link, including ones in markdown.
 * Tag a new link with data-coffee-surface and add its name below; an untagged
 * link still counts, as "changelog" or "other".
 */

import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";

export const COFFEE_SURFACES = [
  "footer",
  "avatar_menu",
  "feedback",
  "import_skipped_sets",
  "month_win_last_week",
  "month_win_past",
  "changelog",
  "other",
];

const ENDPOINT = "/api/coffee-event";
const COFFEE_LINK_SELECTOR = 'a[href*="buymeacoffee.com/"]';

/**
 * The hash fields an event bumps, or null when it is not one we count. The API
 * route runs this, so a hand-made request can only reach a known counter.
 * @param {{ surface: string, firstThisMonth?: boolean }} raw
 * @returns {string[]|null}
 */
export function coffeeEventFields(raw) {
  if (!raw || !COFFEE_SURFACES.includes(raw.surface)) return null;
  const fields = [`${raw.surface}|click`];
  if (raw.firstThisMonth === true) fields.push(`${raw.surface}|browser`);
  return fields;
}

/**
 * Starts counting coffee link clicks anywhere on the page.
 * @returns {() => void} stops listening
 */
export function listenForCoffeeClicks() {
  // Capture phase, so a menu that stops the event cannot hide the click.
  // Opening in a background tab with the middle button fires auxclick.
  document.addEventListener("click", handleClick, true);
  document.addEventListener("auxclick", handleClick, true);
  return () => {
    document.removeEventListener("click", handleClick, true);
    document.removeEventListener("auxclick", handleClick, true);
  };
}

/** Fire and forget. Telemetry must never slow or break the link. */
function handleClick(event) {
  // auxclick also reports the right button, which only opens a menu.
  if (event.button > 1) return;
  const link = event.target?.closest?.(COFFEE_LINK_SELECTOR);
  if (!link) return;
  try {
    fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        surface: surfaceOf(link),
        firstThisMonth: markFirstClickThisMonth(),
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // A lost count costs us one data point.
  }
}

function surfaceOf(link) {
  const tagged = link.dataset.coffeeSurface;
  if (COFFEE_SURFACES.includes(tagged)) return tagged;
  return window.location.pathname.startsWith("/changelog")
    ? "changelog"
    : "other";
}

function markFirstClickThisMonth() {
  try {
    const month = new Date().toISOString().slice(0, 7);
    const key = LOCAL_STORAGE_KEYS.COFFEE_CLICK_MONTH;
    if (localStorage.getItem(key) === month) return false;
    localStorage.setItem(key, month);
    return true;
  } catch {
    // Without storage every click would look like a new browser.
    return false;
  }
}
