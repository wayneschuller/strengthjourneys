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
  const notes = saved?.notes === true && (options.sessionData || bio);
  const automatic = Boolean(sheetId && full && saved?.coachSheet === sheetId);
  return {
    options,
    any,
    full,
    bio,
    notes,
    automatic,
    // A plan or previous cue may quote notes or refer to the athlete's bio.
    cacheKey: JSON.stringify([bio, notes]),
  };
}
