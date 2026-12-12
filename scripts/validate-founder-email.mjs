import assert from "node:assert/strict";
import { buildUserEmail } from "../src/lib/founder/founder-user-email.js";

for (const user of [
  {},
  { name: "The Tortoise", firstName: "The" },
  { name: "THE Tortoise" },
  { name: "Rovertified", firstName: "Rovertified" },
  { name: "TheOnlyDeerA Smith" },
  { name: "User42 Smith" },
  { firstName: "Alex\nBcc" },
]) {
  assert.ok(buildUserEmail(user).text.startsWith("Hi there,\n"));
}

for (const name of ["Anne-Marie", "D’Arcy", "Алексей", "José"]) {
  assert.ok(
    buildUserEmail({ name: name + " Smith" }).text.startsWith(`Hi ${name},\n`),
  );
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
