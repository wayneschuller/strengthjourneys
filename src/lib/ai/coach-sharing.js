import { sheetKey } from "@/lib/sheet/sheet-key";

// The five training sections are independent in chat. Plans, reviews and
// live cues also send session facts spanning all five, so need explicit consent.
export const TRAINING_SECTIONS = {
  records: "Personal records, estimated maxes and meets",
  trainingLoad: "Training volume and workload",
  frequency: "Lift history and frequency",
  consistency: "Training streaks and consistency",
  sessionData: "Recent sessions, sets, reps and weights",
};

export function trainingSelection(enabled) {
  return Object.fromEntries(
    Object.keys(TRAINING_SECTIONS).map((key) => [key, enabled]),
  );
}

export function coachSharing(saved, legacyBio, sheetId) {
  const options = trainingSelection(false);
  for (const key of Object.keys(options)) options[key] = saved?.[key] === true;
  const any = Object.values(options).some(Boolean);
  const full = Object.values(options).every(Boolean);
  const bio = (saved?.bio ?? legacyBio) === true;
  // Notes hold much of what a coach needs, so they go with the sessions or
  // profile they belong to unless the athlete switches them off.
  const notesWanted = saved?.notes !== false;
  const notes = notesWanted && (options.sessionData || bio);
  const coachSheet = sheetKey(saved?.coachSheet);
  const automatic = Boolean(
    sheetId && full && coachSheet === sheetKey(sheetId),
  );
  return {
    options,
    any,
    full,
    bio,
    notes,
    notesWanted,
    coachSheet,
    automatic,
    // A plan or previous cue may quote notes or refer to the athlete's bio.
    cacheKey: JSON.stringify([bio, notes]),
  };
}

/** Everything on for one sheet. An old "keep my profile out" is respected. */
export function defaultCoachChoices(sheetId, legacyBio) {
  return {
    ...trainingSelection(true),
    bio: legacyBio !== false,
    notes: true,
    coachSheet: sheetKey(sheetId),
  };
}

/**
 * AI is part of the app, so it is on by default, but only once the athlete has
 * been told (see AiIntroNotice). These are the choices to save at that point,
 * or null when there is nothing to tell: someone who has never chosen starts
 * with everything on, and someone who shares everything with the chat, or had
 * AI on for another sheet, keeps their own choices with this sheet added. Any
 * other saved choice, "off" included, always stands.
 */
export function startingChoices({
  canCoach,
  sheetId,
  hasNeverChosen,
  sharing,
  legacyBio,
}) {
  if (!canCoach || !sheetId) return null;
  if (hasNeverChosen) {
    return { ...defaultCoachChoices(sheetId, legacyBio), all: true };
  }
  if (!sharing.full || sharing.automatic) return null;
  return {
    ...sharing.options,
    all: true,
    bio: sharing.bio,
    notes: sharing.notesWanted,
    coachSheet: sheetKey(sheetId),
  };
}

/**
 * The sheet allowed to make automatic coach requests after a save. Saving
 * where that can't be offered (an import preview, or access still unknown)
 * keeps the earlier answer. Sharing less than everything withdraws it.
 */
export function nextCoachSheet({ full, canCoach, sheetId, previous }) {
  if (!full) return null;
  return canCoach ? sheetKey(sheetId) : (previous ?? null);
}

/** True when moving between two cacheKeys withdraws the profile or notes. */
export function sharesLess(fromKey, toKey) {
  try {
    const to = JSON.parse(toKey);
    return JSON.parse(fromKey).some((shared, i) => shared && !to[i]);
  } catch {
    return true;
  }
}

/** A saved plan without its wording, which may quote withdrawn details. */
export function planTargetsOnly(plan) {
  return {
    ...plan,
    // What the coach was sent can quote the notes too.
    asked: null,
    note: null,
    lifts: plan?.lifts?.map((lift) => ({ ...lift, reason: null })),
  };
}

/** The day's live lines cut down to goals, without any coach wording. */
export function liveGoalsOnly(lines) {
  const bare = (goal) =>
    goal ? { ...goal, coachReason: null, asked: null } : null;
  return Object.fromEntries(
    Object.entries(lines).map(([liftType, line]) => [
      liftType,
      {
        sig: "",
        text: "",
        hidden: Boolean(line?.hidden || line?.dismissed),
        goal: bare(line?.goal),
        compareGoal: bare(line?.compareGoal),
      },
    ]),
  );
}
