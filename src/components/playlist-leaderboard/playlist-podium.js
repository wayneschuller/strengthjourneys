// The top three share a single inline player below the podium.
import { journey } from "@/lib/analytics/journey";
import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  getPlaylistEmbed,
  PlaylistEmbed,
} from "@/components/playlist-leaderboard/playlist-embed";
import {
  RANK_STYLES,
  PlaylistActions,
} from "@/components/playlist-leaderboard/playlist-card";
import { getPlaylistPlatform } from "@/components/playlist-leaderboard/playlist-utils";
import { Crown, Music, Play, X, ExternalLink } from "lucide-react";

// Stacked in rank order on mobile; CSS reorders to silver-gold-bronze once there are
// three columns to play with.
const PODIUM_RANKS = [1, 2, 3];

const DESKTOP_ORDER = {
  1: "sm:order-2",
  2: "sm:order-1",
  3: "sm:order-3",
};

/**
 * One podium tile: big square cover art with the medal, an inline play toggle and compact voting.
 * @param {Object} props
 * @param {Object} props.playlist - The playlist being shown.
 * @param {number} props.rank - 1, 2 or 3.
 */
function PodiumTile({
  playlist,
  rank,
  isFirst,
  votes,
  handleVote,
  isAdmin,
  onSave,
  isSaved,
  isPlaying,
  onTogglePlay,
  onReport,
  isReported,
  onReviewArt,
  onEdit,
  onDelete,
  onRefresh,
}) {
  const [hasThumbnailError, setHasThumbnailError] = useState(false);
  const showThumbnail = playlist.thumbnailUrl && !hasThumbnailError;
  const embed = getPlaylistEmbed(playlist.url);
  const platform = getPlaylistPlatform(playlist.url);
  const style = RANK_STYLES[rank];
  const ArtTag = embed ? "button" : "a";
  const artProps = embed
    ? {
        type: "button",
        "aria-expanded": isPlaying,
        onClick: () => onTogglePlay(playlist.id),
        "aria-label": isPlaying
          ? `Close ${playlist.title} player`
          : `Play ${playlist.title}`,
        title: isPlaying ? "Close player" : "Play here",
      }
    : {
        href: playlist.url,
        target: "_blank",
        rel: "noopener noreferrer",
      };

  return (
    <div
      className={cn(
        "relative flex min-w-0 gap-3 sm:flex-col",
        DESKTOP_ORDER[rank],
      )}
    >
      <ArtTag
        {...artProps}
        className={cn(
          "group ring-offset-background focus-visible:ring-ring relative block aspect-square shrink-0 overflow-hidden rounded-xl ring-2 ring-offset-2 transition-transform hover:scale-[1.02] focus-visible:outline-none sm:w-full",
          "w-20 self-start min-[370px]:w-24 sm:self-center",
          // Cover art is usually about 300px, so stop growing before it goes soft.
          isFirst ? "sm:max-w-72" : "sm:max-w-60",
          style.ring,
        )}
      >
        {showThumbnail ? (
          <Image
            src={playlist.thumbnailUrl}
            alt={`${playlist.title} cover art`}
            fill
            unoptimized
            sizes="(min-width: 640px) 288px, 96px"
            className="object-cover"
            onError={() => setHasThumbnailError(true)}
          />
        ) : (
          <div className="bg-muted flex h-full w-full items-center justify-center">
            <Music className="text-muted-foreground/40 h-8 w-8" />
          </div>
        )}

        {/* Medal */}
        <span
          className={cn(
            "absolute top-1.5 left-1.5 flex h-6 items-center gap-1 rounded-full px-2 text-xs font-black shadow-sm",
            style.badge,
          )}
        >
          {isFirst && <Crown className="h-3 w-3 fill-current" />}
          {rank}
        </span>

        {/* Play affordance */}
        {embed && (
          <span
            data-playing={isPlaying}
            className="absolute right-1 bottom-1 flex items-center justify-center rounded-full bg-black/10 transition-colors group-hover:bg-black/30 data-[playing=true]:bg-black/40 sm:right-3 sm:bottom-3"
          >
            <span className="flex size-9 items-center justify-center rounded-full bg-white/95 text-black shadow-lg transition-transform group-hover:scale-110 sm:size-11">
              {isPlaying ? (
                <X className="h-5 w-5" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </span>
          </span>
        )}
      </ArtTag>

      <div className="flex min-w-0 flex-1 flex-col justify-center sm:text-center">
        <a
          href={playlist.url}
          onClick={() => journey("playlist_outbound")}
          target="_blank"
          rel="noopener noreferrer"
          className="group sm:flex sm:min-h-16 sm:flex-col sm:justify-center"
        >
          <span className="line-clamp-2 text-sm leading-snug font-semibold wrap-anywhere group-hover:underline lg:text-base">
            {playlist.title}
          </span>
          <span className="text-muted-foreground inline-flex items-center gap-1 text-xs sm:justify-center">
            {platform.name} <ExternalLink className="size-3" />
          </span>
        </a>
        <PlaylistActions
          className="-mx-2 border-0 pt-0 sm:mx-auto sm:w-full sm:max-w-56 [&_button]:shrink"
          playlist={playlist}
          votes={votes}
          handleVote={handleVote}
          isAdmin={isAdmin}
          isSaved={isSaved}
          onSave={onSave}
          onReport={onReport}
          isReported={isReported}
          onEdit={onEdit}
          onDelete={onDelete}
          onReviewArt={onReviewArt}
          onRefresh={onRefresh}
        />
      </div>
    </div>
  );
}

/**
 * The top three playlists, shown as a medal podium above the ranked list.
 * Only rendered on page one of the Top tab, where the ranking actually means something.
 * @param {Object} props
 * @param {Array} props.playlists - Exactly the first three playlists of the current sort/filter.
 * @param {string|null} props.playingId - Id of the playlist whose inline player is open, if any.
 */
export function PlaylistPodium({
  playlists,
  votes,
  handleVote,
  isAdmin,
  onSave,
  savedPlaylists,
  playingId,
  onTogglePlay,
  onReport,
  reportedPlaylists,
  onReviewArt,
  onEdit,
  onDelete,
  onRefresh,
}) {
  const prefersReducedMotion = useReducedMotion();

  if (!playlists || playlists.length < 3) return null;

  const podiumPlaying = playlists.find((playlist) => playlist.id === playingId);
  const podiumEmbed = podiumPlaying
    ? getPlaylistEmbed(podiumPlaying.url)
    : null;

  return (
    <div className="mb-1">
      <div className="mx-auto grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-[1fr_1.25fr_1fr] sm:items-end sm:gap-5">
        {PODIUM_RANKS.map((rank) => {
          const playlist = playlists[rank - 1];
          return (
            <PodiumTile
              key={playlist.id}
              playlist={playlist}
              rank={rank}
              isFirst={rank === 1}
              votes={votes}
              handleVote={handleVote}
              isAdmin={isAdmin}
              onSave={onSave}
              isSaved={savedPlaylists.includes(playlist.id)}
              isPlaying={playingId === playlist.id}
              onTogglePlay={onTogglePlay}
              onReport={onReport}
              isReported={reportedPlaylists.includes(playlist.id)}
              onReviewArt={onReviewArt}
              onEdit={onEdit}
              onDelete={onDelete}
              onRefresh={onRefresh}
            />
          );
        })}
      </div>

      <AnimatePresence initial={false}>
        {podiumPlaying && podiumEmbed && (
          <motion.div
            key={podiumPlaying.id}
            initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={
              prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }
            }
            transition={{
              duration: prefersReducedMotion ? 0 : 0.25,
              ease: "easeOut",
            }}
            className="overflow-hidden"
          >
            <div className="pt-4">
              <PlaylistEmbed embed={podiumEmbed} title={podiumPlaying.title} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
