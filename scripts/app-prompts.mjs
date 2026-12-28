/**
 * Sets, lists and rolls back the prompts behind the app's AI features in KV
 * (src/lib/ai/app-prompts.js), and keeps a copy of each version in Wayne's
 * private prompts folder, never in this public repo. Talks to whatever KV the
 * local .env names, which is production; live within a minute.
 *
 * Usage:
 *   node scripts/app-prompts.mjs set <name> <prompt-file> "<note>"
 *   node scripts/app-prompts.mjs show <name>
 *   node scripts/app-prompts.mjs versions <name>
 *   node scripts/app-prompts.mjs restore <name> <version>
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

const PRIVATE_PROMPTS = path.join(
  os.homedir(),
  "hacking/strengthjourneys-private/prompts",
);

process.loadEnvFile(path.join(repositoryRoot, ".env"));
const { kv } = await import("../src/lib/kv.js");
const {
  APP_PROMPTS,
  listAppPromptVersions,
  restoreAppPromptVersion,
  setAppPrompt,
} = await import("../src/lib/ai/app-prompts.js");

const [command, name, target, note = ""] = process.argv.slice(2);
const prompt = Object.hasOwn(APP_PROMPTS, name ?? "")
  ? APP_PROMPTS[name]
  : null;

if (command === "set" && prompt && target) {
  const text = readFileSync(target, "utf8").trim();
  if (!text) throw new Error("The prompt file is empty");
  const saved = await setAppPrompt(name, { text, note });
  const copy = keepCopy(saved);
  console.log(`Set ${name} (${text.length} chars), version ${saved.version}`);
  console.log(`Copy kept in ${copy}`);
} else if (command === "show" && prompt) {
  const stored = await kv.get(prompt.key);
  if (!stored)
    console.log(`Not set, the minimal one answers:\n${prompt.minimal}`);
  else console.log(`${stored.updatedAt} ${stored.note}\n\n${stored.text}`);
} else if (command === "versions" && prompt) {
  const live = (await kv.get(prompt.key))?.version;
  for (const version of await listAppPromptVersions(name)) {
    const kept = await kv.get(`${prompt.key}:v:${version}`);
    console.log(
      `${version === live ? "* " : "  "}${version}  ${kept?.note ?? ""}`,
    );
  }
} else if (command === "restore" && prompt && target) {
  const kept = await restoreAppPromptVersion(name, target);
  console.log(`${name} is back on ${kept.version} ${kept.note}`);
} else {
  console.error(
    `Usage: node scripts/app-prompts.mjs set <name> <file> "<note>" | show <name> | versions <name> | restore <name> <version>\nNames: ${Object.keys(APP_PROMPTS).join(", ")}`,
  );
  process.exit(1);
}

function keepCopy(saved) {
  // The /log prompts keep the folder their history is already in.
  const folder = path.join(
    PRIVATE_PROMPTS,
    prompt.key.startsWith("sj:ai:log-coach:") ? "log-coach" : name,
  );
  if (!existsSync(folder)) mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${name}-${saved.version}`);
  writeFileSync(`${file}.txt`, saved.text);
  writeFileSync(
    `${file}.json`,
    JSON.stringify(
      { name, note: saved.note, updatedAt: saved.updatedAt },
      null,
      2,
    ),
  );
  return folder;
}
