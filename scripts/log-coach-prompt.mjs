/**
 * Sets the SJ AI Coach's instructions for /log in KV
 * (src/lib/ai/log-coach-prompt.js) and keeps a dated copy of each version in
 * Wayne's private prompts folder, never in this public repo. Talks to
 * whatever KV the local .env names, which is production; live within a minute.
 *
 * Usage:
 *   node scripts/log-coach-prompt.mjs set review|reviewPast|lift|plan <prompt-file> "<note>"
 *   node scripts/log-coach-prompt.mjs show review|reviewPast|lift|plan
 *
 * review: today's session review. reviewPast: the review of an older session.
 * lift: the live line under each lift. plan: today's plan.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { repositoryRoot } from "./source-loader.mjs";

const BACKUP_DIR = path.join(
  os.homedir(),
  "hacking/strengthjourneys-private/prompts/log-coach",
);

process.loadEnvFile(path.join(repositoryRoot, ".env"));
const { kv } = await import("../src/lib/kv.js");
const { LOG_COACH_PROMPT_KEYS, setLogCoachPrompt } =
  await import("../src/lib/ai/log-coach-prompt.js");

const [command, kind, file, note = ""] = process.argv.slice(2);
const key = LOG_COACH_PROMPT_KEYS[kind];

if (command === "set" && key && file) {
  const text = readFileSync(file, "utf8");
  const saved = await setLogCoachPrompt(kind, { text, note });
  if (!existsSync(BACKUP_DIR)) mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = `${kind}-${saved.updatedAt.replace(/[:.]/g, "-")}`;
  writeFileSync(path.join(BACKUP_DIR, `${stamp}.txt`), text);
  writeFileSync(
    path.join(BACKUP_DIR, `${stamp}.json`),
    JSON.stringify({ kind, note, updatedAt: saved.updatedAt }, null, 2),
  );
  console.log(
    `Set the log coach ${kind} prompt (${text.length} chars), ${saved.updatedAt}`,
  );
  console.log(`Copy kept in ${BACKUP_DIR}`);
} else if (command === "show" && key) {
  const stored = await kv.get(key);
  if (!stored) console.log(`No ${kind} prompt set; the baseline answers.`);
  else console.log(`${stored.updatedAt} ${stored.note}\n\n${stored.text}`);
} else {
  console.error(
    'Usage: node scripts/log-coach-prompt.mjs set review|reviewPast|lift|plan <prompt-file> "<note>" | show review|reviewPast|lift|plan',
  );
  process.exit(1);
}
