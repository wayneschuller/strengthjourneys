import assert from "node:assert/strict";
import {
  buildGmailComposeUrl,
  buildUserEmail,
} from "../src/lib/founder/founder-user-email.js";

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

// Gmail must get back exactly the note we wrote, "+" addresses included.
const user = { name: "José & Co", email: "jose+gym@example.org" };
const url = new URL(buildGmailComposeUrl(user));
const note = buildUserEmail(user);
assert.equal(url.origin, "https://mail.google.com");
assert.equal(url.searchParams.get("to"), user.email);
assert.equal(url.searchParams.get("su"), note.subject);
assert.equal(url.searchParams.get("body"), note.text);
