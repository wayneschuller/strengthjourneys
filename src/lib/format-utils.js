/**
 * Small number and text formatters shared across pages.
 *
 * Only helpers whose output must match everywhere live here. Weight labels are
 * deliberately not: a chart tick, a copied session and an AI prompt each round
 * and localise a weight differently, so each keeps its own.
 */

/** A number rounded to one decimal place. Accepts numeric strings. */
export function roundTenth(value) {
  return Math.round(Number(value) * 10) / 10;
}

/** A value held between min and max. */
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/** The text with its first letter capitalised. */
export function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A whole number with its English ordinal suffix: 1st, 2nd, 11th, 23rd. */
export function ordinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/**
 * A tonnage figure for a card: "840", or "12.4k" from a thousand up. The
 * number half of formatTonnage, split out so CountUp can tick the figure while
 * the unit beside it stays still.
 */
export function formatTonnageFigure(value) {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return `${Math.round(value)}`;
}

/** A tonnage with its unit for a card: "840 kg", or "12.4k lb". */
export function formatTonnage(value, unit) {
  return `${formatTonnageFigure(value)} ${unit}`;
}
