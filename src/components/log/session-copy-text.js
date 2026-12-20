/**
 * The log session as text, for the sharing dialog: the athlete
 * pastes it into whatever AI or chat they like (Claude, ChatGPT), so it has to
 * read on its own with no app around it.
 *
 * Written as light markdown, which a chat AI reads cleanly and which still
 * looks tidy as plain text: a heading with the full date (the year included,
 * since the AI has no other way to know it), then a heading per lift and one
 * bullet per set in the order it was logged. A run of identical sets with no
 * notes folds into one bullet ("3 × 5 reps @ 100 kg"). A note sits on the set
 * it belongs to, in full, since notes hold the story. Missed attempts (0 reps)
 * stay in and say so. Sets still on their way to the sheet are left out, so
 * the text matches what the sheet will hold. The lifter's session notes close
 * the text under their own heading.
 *
 * Kept apart from the in-app AI review prompt on purpose: that prompt speaks
 * to our coach, this text speaks to whoever the athlete pastes it to.
 */

import { isMissedSet } from "@/lib/missed-sets";
import { BIG_FOUR_LIFT_TYPES, getDisplayWeight } from "@/lib/processing-utils";

/**
 * @param {Object} args
 * @param {string} args.sessionDate - "YYYY-MM-DD".
 * @param {Object<string, Array>} args.sessionLiftsWithPending - Sets by lift type.
 * @param {boolean} args.isMetric - The athlete's preferred unit.
 * @param {string[]} [args.sessionNotes] - The athlete's notes about the whole session.
 * @returns {string} The session as text, or "" when there is nothing to copy.
 */
export function buildSessionCopyText({
  sessionDate,
  sessionLiftsWithPending,
  isMetric,
  sessionNotes = [],
}) {
  let hasMiss = false;
  const liftBlocks = Object.entries(sessionLiftsWithPending ?? {})
    .map(([liftType, sets]) => {
      const copySets = (Array.isArray(sets) ? sets : [])
        .filter((set) => !set._pending)
        .map((set) => toCopySet(set, isMetric))
        .filter(Boolean);
      if (copySets.length === 0) return null;
      if (copySets.some((set) => set.isMissed)) hasMiss = true;
      const bullets = groupRepeats(copySets).map(formatBullet);
      return [`## ${liftType}`, ...bullets].join("\n");
    })
    .filter(Boolean);

  if (liftBlocks.length === 0) return "";

  const lines = [`# Lifting session, ${formatFullDate(sessionDate)}`, ""];
  // One line so "Missed" is never read as a skipped set.
  if (hasMiss) {
    lines.push(
      "A missed set is an attempt at that weight that did not go up.",
      "",
    );
  }
  const notes = sessionNotes
    .map((note) => String(note ?? "").trim())
    .filter(Boolean);
  const notesBlock = notes.length
    ? ["", "## Session notes", ...notes.map((note) => `- ${note}`)]
    : [];
  return [...lines, liftBlocks.join("\n\n"), ...notesBlock].join("\n");
}

function toCopySet(set, isMetric) {
  const reps = set.reps ?? 0;
  const isMissed = isMissedSet(set);
  if (reps <= 0 && !isMissed) return null;

  const weight = set.weight ?? 0;
  let load = null;
  if (weight > 0) {
    const { value, unit } = getDisplayWeight(set, isMetric);
    load = `${formatNumber(value)} ${unit}`;
  } else if (isMissed) {
    return null;
  }

  return {
    reps,
    load,
    isMissed,
    isPR: Boolean(set.isHistoricalPR) && !isMissed,
    note:
      typeof set.notes === "string"
        ? set.notes.replace(/\s+/g, " ").trim()
        : "",
  };
}

// Consecutive identical sets fold together, but only while none carries a
// note or a PR: those belong to one set and must stay on it.
function groupRepeats(copySets) {
  const groups = [];
  for (const set of copySets) {
    const last = groups.at(-1);
    const plain = !set.note && !set.isPR;
    if (
      last &&
      plain &&
      last.plain &&
      last.set.reps === set.reps &&
      last.set.load === set.load
    ) {
      last.count += 1;
    } else {
      groups.push({ set, count: 1, plain });
    }
  }
  return groups;
}

function formatBullet({ set, count }) {
  let text;
  if (set.isMissed) {
    text = `Missed ${set.load}`;
  } else {
    const reps = `${set.reps} ${set.reps === 1 ? "rep" : "reps"}`;
    text = set.load ? `${reps} @ ${set.load}` : `${reps}, bodyweight`;
  }
  if (count > 1) text = `${count} × ${text}`;
  if (set.isPR) text += " (PR)";
  if (set.note) text += `. Note: ${set.note}`;
  return `- ${text}`;
}

// "Saturday, December 5, 2026" in the athlete's own locale, year always
// included.
function formatFullDate(sessionDate) {
  const [y, m, d] = String(sessionDate ?? "")
    .split("-")
    .map(Number);
  if (!y || !m || !d) return sessionDate ?? "";
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return String(Math.round(n * 10) / 10);
}

// Public previews only receive lift facts. Never forward raw entries, which
// may carry private notes, links or a saved coach review.
export function sessionHighlights({
  sessionLiftsWithPending,
  isMetric,
  highlights,
  rankings,
}) {
  return Object.entries(sessionLiftsWithPending).flatMap(([name, sets]) => {
    const { standouts, level, top: headline } = highlights.get(name);
    const ranks = rankings.get(name);
    const saved = sets.flatMap((set, index) => {
      if (set._pending) return [];
      const copy = toCopySet(set, isMetric);
      if (!copy) return [];
      const isPR = copy.isPR || ranks?.[index]?.lifetime?.rank === 0;
      const record = isPR ? "PR" : standouts[index]?.message;
      return [{ ...copy, isPR, record, headline: set === headline }];
    });
    if (!saved.length) return [];
    // Keep a record attached to the exact set that earned it.
    const top =
      saved.find((set) => set.headline && set.record) ??
      saved.find((set) => set.isPR) ??
      saved.find((set) => set.record) ??
      saved.find((set) => set.headline) ??
      saved.find((set) => !set.isMissed) ??
      saved[0];
    const repeats = saved.filter(
      (set) => set.load === top.load && set.reps === top.reps,
    ).length;
    const result = top.load
      ? String(top.reps)
      : `${top.reps} ${top.reps === 1 ? "rep" : "reps"}`;
    const highlight = top.isMissed
      ? `Missed ${top.load}`
      : [top.load, result, repeats > 1 ? `${repeats} sets` : null]
          .filter(Boolean)
          .join(" × ");
    const recordBadge = top.record
      ? { icon: top.isPR ? "🏆" : "⚡", label: top.record }
      : null;
    const levelBadge = level
      ? {
          icon: level.ratingEmoji,
          label: level.ratingLabel,
          e1rm: level.bestE1RM ?? 0,
        }
      : null;
    return [
      {
        badges: [recordBadge, levelBadge].filter(Boolean),
        recordBadge,
        levelBadge,
        name,
        highlight,
        pr: top.isPR,
        sets: saved.length,
        reps: saved.reduce((total, set) => total + Number(set.reps), 0),
      },
    ];
  });
}

export function socialSessionText(date, lifts, heading) {
  return [
    heading ?? `🏋️ ${formatFullDate(date)}`,
    "",
    lifts
      .map((lift) =>
        [
          `${lift.name} — ${lift.highlight}`,
          lift.badges
            .map(({ icon, label }) => `${icon} ${label}`)
            .join("  ·  "),
        ]
          .filter(Boolean)
          .join("\n"),
      )
      .join("\n\n"),
    "",
    "strengthjourneys.xyz",
  ].join("\n");
}

/**
 * The Big Four lead every share, in their usual order, then the other lifts
 * as they were logged.
 */
export function orderBigFourFirst(lifts) {
  const rank = (lift) => {
    const index = BIG_FOUR_LIFT_TYPES.indexOf(lift.name);
    return index === -1 ? BIG_FOUR_LIFT_TYPES.length : index;
  };
  return lifts
    .map((lift, index) => ({ lift, index }))
    .sort((a, b) => rank(a.lift) - rank(b.lift) || a.index - b.index)
    .map(({ lift }) => lift);
}
