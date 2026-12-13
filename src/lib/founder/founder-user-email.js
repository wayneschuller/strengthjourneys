// A single display word can just as easily be a handle. Even Google's
// given_name can be the first word of a nickname like "The Tortoise".
function greeting(user) {
  const display = typeof user?.name === "string" ? user.name.trim() : "";
  const given =
    typeof user?.firstName === "string" ? user.firstName.trim() : "";
  const words = display.split(/\s+/u);
  const name = given || words[0];
  if (
    (words.length < 2 && (!given || display === given)) ||
    name.length < 2 ||
    name.length > 40 ||
    /^(the|an|mr|mrs|ms|dr|coach|user|unknown|admin|test)$/i.test(name) ||
    !/^\p{L}[\p{L}\p{M}]*(?:['’-]\p{L}[\p{L}\p{M}]*)*$/u.test(name) ||
    /\p{Ll}\p{Lu}.*\p{Ll}\p{Lu}/u.test(name)
  )
    return "Hi there,";
  return `Hi ${name},`;
}

// Only use known entry points. Setup can change before Resend delivers
// the note, and a page visit doesn't tell us whether an import succeeded.
function question({ firstSignInPage, firstSignInCta }) {
  const page =
    typeof firstSignInPage === "string" ? firstSignInPage.split(/[?#]/)[0] : "";
  const lift = page.match(
    /^\/strength-levels\/(bench-press|deadlift|squat|strict-press)\/?$/,
  )?.[1];
  if (lift) {
    const calculator = lift.replace("-", " ") + " calculator";
    return [
      `How did you go with the ${calculator}?`,
      `Did the ${calculator} tell you what you wanted to know?`,
    ];
  }
  if (firstSignInCta === "import_overview" || /^\/import(\/|$)/.test(page)) {
    return [
      "How did you go with the import?",
      "Were you able to bring your training history into Strength Journeys?",
    ];
  }
  if (
    [
      "how_strong_am_i",
      "how_strong_lifts_saved",
      "quick_lifts_ranked",
      "quick_lifts_ranked_top",
      "strength_levels_page",
    ].includes(firstSignInCta)
  ) {
    return [
      "How did you go with your strength rating?",
      "Was it clear how your lifts compare with other lifters?",
    ];
  }
  return [
    "Quick question about Strength Journeys",
    "Did you find what you came to Strength Journeys for?",
  ];
}

export function buildUserEmail(user, record = {}) {
  const [subject, prompt] = question(record);
  return {
    subject,
    text: [
      greeting(user),
      "",
      "I'm Wayne. I build Strength Journeys from my garage gym in Australia.",
      "",
      prompt,
      "",
      "Even a quick yes or no would help. I read every reply.",
      "",
      "Cheers,",
      "Wayne",
    ].join("\n"),
  };
}
