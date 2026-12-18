import { playlistActor, trackPlaylist } from "@/lib/playlists/playlist-metrics";
import { kv } from "@/lib/kv";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { getServerSession } from "next-auth/next";
import { generate as generateShortUuid } from "short-uuid";
import {
  parseStoredPlaylist,
  validateAndProcessPlaylist,
  fetchPlaylistOembedData,
} from "@/components/playlist-leaderboard/playlist-utils";
import {
  getRequestClientIp,
  isLeaderboardAdminEmail,
  isValidPlaylistId,
  isContentFlaggedByAI,
  moderateThumbnail,
  thumbnailStatusFromVerdict,
} from "@/lib/playlists/playlist-security";
import {
  notifyPlaylistModeration,
  notifyPlaylistSubmitted,
} from "@/lib/playlists/playlist-moderation-mail";
import { RegExpMatcher, englishDataset } from "obscenity";

// Initialize obscenity matcher
const matcher = new RegExpMatcher({ ...englishDataset.build() });

// Helper function to check for profanity
function containsProfanity(text) {
  return matcher.hasMatch(text);
}

export default async function handler(req, res) {
  const session = await getServerSession(req, res, authOptions);
  const { method } = req;
  const isAdmin = isLeaderboardAdminEmail(session?.user?.email);

  const actor = playlistActor(session, isAdmin);
  switch (method) {
    case "GET":
      return res.status(400).json({ error: "Not available to the hoi polloi" });

    case "POST":
      // POST logic for creating a new playlist - any user can do
      const newPlaylist = req.body;
      const clientIp = getRequestClientIp(req);

      // IP throttle the hoi polloi
      if (!isAdmin && (await isThrottled(`playlist-create:${clientIp}`))) {
        await trackPlaylist("submission_rate_limited:" + actor);
        return res
          .status(429)
          .json({ error: "Too many requests. Please try again later." });
      }

      try {
        // Validate and process the new playlist
        const { errors, validatedPlaylist } = validateAndProcessPlaylist(
          newPlaylist,
          true,
        );

        if (errors) {
          await trackPlaylist("submission_invalid:" + actor);
          return res.status(400).json({ errors });
        }
        const oembedData = await fetchPlaylistOembedData(validatedPlaylist.url);
        const candidateThumbnail = oembedData?.thumbnailUrl || null;
        const playlistRecord = {
          ...validatedPlaylist,
          id: generateShortUuid(),
          timestamp: Date.now(),
          ...(oembedData?.title && { title: oembedData.title }),
        };

        // Check for profanity/AI-flagged content in title and description, and run the cover
        // art through image moderation at the same time.
        const combinedText = `${playlistRecord.title} ${playlistRecord.description}`;
        const [hasProfanity, isFlagged, thumbnailVerdict] = await Promise.all([
          Promise.resolve(
            containsProfanity(playlistRecord.title) ||
              containsProfanity(playlistRecord.description),
          ),
          isContentFlaggedByAI(combinedText),
          moderateThumbnail(candidateThumbnail),
        ]);

        if (hasProfanity || isFlagged) {
          await trackPlaylist("submission_rejected:" + actor);
          // Silently reject the submission without adding to the database
          console.log(
            `Content rejected for new playlist submission. ID: ${playlistRecord.id} (IP: ${clientIp}) profanity=${hasProfanity} ai=${isFlagged}`,
          );

          await notifyPlaylistModeration({
            event: "text-rejected",
            playlist: playlistRecord,
            detail: hasProfanity ? "profanity filter" : "AI moderation",
            source: "new submission",
            imageUrl: candidateThumbnail,
          });

          // Return a success response to the client to avoid tipping off bad actors
          return res.status(201).json({
            message: "Playlist added successfully",
            playlist: playlistRecord,
          });
        }

        // Art is stored either way so an admin can review it, but only "approved" art is ever
        // handed to the public page. Flagged art holds the playlist rather than binning it —
        // a false positive should cost the submitter their cover, not their submission.
        if (candidateThumbnail) {
          playlistRecord.thumbnailUrl = candidateThumbnail;
          playlistRecord.thumbnailStatus =
            thumbnailStatusFromVerdict(thumbnailVerdict);

          if (playlistRecord.thumbnailStatus !== "approved") {
            console.log(
              `Cover art withheld for playlist ${playlistRecord.id} (IP: ${clientIp}) status=${playlistRecord.thumbnailStatus} reason=${thumbnailVerdict.reason || "no verdict"}`,
            );

            await notifyPlaylistModeration({
              event:
                playlistRecord.thumbnailStatus === "rejected"
                  ? "image-rejected"
                  : "image-pending",
              playlist: playlistRecord,
              detail:
                thumbnailVerdict.reason ||
                "moderation unavailable (no key, timeout or API error)",
              source: "new submission",
              imageUrl: candidateThumbnail,
            });
          }
        }

        // Normal case - good playlist gets added to the KV store.
        await kv.hset("playlists", {
          [playlistRecord.id]: JSON.stringify({
            ...playlistRecord,
            upVotes: 0,
            downVotes: 0,
          }),
        });
        await trackPlaylist(actor, playlistRecord);
        await kv.hset(`playlists:${playlistRecord.id}`, {
          upVotes: 0,
          downVotes: 0,
        });

        await notifyPlaylistSubmitted({
          playlist: playlistRecord,
          submitter: session?.user?.email || "anonymous",
          clientIp,
        });

        res.status(201).json({
          message: "Playlist added successfully",
          playlist: {
            ...playlistRecord,
            ...(playlistRecord.thumbnailStatus !== "approved" && {
              thumbnailUrl: undefined,
            }),
            upVotes: 0,
            downVotes: 0,
          },
        });
      } catch (error) {
        console.error("Error adding new playlist:", error);
        res.status(500).json({ error: "Error adding new playlist" });
      }
      break;

    case "PUT":
      // PUT logic for editing a playlist - only for admins

      if (!isAdmin)
        return res
          .status(401)
          .json({ error: "Not authenticated - only admins can edit" });

      try {
        const rawId = typeof req.query.id === "string" ? req.query.id : null;
        if (!isValidPlaylistId(rawId)) {
          return res
            .status(400)
            .json({ error: "Invalid playlist data or missing ID" });
        }

        // Check if the playlist exists
        const existingPlaylist = parseStoredPlaylist(
          await kv.hget("playlists", rawId),
        );
        if (!existingPlaylist) {
          return res.status(404).json({ error: "Playlist not found" });
        }

        const { errors, validatedPlaylist } = validateAndProcessPlaylist(
          req.body,
          true,
        );
        if (errors) {
          return res.status(400).json({ errors });
        }

        const updatedPlaylist = {
          ...existingPlaylist,
          ...validatedPlaylist,
          id: existingPlaylist.id,
          timestamp: existingPlaylist.timestamp || Date.now(),
          upVotes: Number(existingPlaylist.upVotes) || 0,
          downVotes: Number(existingPlaylist.downVotes) || 0,
        };

        // Overwrite the playlist with the entire new object
        await kv.hset("playlists", {
          [updatedPlaylist.id]: JSON.stringify(updatedPlaylist),
        });

        res.status(200).json({
          message: "Playlist updated successfully",
          playlist: updatedPlaylist,
        });
      } catch (error) {
        console.error("Error updating playlist:", error);
        res
          .status(500)
          .json({ error: "Error updating playlist", details: error.message });
      }
      break;

    case "DELETE":
      // DELETE logic for removing a playlist - only for admins
      if (!isAdmin)
        return res
          .status(401)
          .json({ error: "Not authenticated - only admins can delete" });

      try {
        const rawId = req.query.id;
        const id = Array.isArray(rawId) ? rawId[0] : rawId;
        if (!isValidPlaylistId(id)) {
          return res
            .status(400)
            .json({ error: "Missing or invalid playlist ID" });
        }

        const existingPlaylist = await kv.hget("playlists", id);
        if (!existingPlaylist) {
          return res.status(404).json({ error: "Playlist not found" });
        }
        await kv.hdel("playlists", id);
        await kv.del(`playlists:${id}`);
        res.status(200).json({ message: "Playlist deleted successfully" });
      } catch (error) {
        console.error("Error deleting playlist:", error);
        res.status(500).json({ error: "Error deleting playlist" });
      }
      break;

    case "PATCH":
      // PATCH logic for refreshing playlist metadata (thumbnail, etc.) - admin only
      if (!isAdmin)
        return res
          .status(401)
          .json({ error: "Not authenticated - only admins can refresh" });

      try {
        const rawId = typeof req.query.id === "string" ? req.query.id : null;
        if (!isValidPlaylistId(rawId)) {
          return res
            .status(400)
            .json({ error: "Missing or invalid playlist ID" });
        }

        const existingPlaylist = parseStoredPlaylist(
          await kv.hget("playlists", rawId),
        );
        if (!existingPlaylist) {
          return res.status(404).json({ error: "Playlist not found" });
        }

        const oembedData = await fetchPlaylistOembedData(existingPlaylist.url);
        const refreshedThumbnail = oembedData?.thumbnailUrl || null;

        // Cover art on the source platform is editable after submission, so a refresh has to
        // re-moderate rather than trust the earlier verdict. Art that changed goes back through
        // review; art that is byte-for-byte the same URL keeps an admin's earlier approval.
        const isSameArt =
          refreshedThumbnail &&
          refreshedThumbnail === existingPlaylist.thumbnailUrl;
        const keepsAdminApproval =
          isSameArt && existingPlaylist.thumbnailStatus === "approved";

        const refreshVerdict = keepsAdminApproval
          ? { flagged: false, checked: true, reason: null }
          : await moderateThumbnail(refreshedThumbnail, "refresh");

        const refreshedPlaylist = {
          ...existingPlaylist,
          ...(oembedData?.title && { title: oembedData.title }),
        };

        delete refreshedPlaylist.thumbnailUrl;
        delete refreshedPlaylist.thumbnailStatus;

        if (refreshedThumbnail) {
          refreshedPlaylist.thumbnailUrl = refreshedThumbnail;
          refreshedPlaylist.thumbnailStatus =
            thumbnailStatusFromVerdict(refreshVerdict);

          if (refreshedPlaylist.thumbnailStatus !== "approved") {
            console.log(
              `Cover art withheld on refresh for playlist ${rawId} status=${refreshedPlaylist.thumbnailStatus} reason=${refreshVerdict.reason || "no verdict"}`,
            );

            await notifyPlaylistModeration({
              event:
                refreshedPlaylist.thumbnailStatus === "rejected"
                  ? "image-rejected"
                  : "image-pending",
              playlist: refreshedPlaylist,
              detail:
                refreshVerdict.reason ||
                "moderation unavailable (no key, timeout or API error)",
              source: "metadata refresh",
              imageUrl: refreshedThumbnail,
            });
          }
        }

        await kv.hset("playlists", {
          [rawId]: JSON.stringify(refreshedPlaylist),
        });

        try {
          await res.revalidate("/gym-playlist-leaderboard");
        } catch (revalError) {
          console.error(
            "Revalidation after metadata refresh failed:",
            revalError,
          );
        }

        res.status(200).json({
          message: "Playlist metadata refreshed",
          playlist: refreshedPlaylist,
        });
      } catch (error) {
        console.error("Error refreshing playlist metadata:", error);
        res.status(500).json({ error: "Error refreshing playlist metadata" });
      }
      break;

    default:
      res.setHeader("Allow", ["GET", "POST", "PUT", "PATCH", "DELETE"]);
      res.status(405).end(`Method ${method} Not Allowed`);
  }
}

const THROTTLE_TIME = 10 * 60 * 1000; // 10 minutes in milliseconds

async function isThrottled(subject) {
  const result = await kv.set(`throttle:${subject}`, Date.now(), {
    ex: Math.floor(THROTTLE_TIME / 1000),
    nx: true,
  });
  return result === null;
}
