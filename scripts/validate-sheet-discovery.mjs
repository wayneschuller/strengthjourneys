/**
 * Checks what sheet setup concludes from Google Drive's answer. The one that
 * matters: a Drive or Sheets that did not answer must never read as "this
 * lifter has no log", because setup would then make them an empty one.
 *
 *   node scripts/validate-sheet-discovery.mjs
 */

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import "./source-loader.mjs";

// Sign-in and storage are not under test and need secrets to load.
const STUBS = {
  "@/lib/kv": "export const kv = {};",
  "next-auth/next": "export const getServerSession = async () => null;",
  "@/pages/api/auth/[...nextauth]":
    "export const authOptions = {}; export const promptDeveloper = async () => {};",
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    const stub = STUBS[specifier];
    return stub
      ? {
          shortCircuit: true,
          url: `data:text/javascript,${encodeURIComponent(stub)}`,
        }
      : nextResolve(specifier, context);
  },
});

const { discoverValidCandidates } =
  await import("../src/lib/sheet/sheet-flow.js");
const { classifySheetFlowError, SHEET_FLOW_ERROR_CODES } =
  await import("../src/lib/sheet/sheet-flow-errors.js");

const json = (status, body = {}) =>
  new Response(JSON.stringify(body), { status });
const LOG = json.bind(null, 200, {
  values: [
    ["Date", "Lift Type", "Reps", "Weight"],
    ["2024-01-01", "Back Squat", "5", "100kg"],
  ],
});
const TWO_FILES = json.bind(null, 200, {
  files: [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
  ],
});

function discover(listFiles, readSheet = LOG) {
  globalThis.fetch = async (url) =>
    url.includes("/drive/v3/files?") ? listFiles() : readSheet(url);
  return discoverValidCandidates({}, { headerChecks: [] });
}

await assert.rejects(
  discover(() => json(500)),
  /didn't answer/,
);
await assert.rejects(
  discover(() => json(429)),
  /didn't answer/,
);
await assert.rejects(
  discover(() => json(401)),
  /sign-in has expired/,
);
await assert.rejects(
  discover(() =>
    json(403, {
      error: { message: "Request had insufficient authentication scopes." },
    }),
  ),
  (error) =>
    classifySheetFlowError(error).code ===
    SHEET_FLOW_ERROR_CODES.GOOGLE_DRIVE_SCOPE_MISSING,
);
await assert.rejects(
  discover(TWO_FILES, () => json(429)),
  /didn't answer/,
);

// A Drive that did answer is believed.
assert.equal((await discover(() => json(200, { files: [] }))).length, 0);
assert.equal((await discover(TWO_FILES)).length, 2);
assert.equal(
  (await discover(TWO_FILES, () => json(200, { values: [["x", "y"]] }))).length,
  0,
);
// One unreachable sheet does not sink the rest.
assert.equal(
  (
    await discover(TWO_FILES, (url) =>
      url.includes("/a/") ? json(429) : LOG(),
    )
  ).length,
  1,
);

console.log("Sheet discovery checks passed");
