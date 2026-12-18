// Browser side of playlist voting, shared by the leaderboard and the log's
// music card so both honour the same request shape and cooldown.
import { devLog } from "@/lib/processing-utils";

// Matches the server's vote throttle in /api/vote-playlist.
export const VOTE_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * Whether this browser voted on a playlist inside the cooldown.
 * @param {Object} clientVotes - The PLAYLIST_VOTES localStorage map: id -> { vote, timestamp }.
 * @param {string} id - Playlist id.
 */
export function isVoteCoolingDown(clientVotes, id) {
  const timestamp = clientVotes?.[id]?.timestamp;
  return Boolean(timestamp) && Date.now() - timestamp < VOTE_COOLDOWN_MS;
}

/**
 * Sends one vote. The server weights it from the linked sheet, hence the ssid.
 * @param {string} id - Playlist id.
 * @param {"upVote"|"downVote"} voteType
 * @param {string} [ssid] - Linked spreadsheet id, for vote weight.
 * @returns {Promise<Object>} The new total for the voted field, or { throttled: true }.
 */
export async function sendPlaylistVote(id, voteType, ssid) {
  if (voteType !== "upVote" && voteType !== "downVote") {
    throw new Error('Invalid voteType. Must be "upVote" or "downVote".');
  }

  const response = await fetch("/api/vote-playlist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, voteType, ssid }),
  });

  if (response.status === 429) return { throttled: true };

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(errorData?.message || "Failed to send vote");
  }

  const result = await response.json();
  devLog(`Vote successful: ${JSON.stringify(result)}`);
  return result;
}
