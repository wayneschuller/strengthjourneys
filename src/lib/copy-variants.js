/**
 * Picks one line from a set of copy variants, steadily, from a seed.
 *
 * Product copy comes in hashed variant sets: the same seed (a date, a month,
 * a story id) always lands on the same line, so a card reads the same on every
 * render and every device that day, and a new seed rotates it. Every variant
 * pick in the app goes through here, so two cards seeded alike agree.
 *
 * This is a copy hash, not a random-number source. The AI opening suggestions
 * and the card leaves seed their own generators with FNV-1a for that.
 */

/** A steady unsigned 32-bit hash of a seed (Java's string hash, unsigned). */
export function hashSeed(seed) {
  const text = String(seed ?? "");
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/** The variant a seed lands on, or "" when there is nothing to pick from. */
export function pickVariant(variants, seed) {
  if (!Array.isArray(variants) || variants.length === 0) return "";
  return variants[hashSeed(seed) % variants.length];
}
