/**
 * Sets the /log coach's instructions in KV (src/lib/ai/log-coach-prompt.js)
 * and keeps a dated copy of each version in Wayne's private prompts folder,
 * never in this public repo. Talks to whatever KV the local .env names, which
 * is production; live within a minute.
 *
 * Usage:
 *   node scripts/log-coach-prompt.mjs set <prompt-file> "<note>"
 *   node scripts/log-coach-prompt.mjs show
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
const { LOG_COACH_PROMPT_KEY, setLogCoachPrompt } =
  await import("../src/lib/ai/log-coach-prompt.js");

const [command, file, note = ""] = process.argv.slice(2);

if (command === "set" && file) {
  const text = readFileSync(file, "utf8");
  const saved = await setLogCoachPrompt({ text, note });
  if (!existsSync(BACKUP_DIR)) mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = saved.updatedAt.replace(/[:.]/g, "-");
  writeFileSync(path.join(BACKUP_DIR, `${stamp}.txt`), text);
  writeFileSync(
    path.join(BACKUP_DIR, `${stamp}.json`),
    JSON.stringify({ note, updatedAt: saved.updatedAt }, null, 2),
  );
  console.log(
    `Set the log coach prompt (${text.length} chars), ${saved.updatedAt}`,
  );
  console.log(`Copy kept in ${BACKUP_DIR}`);
} else if (command === "show") {
  const stored = await kv.get(LOG_COACH_PROMPT_KEY);
  if (!stored) console.log("No log coach prompt set; the baseline answers.");
  else console.log(`${stored.updatedAt} ${stored.note}\n\n${stored.text}`);
} else {
  console.error(
    'Usage: node scripts/log-coach-prompt.mjs set <prompt-file> "<note>" | show',
  );
  process.exit(1);
}
