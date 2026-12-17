// Google can split a nickname into given and family names just like a real name.
const unlikelyName =
  /^(the|an|mr|mrs|ms|dr|coach|user|unknown|admin|test|big|little|lil|strong|mighty|huge|super|king|captain|anonymous|guest)$/i;

function plausibleName(name) {
  return (
    name.length >= 2 &&
    name.length <= 40 &&
    !unlikelyName.test(name) &&
    /^\p{L}[\p{L}\p{M}]*(?:['’-]\p{L}[\p{L}\p{M}]*)*$/u.test(name) &&
    !/\p{Ll}\p{Lu}.*\p{Ll}\p{Lu}/u.test(name)
  );
}

// Never print a mailbox handle. For an alias, allow a name corroborated by
// a separate profile word, or a familiar first name at the start of the
// address. Keep short names out of prefix matching (e.g. "sam" in "sample").
const emailNames = [
  "Alexander",
  "Alexandra",
  "Andrew",
  "Anthony",
  "Benjamin",
  "Charlotte",
  "Christopher",
  "Daniel",
  "David",
  "Elizabeth",
  "Emily",
  "Hannah",
  "James",
  "Jennifer",
  "Jessica",
  "Jonathan",
  "Joseph",
  "Joshua",
  "Matthew",
  "Michael",
  "Nathan",
  "Nicholas",
  "Olivia",
  "Patrick",
  "Rebecca",
  "Richard",
  "Robert",
  "Samuel",
  "Sarah",
  "Sophie",
  "Thomas",
  "William",
];

function nameFromEmail(email, words) {
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+$/.test(email))
    return null;
  const [local] = email.toLowerCase().split(/[@+]/);
  const [first] = local.split(/[._\d-]/);
  // A title can precede a real name. An alias repeated in the email
  // (e.g. "The Tortoise" and tortoise42) gives us no extra evidence.
  if (
    /^(coach|dr|mr|mrs|ms)\.?$/i.test(words[0]) &&
    words[1]?.toLowerCase() === first &&
    plausibleName(words[1])
  )
    return words[1];
  const matches = emailNames.filter((name) => {
    const prefix = name.toLowerCase();
    if (first === prefix) return true;
    // Longer names can also lead a joined handle. Avoid common extensions
    // such as Daniel/Danielle and David/Davidson.
    return (
      prefix.length >= 6 &&
      first.startsWith(prefix) &&
      /^[a-z]{4,}$/.test(first.slice(prefix.length))
    );
  });
  return matches.length === 1 ? matches[0] : null;
}

function greeting(user) {
  const display = typeof user?.name === "string" ? user.name.trim() : "";
  const given =
    typeof user?.firstName === "string" ? user.firstName.trim() : "";
  const words = display.split(/\s+/u);
  const name = given || words[0];
  const hasContext = words.length >= 2 || (given && display !== given);
  if (hasContext && plausibleName(name)) return `Hi ${name},`;
  const fallback = nameFromEmail(user?.email, words);
  return fallback ? `Hi ${fallback},` : "Hi there,";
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
