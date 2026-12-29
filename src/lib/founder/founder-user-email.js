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

/**
 * The personal note Wayne finishes and sends from his own Gmail. The two
 * bracketed lines are his to replace: what he lifted this week, and a
 * screenshot, which a compose link cannot attach. Never fill in the lifting
 * line with an example, because it could be sent as though it were true.
 */
export function buildUserEmail(user) {
  return {
    subject: "Quick question about Strength Journeys",
    text: [
      greeting(user),
      "",
      "Thanks for signing into Strength Journeys. I'm the guy building it.",
      "",
      "I'm a 52 year old garage gym lifter in Australia. I started in CrossFit, but now I mainly do the big four lifts, hopefully for the rest of my life.",
      "",
      "Here's my week so far. [ONE LINE ABOUT YOUR LIFTING]",
      "",
      "[PASTE SCREENSHOT]",
      "",
      "What was your first impression when you opened the app?",
      "",
      "Even a quick sentence helps a lot.",
      "",
      "Thanks,",
      "Wayne",
      "https://www.strengthjourneys.xyz/",
      "https://www.instagram.com/wayneschuller/",
    ].join("\n"),
  };
}

/** A link that opens the note, addressed and ready to edit, in Gmail. */
export function buildGmailComposeUrl(user) {
  const { subject, text } = buildUserEmail(user);
  const params = Object.entries({
    view: "cm",
    fs: "1",
    to: user.email,
    su: subject,
    body: text,
  }).map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return `https://mail.google.com/mail/?${params.join("&")}`;
}
