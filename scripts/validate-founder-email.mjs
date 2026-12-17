import assert from "node:assert/strict";
import { buildUserEmail } from "../src/lib/founder/founder-user-email.js";

for (const user of [
  {},
  { name: "The Tortoise", firstName: "The" },
  { name: "THE Tortoise" },
  { name: "Rovertified", firstName: "Rovertified" },
  { name: "TheOnlyDeerA Smith" },
  { name: "User42 Smith" },
  { name: "The Tortoise", email: "tortoise42@example.org" },
  { name: "Rovertified", email: "rovertified@example.org" },
  { firstName: "Alex\nBcc" },
]) {
  assert.ok(buildUserEmail(user).text.startsWith("Hi there,\n"));
}

for (const name of ["Anne-Marie", "D’Arcy", "Алексей", "José"]) {
  assert.ok(
    buildUserEmail({ name: name + " Smith" }).text.startsWith(`Hi ${name},\n`),
  );
}

// Synthetic profiles only. Exercise both OAuth and later session objects.
for (const [user, expected] of [
  [
    {
      name: "Big “.” Guy",
      firstName: "Big",
      email: "andrewmountain@example.org",
    },
    "Andrew",
  ],
  [{ name: "Big Guy", email: "ANDREW.lee+gym@example.org" }, "Andrew"],
  [{ name: "Coach Priya", email: "priya_84@example.org" }, "Priya"],
  [{ name: "The Tortoise", email: "michaelrunner@example.org" }, "Michael"],
  [{ name: "Jordan Smith", email: "andrewmountain@example.org" }, "Jordan"],
  [
    { name: "Big Guy", firstName: "André", email: "andrew@example.org" },
    "André",
  ],
  [{ name: "Big Guy", email: "liftclub@example.org" }, "there"],
  [{ name: "Little Giant", email: "sample@example.org" }, "there"],
  [{ name: "Big Guy", email: "danielle@example.org" }, "there"],
  [{ name: "Big Guy", email: "team+andrew@example.org" }, "there"],
  [{ name: "Big Guy", email: "andrew\nBcc@example.org" }, "there"],
  [{ name: "Big Guy" }, "there"],
]) {
  assert.equal(buildUserEmail(user).text.split("\n")[0], `Hi ${expected},`);
}

for (const [record, topic] of [
  [
    {
      firstSignInPage: "/strength-levels/deadlift",
      firstSignInCta: "quick_lifts_ranked_top",
    },
    "deadlift calculator",
  ],
  [
    { firstSignInPage: "/strength-levels/bench-press?private" },
    "bench press calculator",
  ],
  [{ firstSignInPage: "/import/strong" }, "import"],
  [{ firstSignInCta: "import_overview" }, "import"],
  [{ firstSignInCta: "quick_lifts_ranked" }, "strength rating"],
  [{ firstSignInPage: "/strength-levels/private" }, "Strength Journeys"],
]) {
  const { subject, text } = buildUserEmail({}, record);
  assert.ok(subject.includes(topic));
  assert.ok(![subject, text].join(" ").includes("private"));
  assert.equal(text.split("?").length, 2);
}
