import { createHash } from "node:crypto";
import {
  invitationName,
  sessionForStorage,
} from "@/lib/analytics/journey-storage";
import { incrementWindowLua, kv } from "@/lib/kv";
import { getRequestClientIp } from "@/lib/playlists/playlist-security";
import {
  storedEventNames,
  journeyPrefix,
  journeyEvents,
  journeyId,
  maxEvents,
  devices,
  sources,
  pagePattern,
  detailPattern,
} from "@/lib/analytics/journey-schema";
import { IMPORT_SOURCES } from "@/lib/import/import-sources";

export const config = { api: { bodyParser: { sizeLimit: "64kb" } } };
const allowedSources = new Set([
  ...IMPORT_SOURCES.map((x) => x.id),
  "own-spreadsheet",
  "external",
]);
const prefix = journeyPrefix();

// Pin the first server estimate across retries, clock corrections and UTC midnight.
// Keep an in-flight session written before this change on its original key.
// Check the limit before creating an anchor. Zero cannot be a valid start.
const anchorStart = `${incrementWindowLua}
if incrementWindow(KEYS[3], 600) > 600 then return 0 end
local pinned=redis.call('GET',KEYS[1])
if pinned then return pinned end
local start=ARGV[1]
if redis.call('EXISTS',KEYS[2])==1 then start=ARGV[2] end
redis.call('SET',KEYS[1],start,'EX',2592000)
return start`;

const dayMs = 86400000;
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

// Snapshots can reach Redis out of order, especially around Google redirects.
// Increment the daily landing cohort only once for each new milestone.
const write = `
local old=redis.call('GET',KEYS[1])
local seen={}
if old then
 local prev=cjson.decode(old)
 if #prev.events>=tonumber(ARGV[2]) then return 0 end
 local aliases={}
 if not prev.schemaVersion then aliases=cjson.decode(ARGV[3]) end
 for _,e in ipairs(prev.events) do seen[aliases[e.name] or e.name]=true end
end
local row=cjson.decode(ARGV[1])
for _,e in ipairs(row.events) do
 if not seen[e.name] then
  redis.call('HINCRBY',KEYS[2],e.name,1)
  seen[e.name]=true
 end
end
redis.call('EXPIRE',KEYS[2],31536000)
redis.call('SET',KEYS[1],ARGV[1],'EX',2592000)
return 1`;

export function cleanJourney(body, now = Date.now()) {
  const { id, start, source, device, events } = body ?? {};
  if (
    typeof id !== "string" ||
    !journeyId.test(id) ||
    !Number.isSafeInteger(start) ||
    start < now - 2 * dayMs ||
    start > now + dayMs ||
    !sources.includes(source) ||
    !devices.includes(device) ||
    !Array.isArray(events) ||
    events.length > maxEvents ||
    events[0]?.name !== "page"
  )
    return null;
  const clean = [];
  for (const event of events) {
    const { name, page, ms, detail } = event ?? {};
    if (
      !journeyEvents.has(name) ||
      typeof page !== "string" ||
      !pagePattern.test(page) ||
      typeof detail !== "string" ||
      !detailPattern.test(detail) ||
      !Number.isSafeInteger(ms) ||
      ms < (clean.at(-1)?.ms ?? 0) ||
      ms > dayMs
    )
      return null;
    let category = "";
    if (["imported", "import_source"].includes(name))
      category = allowedSources.has(detail) ? detail : "external";
    if (
      /^(signin_|save_|rank_seen|rank_click|import_seen|import_click|primer|google)/.test(
        name,
      )
    )
      category = detail;
    if (
      name === "story_group" &&
      ["general", "gym", "barbell", "powerlifting"].includes(detail)
    )
      category = detail;
    clean.push({
      name: invitationName(name, category),
      page,
      ms,
      detail: category,
    });
  }
  // The newest event was generated shortly before this batch arrived.
  const lastMs = clean.at(-1).ms;
  if (Math.abs(start + lastMs - now) > dayMs) return null;
  return { id, start: now - lastMs, source, device, events: clean };
}
export default async function handler(req, res) {
  if (req.method !== "POST") return void res.status(405).end();
  if (
    req.headers["sec-fetch-site"] === "cross-site" ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return void res.status(403).end();
  const row = cleanJourney(req.body);
  if (!row) return void res.status(400).end();
  try {
    const bucket = createHash("sha256")
      .update(String(getRequestClientIp(req)))
      .digest("hex");
    const throttle = `${prefix}:limit:${bucket}`;
    const originalStart = req.body.start;
    row.start = Number(
      await kv.eval(
        anchorStart,
        [
          `${prefix}:sessionStartMs:${row.id}`,
          `${prefix}:session:${utcDay(originalStart)}:${row.id}`,
          throttle,
        ],
        [row.start, originalStart],
      ),
    );
    if (row.start === 0) return void res.status(429).end();
    const day = utcDay(row.start);
    await kv.eval(
      write,
      [`${prefix}:session:${day}:${row.id}`, `${prefix}:daily:${day}`],
      [
        JSON.stringify(sessionForStorage(row)),
        row.events.length,
        JSON.stringify(storedEventNames),
      ],
    );
  } catch {
    return void res.status(503).end();
  }
  return void res.status(204).end();
}
