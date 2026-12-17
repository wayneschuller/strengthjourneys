import assert from "node:assert/strict";
import "./source-loader.mjs";

process.env.KV_REST_API_URL = "https://offline.invalid";
process.env.KV_REST_API_TOKEN = "offline";
process.env.VERCEL_ENV = "preview";
process.env.FEEDBACK_EMAIL_TO = "owner@example.org";

const { playlistActor, trackPlaylist } =
  await import("@/lib/playlists/playlist-metrics");
const writes = [];
let moderationReply = {};
globalThis.fetch = async (url, options) => {
  if (String(url).includes("api.openai.com"))
    return Response.json(moderationReply);
  const payload = JSON.parse(options.body);
  const batch = Array.isArray(payload[0]);
  const [command, key, field, value] = batch ? payload[0] : payload;
  writes.push(
    command.toLowerCase() === "hset"
      ? [key, { [field]: JSON.parse(value) }]
      : [key, field, value],
  );
  return Response.json(batch ? [{ result: 1 }] : { result: 1 });
};
const session = (email) => ({ user: { email } });
assert.equal(playlistActor(session("OWNER@example.org"), true), "owner");
assert.equal(playlistActor(session("staff@example.org"), true), "admin");
assert.equal(playlistActor(session("other@example.org"), false), "signed_in");
assert.equal(playlistActor(null, false), "anonymous");
const timestamp = Date.parse("2026-07-01T00:00:00Z");
await trackPlaylist("signed_in", { id: "example", timestamp, url: "private" });
assert.deepEqual(writes.pop(), [
  "sj:metrics:playlists:dev:daily:2026-07-01",
  {
    "published_playlist:example": {
      submittedAtUtc: new Date(timestamp).toISOString(),
      submitterType: "signed_in",
    },
  },
]);
const { moderateThumbnail, isContentFlaggedByAI } =
  await import("@/lib/playlists/playlist-security");
delete process.env.OPENAI_API_KEY;
const image = "https://example.org/cover";
assert.equal((await moderateThumbnail(image, "preview")).checked, false);
assert.equal(writes.pop()[1], "openai_moderation:preview:image:skipped_no_key");
process.env.OPENAI_API_KEY = "offline";
moderationReply = {
  results: [{ flagged: false, category_scores: { sexual: 0.2 } }],
};
assert.equal((await moderateThumbnail(image, "scheduled_sweep")).flagged, true);
assert.equal(writes.pop()[1], "openai_moderation:scheduled_sweep:image:clear");
moderationReply = { results: [{ flagged: true }] };
assert.equal(await isContentFlaggedByAI("test"), true);
assert.equal(writes.pop()[1], "openai_moderation:submission:text:flagged");
moderationReply = {};
assert.equal((await moderateThumbnail(image, "admin_review")).checked, false);
assert.equal(writes.pop()[1], "openai_moderation:admin_review:image:error");
console.log("Playlist metrics checks passed.");
