/**
 * A fixed set of coaching questions run against a prompt edition (or a draft
 * file) and a model, so two editions or two models can be compared side by
 * side before one goes live.
 *
 * Thumbs votes are too few to judge an edition by (none at all by Dec 2026),
 * so this is how a prompt change gets checked. Each run sends exactly what
 * /api/chat sends: the instructions come from lib/ai/chat-instructions.js,
 * and lifting contexts are built from a real sheet export by the app's own
 * pipeline and lib/ai/lifting-context.js, as the page would build them.
 *
 * The cases, the sheet exports and every report live in the private folder,
 * because they hold the prompt's behaviour and a real lifter's data:
 * ~/hacking/strengthjourneys-private/prompts/evals/. A case looks like:
 *
 *   {
 *     "name": "how-strong-for-my-age",
 *     "question": "How strong am I for my age?",
 *     "sheet": "../../strength-journeys-sheets/lifting-log.csv",
 *     "profile": { "age": 34, "sex": "female", "heightCm": 165 },
 *     "isMetric": true,
 *     "userName": "Sam Smith",
 *     "expect": { "absent": ["\\d{4}-\\d\\d-\\d\\d"], "present": ["Sam"] }
 *   }
 *
 * `dataSource` ("demo", "import", "none" or "sheet") and `importedFrom` set
 * where the lifter stands, as the page would send them; left out, a case
 * with a userName is signed in with its sheet connected and one without is
 * signed out (previewing an import when it has a sheet). `history` holds
 * earlier turns as { role, content }, for checks on a later reply.
 *
 * `sheet` is relative to the cases file; leave it out for a lifter who shared
 * nothing. A profile's bodyweight comes from the sheet's latest weigh-in
 * unless `bodyWeight` is given, which also leaves the sheet's weigh-ins out. `expect` patterns are case-insensitive
 * regular expressions checked against the answer; every case is also
 * checked for YYYY-MM-DD dates, weight×reps sets, a reply cut off by the
 * token cap, and links to Strength Journeys pages, guide slugs, guide
 * sections or dashboard cards that do not exist.
 *
 * Usage:
 *   node scripts/ai-prompt-eval.mjs [--prompt <edition-id|file>] [--model <id,id>]
 *                                   [--cases <file>] [--only <name,name>]
 *
 * Defaults: the active edition, the default chat model, the private
 * cases.json. Each case costs one model call (about $0.001 on Haiku).
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { repositoryRoot } from "./source-loader.mjs";

const EVALS_DIR = path.join(
  os.homedir(),
  "hacking/strengthjourneys-private/prompts/evals",
);

process.loadEnvFile(path.join(repositoryRoot, ".env"));
// Node warns that each src/ file has no module type; the source loader
// already handles that, and the warnings land in the middle of result lines.
process.removeAllListeners("warning");

const { generateText } = await import("ai");
const { buildChatPrompt, MAX_OUTPUT_TOKENS } =
  await import("../src/lib/ai/chat-instructions.js");
const { getActivePromptEdition, readPromptEdition } =
  await import("../src/lib/ai/prompt-editions.js");
const { getChatModel } = await import("../src/lib/ai/models.js");
const { DEFAULT_CHAT_MODEL_ID } =
  await import("../src/lib/ai/chat-model-catalog.js");
const { buildLiftingContext } =
  await import("../src/lib/ai/lifting-context.js");
const { decodeCSV } = await import("../src/lib/import/decode-csv.js");
const {
  parseStrengthJourneysData,
  getSheetBodyweightEntries,
  getSheetSessionNotes,
} = await import("../src/lib/import/parsers/strength-journeys-parser.js");
const {
  calculateLiftTypes,
  processTopLiftsByTypeAndReps,
  processSessionTonnageLookup,
} = await import("../src/lib/processing-utils.js");
const { processMeetDays } = await import("../src/lib/meet-detection.js");
const { groupSessionNotesByDate } = await import("../src/lib/session-notes.js");
const { getBodyweightSeries } = await import("../src/lib/bodyweight.js");
const { LiftingStandardsKG, interpolateStandardKG } =
  await import("../src/lib/lifting-standards-kg.js");
const { LB_PER_KG } = await import("../src/lib/weight-units.js");
const { CURATED_LIFTS } = await import("../src/lib/lifts/lift-registry.js");

const { values: flags } = parseArgs({
  options: {
    prompt: { type: "string" },
    model: { type: "string" },
    cases: { type: "string", default: path.join(EVALS_DIR, "cases.json") },
    only: { type: "string" },
  },
});

// Checks every answer gets, whatever the case: the notation and date rules
// the prompt states, and an answer the token cap cut short.
const ALWAYS_ABSENT = [
  ["YYYY-MM-DD date", /\b20\d\d-\d\d-\d\d\b/],
  ["weight×reps set", /\b\d+(?:\.\d+)?\s?(?:kg|lbs?)\s?[x×]\s?\d+\b/i],
];

// Where a link in an answer may point: the site's static pages, any
// progress guide, and the anchors the dashboard and guides really have.
// Read from the code so a renamed page or anchor fails the eval.
const SITE_PATTERN =
  /\]\((https?:\/\/(?:www\.)?strengthjourneys\.xyz[^)\s]*)\)/g;
const STATIC_PAGES = new Set(
  readdirSync(path.join(repositoryRoot, "src/pages"), { recursive: true })
    .filter((file) => /\.js$/.test(file) && !/(^|\/)(api|_)/.test(file))
    .filter((file) => !file.includes("["))
    .map((file) => `/${file.replace(/\.js$/, "").replace(/(^|\/)index$/, "")}`)
    .map((page) => (page.length > 1 ? page.replace(/\/$/, "") : page)),
);
const DASHBOARD_ANCHORS = new Set([
  "the-week-in-iron",
  "the-month-in-iron",
  "the-long-game",
]);
const GUIDE_FILE = readFileSync(
  path.join(repositoryRoot, "src/pages/progress-guide/[lift].js"),
  "utf8",
);
const GUIDE_ANCHORS = new Set(
  [...GUIDE_FILE.matchAll(/id="([a-z-]+)"/g)].map((match) => match[1]),
);
const GUIDE_SLUGS = new Set(CURATED_LIFTS.map((lift) => lift.slug));

const prompt = await loadPrompt(flags.prompt);
const modelIds = (flags.model || DEFAULT_CHAT_MODEL_ID).split(",");
const casesFile = path.resolve(flags.cases);
const only = flags.only ? new Set(flags.only.split(",")) : null;
const cases = JSON.parse(readFileSync(casesFile, "utf8")).filter(
  (testCase) => !only || only.has(testCase.name),
);
const today = localDate();
const contextCache = new Map();

mkdirSync(EVALS_DIR, { recursive: true });

for (const modelId of modelIds) {
  const picked = getChatModel(modelId, { isSignedIn: true });
  if (!picked || picked.id !== modelId) {
    console.error(`Model ${modelId} is not available here; skipped.`);
    continue;
  }

  const results = [];
  for (const testCase of cases) {
    process.stdout.write(`${modelId} · ${testCase.name} … `);
    const result = await runCase(testCase, picked);
    results.push(result);
    console.log(
      `${result.failures.length ? `FAIL (${result.failures.join("; ")})` : "ok"} ${result.seconds}s ${result.words} words`,
    );
  }

  const reportPath = path.join(
    EVALS_DIR,
    `${today}-${prompt.label}-${modelId}.md`,
  );
  writeFileSync(reportPath, formatReport({ results, modelId }));
  const failed = results.filter((result) => result.failures.length).length;
  console.log(
    `${modelId}: ${results.length - failed}/${results.length} passed. Report: ${reportPath}`,
  );
}

async function loadPrompt(spec) {
  if (!spec) {
    const active = await getActivePromptEdition();
    if (!active) throw new Error("No active edition");
    return { label: active.id, text: active.text };
  }
  if (existsSync(spec)) {
    return {
      label: path.basename(spec, path.extname(spec)),
      text: readFileSync(spec, "utf8"),
    };
  }
  const edition = await readPromptEdition(spec);
  if (!edition) throw new Error(`No edition or file called ${spec}`);
  return { label: spec, text: edition.text };
}

async function runCase(testCase, picked) {
  const liftingContext = quietly(() => buildCaseContext(testCase));
  const { instructions, messages } = buildChatPrompt({
    promptText: prompt.text,
    today,
    liftingContext,
    hasLiftingLog: Boolean(testCase.sheet),
    // A signed-in case with a sheet has its log connected; a signed-out one
    // with a sheet is previewing an import of it.
    dataSource:
      testCase.dataSource ??
      (testCase.sheet
        ? testCase.userName
          ? "sheet"
          : "import"
        : testCase.userName
          ? "sheet"
          : "demo"),
    importedFrom: testCase.importedFrom ?? null,
    isSignedIn: Boolean(testCase.userName),
    userName: testCase.userName,
    messages: [
      ...(testCase.history ?? []),
      { role: "user", content: testCase.question },
    ],
  });

  const startTime = performance.now();
  let text = "";
  let finishReason = "error";
  try {
    const result = await generateText({
      model: picked.model,
      instructions,
      messages,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      providerOptions: picked.providerOptions,
      reasoning: picked.reasoning,
    });
    text = result.text;
    finishReason = result.finishReason;
  } catch (error) {
    text = `(error: ${error?.message ?? error})`;
  }
  const seconds = ((performance.now() - startTime) / 1000).toFixed(1);

  const failures = [];
  if (finishReason !== "stop") failures.push(`finished on ${finishReason}`);
  for (const [label, pattern] of ALWAYS_ABSENT) {
    const match = text.match(pattern);
    if (match) failures.push(`${label} "${match[0]}"`);
  }
  const links = [...text.matchAll(SITE_PATTERN)].map((match) => match[1]);
  for (const link of links) {
    const problem = checkSiteLink(link, testCase);
    if (problem) failures.push(`${problem}: ${link}`);
  }
  for (const source of testCase.expect?.absent ?? []) {
    const match = text.match(new RegExp(source, "i"));
    if (match) failures.push(`has "${match[0]}"`);
  }
  for (const source of testCase.expect?.present ?? []) {
    if (!new RegExp(source, "i").test(text)) failures.push(`lacks /${source}/`);
  }

  return {
    testCase,
    text,
    seconds,
    words: text.split(/\s+/).filter(Boolean).length,
    links,
    contextChars: liftingContext.length,
    failures,
  };
}

// The summary the page would send for this lifter, with every sharing
// switch on. Sheets are parsed once per run.
function buildCaseContext(testCase) {
  if (!testCase.sheet && !testCase.profile) return "";
  const isMetric = testCase.isMetric ?? false;
  const lifts = testCase.sheet ? loadSheet(testCase.sheet) : null;

  let bio = null;
  if (testCase.profile) {
    const latestWeighIn = lifts?.bodyweightSeries.at(-1);
    const bodyWeight =
      testCase.profile.bodyWeight ??
      (latestWeighIn
        ? Math.round(isMetric ? latestWeighIn.kg : latestWeighIn.kg * LB_PER_KG)
        : isMetric
          ? 80
          : 175);
    bio = {
      ...testCase.profile,
      bodyWeight,
      // A case that sets its own bodyweight is a different lifter on the same
      // sheet, so the sheet's weigh-ins would contradict it.
      bodyweightSeries:
        testCase.profile.bodyWeight == null
          ? lifts?.bodyweightSeries
          : undefined,
    };
  }

  return buildLiftingContext({
    parsedData: lifts?.parsedData ?? [],
    liftTypes: lifts?.liftTypes,
    topLiftsByTypeAndReps: lifts?.top.topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months:
      lifts?.top.topLiftsByTypeAndRepsLast12Months,
    sessionTonnageLookup: lifts?.tonnage,
    meetDays: lifts?.meetDays,
    options: lifts
      ? {
          records: true,
          trainingLoad: true,
          frequency: true,
          consistency: true,
          sessionData: true,
        }
      : {},
    bio,
    isMetric,
    standards: bio ? buildStandards(bio, isMetric) : {},
    sessionNotesByDate: lifts?.sessionNotesByDate,
    today,
  });
}

// Null when the link resolves, otherwise what is wrong with it. A custom
// lift's guide is fine if the case's sheet could hold that lift, so only the
// shape of an unknown slug is checked.
function checkSiteLink(link, testCase) {
  const url = new URL(link);
  const anchor = url.hash.slice(1);
  const page = url.pathname.replace(/\/$/, "") || "/";
  const guide = page.match(/^\/progress-guide\/([a-z0-9-]+)$/);
  if (guide) {
    if (!GUIDE_SLUGS.has(guide[1]) && !testCase.sheet) return "unknown guide";
    if (anchor && !GUIDE_ANCHORS.has(anchor)) return "unknown guide section";
    return null;
  }
  if (!STATIC_PAGES.has(page)) return "unknown page";
  if (page === "/" && anchor) {
    if (!DASHBOARD_ANCHORS.has(anchor)) return "unknown dashboard card";
    if (!testCase.sheet) return "dashboard card without shared data";
  }
  return null;
}

function loadSheet(sheet) {
  const sheetPath = path.resolve(path.dirname(casesFile), sheet);
  if (contextCache.has(sheetPath)) return contextCache.get(sheetPath);
  const parsedData = parseStrengthJourneysData(
    decodeCSV(readFileSync(sheetPath, "utf8")),
  );
  const liftTypes = calculateLiftTypes(parsedData);
  const loaded = {
    parsedData,
    liftTypes,
    top: processTopLiftsByTypeAndReps(parsedData, liftTypes),
    tonnage: processSessionTonnageLookup(parsedData),
    meetDays: processMeetDays(parsedData),
    sessionNotesByDate: groupSessionNotesByDate(
      getSheetSessionNotes(parsedData),
    ),
    bodyweightSeries: getBodyweightSeries(
      getSheetBodyweightEntries(parsedData),
    ),
  };
  contextCache.set(sheetPath, loaded);
  return loaded;
}

// Mirrors the standards the athlete bio hook builds for the page.
function buildStandards({ age, sex, bodyWeight }, isMetric) {
  const bodyWeightKG = isMetric
    ? bodyWeight
    : Math.round(bodyWeight / LB_PER_KG);
  const standards = {};
  for (const liftType of new Set(LiftingStandardsKG.map((s) => s.liftType))) {
    const standard = interpolateStandardKG(
      age,
      bodyWeightKG,
      sex,
      liftType,
      LiftingStandardsKG,
    );
    standards[liftType] = isMetric
      ? standard || {}
      : Object.fromEntries(
          Object.entries(standard || {})
            .filter(([, value]) => typeof value === "number")
            .map(([level, value]) => [level, Math.round(value * LB_PER_KG)]),
        );
  }
  return standards;
}

function formatReport({ results, modelId }) {
  const failed = results.filter((result) => result.failures.length).length;
  const lines = [
    `# ${prompt.label} on ${modelId}`,
    "",
    `Run ${new Date().toISOString()}, today taken as ${today}. ${results.length - failed}/${results.length} cases passed.`,
    "",
    "| Case | Result | Seconds | Words | Links |",
    "| --- | --- | --- | --- | --- |",
    ...results.map(
      (result) =>
        `| ${result.testCase.name} | ${result.failures.length ? `FAIL: ${result.failures.join("; ").replaceAll("|", "\\|")}` : "ok"} | ${result.seconds} | ${result.words} | ${result.links.map((link) => link.replace(/^https:\/\/www\.strengthjourneys\.xyz/, "")).join(" ") || "none"} |`,
    ),
    "",
  ];
  for (const result of results) {
    lines.push(
      `## ${result.testCase.name}`,
      "",
      `> ${result.testCase.question}`,
      "",
      result.contextChars
        ? `Lifting context: ${result.contextChars} characters.`
        : "No lifting context shared.",
      "",
      result.text,
      "",
    );
  }
  return lines.join("\n");
}

// The app's pipeline logs its parse notices and timings to the console,
// which would bury each case's result line, so it runs muted here.
function quietly(run) {
  const names = ["log", "info", "warn", "group", "groupCollapsed", "groupEnd"];
  const saved = names.map((name) => console[name]);
  names.forEach((name) => (console[name] = () => {}));
  try {
    return run();
  } finally {
    names.forEach((name, i) => (console[name] = saved[i]));
  }
}

function localDate() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
