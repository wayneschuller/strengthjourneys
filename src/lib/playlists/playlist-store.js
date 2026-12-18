/**
 * Reads the gym playlist leaderboard out of KV.
 *
 * SERVER ONLY: import this from API routes or getStaticProps, never from a
 * component. It imports the KV client, and the bundler ships that to the
 * browser for any page or component that imports the file, where `new Redis()`
 * runs with no credentials and warns in the console. fetchPlaylists lived in
 * components/playlist-leaderboard/playlist-utils.js until Oct 2026, and
 * because the leaderboard components import that file for its constants and
 * URL helpers, the page shipped Upstash and a buffer polyfill (~34 KB gzipped).
 * Next drops this import from the page's browser code because only
 * getStaticProps uses it.
 */

import { kv } from "@/lib/kv";
import {
  getPlaylistPlatform,
  parseStoredPlaylist,
} from "@/components/playlist-leaderboard/playlist-utils";

// Fetch playlists and merge in separate vote data along the way.
// Abstracted to use in both api route and also in ISR getStaticProps build step
export async function fetchPlaylists() {
  try {
    // The SDK excludes HGETALL from automatic pipelining.
    const [playlists, reportCounts] = await kv
      .pipeline()
      .hgetall("playlists")
      .hgetall("playlist-reports")
      .exec();

    const playlistsWithVotes = await Promise.all(
      Object.entries(playlists ?? {}).map(async ([id, storedPlaylist]) => {
        const playlist = parseStoredPlaylist(storedPlaylist);
        const votes = await kv.hmget(`playlists:${id}`, "upVotes", "downVotes");
        const upVotes = parseInt(votes?.upVotes) || 0;
        const downVotes = parseInt(votes?.downVotes) || 0;

        // Cover art only reaches the public page once it is approved. Records written before
        // image moderation existed have no status and stay grandfathered in — the admin
        // banner's sweep is how those get a real verdict.
        const thumbnailStatus = playlist.thumbnailUrl
          ? playlist.thumbnailStatus || "legacy"
          : null;
        const isArtPublic =
          thumbnailStatus === "approved" || thumbnailStatus === "legacy";

        return {
          ...playlist,
          thumbnailUrl: isArtPublic ? playlist.thumbnailUrl : null,
          thumbnailStatus,
          upVotes: upVotes,
          downVotes: downVotes,
          reportCount: parseInt(reportCounts?.[id]) || 0,
        };
      }),
    );

    return playlistsWithVotes;
  } catch (error) {
    console.error("Error fetching playlist(s):", error);
    throw new Error("Error fetching playlist(s)");
  }
}

const PICKS_CACHE_MS = 10 * 60 * 1000;
let picksCache = null;

/**
 * The top-voted playlists, trimmed to what the log's music card shows. Never throws: the log
 * must build and render even when KV is down, so a failure returns an empty list.
 * Cached per server instance for ten minutes, mainly so `next dev`, which runs
 * getStaticProps on every request, doesn't spend ~30 KV commands per reload.
 * @param {number} [limit=6]
 * @returns {Promise<Array<{id: string, title: string, url: string, thumbnailUrl: string|null, platform: string, upVotes: number, downVotes: number}>>}
 */
export async function fetchTopPlaylistPicks(limit = 6) {
  if (picksCache && Date.now() - picksCache.at < PICKS_CACHE_MS) {
    return picksCache.picks;
  }
  try {
    const playlists = await fetchPlaylists();
    const picks = playlists
      .filter(
        (playlist) =>
          playlist.url &&
          playlist.linkStatus !== "broken" &&
          !playlist.reportCount,
      )
      .sort((a, b) => b.upVotes - b.downVotes - (a.upVotes - a.downVotes))
      .slice(0, limit)
      .map((playlist) => ({
        id: playlist.id,
        title: playlist.title,
        url: playlist.url,
        thumbnailUrl: playlist.thumbnailUrl ?? null,
        platform: getPlaylistPlatform(playlist.url).name,
        upVotes: playlist.upVotes,
        downVotes: playlist.downVotes,
      }));
    picksCache = { at: Date.now(), picks };
    return picks;
  } catch (error) {
    console.error("Error fetching playlist picks:", error);
    return [];
  }
}
