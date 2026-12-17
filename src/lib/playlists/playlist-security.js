import { trackPlaylist } from "@/lib/playlists/playlist-metrics";
import { getVoteWeightFromMetrics } from "@/lib/rewards/vote-weight";
import { getVerifiedTrainingMetrics } from "@/lib/rewards/server-metrics";

const LEADERBOARD_ADMIN_ENV = "STRENGTH_JOURNEYS_LEADERBOARD_ADMINS";

export function getLeaderboardAdminEmails() {
  return (process.env[LEADERBOARD_ADMIN_ENV] || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isLeaderboardAdminEmail(email) {
  const normalizedEmail = email?.trim().toLowerCase();
  if (!normalizedEmail) return false;
  return getLeaderboardAdminEmails().includes(normalizedEmail);
}

export function getRequestClientIp(req) {
  const forwardedFor = req.headers["x-forwarded-for"];
  if (Array.isArray(forwardedFor)) {
    return (
      forwardedFor[0]?.split(",")[0]?.trim() ||
      req.socket.remoteAddress ||
      "unknown"
    );
  }

  if (typeof forwardedFor === "string" && forwardedFor.length > 0) {
    return forwardedFor.split(",")[0].trim();
  }

  return req.socket.remoteAddress || "unknown";
}

/**
 * Resolves the caller's vote weight from server-verified training history.
 *
 * This used to score how long ago someone linked a sheet, which rewarded holding an account
 * rather than doing the work. It now rides the same ladder as the unlockable themes, so one
 * body of logged training drives both: see lib/rewards/vote-weight.js.
 *
 * @param {Object|null} session - next-auth session for the voter.
 * @param {string} [ssid] - Spreadsheet id from the client, used only when KV has none.
 * @returns {Promise<Object>} Weight descriptor from getVoteWeightFromMetrics().
 */
export async function getVoteWeightInfo(session, ssid) {
  const email = session?.user?.email;
  if (!email) return getVoteWeightFromMetrics(null, false);

  try {
    const metrics = await getVerifiedTrainingMetrics({ session, ssid });
    return getVoteWeightFromMetrics(metrics, true);
  } catch {
    // Fail to the signed-in floor rather than denying someone their vote.
    return getVoteWeightFromMetrics(null, true);
  }
}

export function isValidPlaylistId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(id);
}

// The omni model is the one that accepts images as well as text. Both checks go through it so
// there is a single moderation path to reason about.
const MODERATION_MODEL = "omni-moderation-latest";

// The classifier's own `flagged` threshold is tuned for unambiguous violations. Cover art trends
// "suggestive" long before it trips that, so images get a tighter bar on the sexual categories.
//
// Calibrated 2026-08-27 against the live library and reference imagery. The model scores intent
// rather than skin, which leaves a lot of room under the bar:
//   0.0002 - 0.019  every cover currently in the KV store (highest: "Powerlifting Rage Music")
//   0.010           a bodybuilding photo, the realistic false-positive risk for a gym site
//   0.0008          an encyclopedic bikini photo
//   0.289           a pole dancing photo, which OpenAI's own `flagged` still returns false for
//
// 0.1 sits five times above anything real in the library and still catches the suggestive band
// the built-in threshold waves through. False positives are cheap now that flagged art is held
// for review rather than discarded: it costs one approve click and an email.
const SUGGESTIVE_SCORE_LIMIT = 0.1;

/**
 * Single call into OpenAI's moderation endpoint.
 * @param {Array} input - Moderation input array (text and/or image_url parts).
 * @returns {Promise<Object|null>} The first result object, or null when the check could not be completed.
 */
async function callModeration(input, source) {
  const field =
    "openai_moderation:" +
    source +
    ":" +
    (input[0].type === "text" ? "text" : "image") +
    ":";
  if (!process.env.OPENAI_API_KEY) {
    await trackPlaylist(field + "skipped_no_key");
    return null;
  }
  const result = await requestModeration(input);
  await trackPlaylist(
    field +
      (typeof result?.flagged !== "boolean"
        ? "error"
        : result.flagged
          ? "flagged"
          : "clear"),
  );
  return result;
}
async function requestModeration(input) {
  const apiKey = process.env.OPENAI_API_KEY;

  try {
    const res = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model: MODERATION_MODEL, input }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.error("Moderation request failed with status", res.status);
      return null;
    }

    const data = await res.json();
    return data.results?.[0] || null;
  } catch (error) {
    console.error("Moderation request errored:", error.message);
    return null;
  }
}

/**
 * Checks text against OpenAI's moderation endpoint.
 * Returns true if the content is flagged, false if clean.
 * Fails open (returns false) if the API call fails, so a flaky network
 * doesn't silently block legitimate submissions.
 */
export async function isContentFlaggedByAI(text) {
  const result = await callModeration([{ type: "text", text }], "submission");
  return result?.flagged === true;
}

/**
 * Maps a moderation verdict onto the stored thumbnail status.
 *   approved - checked and clean, safe to serve publicly
 *   rejected - the classifier objected; held for an admin to overturn
 *   pending  - no verdict available; withheld until a human looks
 * @param {{flagged: boolean, checked: boolean}} verdict - Result from moderateThumbnail().
 * @returns {"approved"|"rejected"|"pending"}
 */
export function thumbnailStatusFromVerdict(verdict) {
  if (verdict.flagged) return "rejected";
  return verdict.checked ? "approved" : "pending";
}

/**
 * Checks a playlist thumbnail against OpenAI's image moderation.
 *
 * Unlike the text check this fails CLOSED: if we can't get a verdict we report the image as
 * unchecked and the caller drops the thumbnail rather than publishing an image nobody has looked
 * at. The playlist itself still goes live, just with the music-note placeholder.
 *
 * @param {string|null} imageUrl - Thumbnail URL returned by oEmbed.
 * @returns {Promise<{flagged: boolean, checked: boolean, reason: string|null}>}
 */
export async function moderateThumbnail(imageUrl, source = "submission") {
  if (!imageUrl) return { flagged: false, checked: true, reason: null };

  const result = await callModeration(
    [{ type: "image_url", image_url: { url: imageUrl } }],
    source,
  );

  if (!result) return { flagged: false, checked: false, reason: null };

  if (result.flagged === true) {
    const reason =
      Object.entries(result.categories || {})
        .filter(([, isFlagged]) => isFlagged)
        .map(([category]) => category)
        .join(", ") || "flagged";
    return { flagged: true, checked: true, reason };
  }

  const scores = result.category_scores || {};
  const suggestiveScore = Math.max(
    scores.sexual || 0,
    scores["sexual/minors"] || 0,
  );

  if (suggestiveScore > SUGGESTIVE_SCORE_LIMIT) {
    return {
      flagged: true,
      checked: true,
      reason: `suggestive (sexual score ${suggestiveScore.toFixed(2)})`,
    };
  }

  return { flagged: false, checked: true, reason: null };
}
