// Playlist details and shared controls for the ranked list and podium.
import { journey } from "@/lib/analytics/journey";
import { useState } from "react";
import Image from "next/image";
import { PlaylistAdminMenu } from "@/components/playlist-leaderboard/playlist-admin";
import { getPlaylistPlatform } from "@/components/playlist-leaderboard/playlist-utils";
import {
  getPlaylistEmbed,
  PlaylistEmbed,
} from "@/components/playlist-leaderboard/playlist-embed";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowBigUp,
  ArrowBigDown,
  Music,
  ExternalLink,
  Heart,
  Play,
  X,
  Flag,
  Unlink,
} from "lucide-react";

// Medal treatment for the top three. Deliberately literal colours rather than theme tokens —
// gold/silver/bronze need to read the same in every one of the app's themes.
export const RANK_STYLES = {
  1: {
    text: "text-amber-400",
    ring: "ring-amber-400/70",
    badge: "bg-amber-400 text-black",
    label: "Gold",
  },
  2: {
    text: "text-slate-300",
    ring: "ring-slate-300/70",
    badge: "bg-slate-300 text-black",
    label: "Silver",
  },
  3: {
    text: "text-amber-700",
    ring: "ring-amber-700/70",
    badge: "bg-amber-700 text-white",
    label: "Bronze",
  },
};

export function scoreColor(score) {
  if (score > 0) return "text-foreground";
  if (score < 0) return "text-destructive";
  return "text-muted-foreground";
}

/**
 * Blurred artwork bloom sitting behind a card or tile. Purely decorative — it gives each
 * playlist a colour identity borrowed from its own cover art.
 * @param {Object} props
 * @param {string} props.src - Thumbnail URL to blur.
 */
export function ArtworkBloom({ src, className }) {
  if (!src) return null;

  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 -z-10", className)}
    >
      <Image
        src={src}
        alt=""
        fill
        unoptimized
        sizes="600px"
        className="scale-125 object-cover opacity-20 blur-2xl saturate-150 dark:opacity-30"
      />
      <div className="from-card/50 via-card/70 to-card/85 absolute inset-0 bg-gradient-to-r" />
    </div>
  );
}

/**
 * A single up/down vote arrow. Hoisted out of PlaylistCard so it isn't redeclared each render.
 * @param {Object} props
 * @param {string} props.title - Identifies the playlist to screen readers.
 * @param {boolean} props.isUpvote - Renders the up arrow when true, the down arrow when false.
 * @param {boolean} props.isUserVote - Highlights the arrow the visitor already pressed.
 * @param {boolean} props.inTimeout - Disables the button during the ten minute vote cooldown.
 */
function VoteButton({
  title,
  isUpvote = true,
  isUserVote,
  inTimeout,
  onClick,
  className,
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      disabled={inTimeout}
      onClick={onClick}
      aria-label={`${isUpvote ? "Upvote" : "Downvote"} ${title}`}
      title={isUpvote ? "Love this!" : "Doesn't vibe"}
      className={cn(
        "transition-all",
        isUserVote && "bg-primary/20 hover:bg-primary/30",
        inTimeout && "opacity-50",
        className,
      )}
    >
      {isUpvote ? (
        <ArrowBigUp className="h-6 w-6" />
      ) : (
        <ArrowBigDown className="h-6 w-6" />
      )}
    </Button>
  );
}

export function PlaylistCard({
  playlist,
  votes,
  handleVote,
  isAdmin,
  onDelete,
  onEdit,
  onRefresh,
  onSave,
  isSaved,
  rank,
  isPlaying,
  onTogglePlay,
  onReport,
  isReported,
  onReviewArt,
  className,
}) {
  const platform = getPlaylistPlatform(playlist.url);
  const [failedLogo, setFailedLogo] = useState(null);
  const [failedThumbnail, setFailedThumbnail] = useState(null);
  const showThumbnail =
    playlist.thumbnailUrl && playlist.thumbnailUrl !== failedThumbnail;
  const embed = getPlaylistEmbed(playlist.url);
  const prefersReducedMotion = useReducedMotion();

  const rankStyle = RANK_STYLES[rank];

  const artwork = showThumbnail ? (
    <Image
      src={playlist.thumbnailUrl}
      alt={`${playlist.title} thumbnail`}
      width={112}
      height={112}
      unoptimized
      className="size-20 rounded-md object-cover lg:size-28"
      onError={() => setFailedThumbnail(playlist.thumbnailUrl)}
    />
  ) : (
    <div className="bg-muted flex size-20 items-center justify-center rounded-md lg:size-28">
      <Music className="text-muted-foreground/40 h-8 w-8" />
    </div>
  );

  const platformBadge = platform.logoUrl && platform.logoUrl !== failedLogo && (
    <div className="bg-background absolute -right-1.5 -bottom-1.5 rounded-full border p-0.5 shadow-sm">
      <Image
        src={platform.logoUrl}
        alt={platform.name}
        width={16}
        height={16}
        unoptimized
        className="h-4 w-4 rounded-sm"
        onError={() => setFailedLogo(platform.logoUrl)}
      />
    </div>
  );

  return (
    <Card
      className={cn(
        "bg-muted/60 relative isolate flex flex-col gap-2 overflow-hidden p-3 transition-shadow hover:shadow-md sm:p-4",
        className,
      )}
    >
      <ArtworkBloom src={showThumbnail ? playlist.thumbnailUrl : null} />

      <div className="flex flex-1 gap-2 sm:gap-3">
        {/* Rank numeral — only rendered on the ranked (Top) tab */}
        {rank ? (
          <div
            className={cn(
              "min-w-5 shrink-0 self-start pt-1 text-center text-lg leading-none font-bold tabular-nums",
              rankStyle ? rankStyle.text : "text-muted-foreground",
            )}
            aria-label={`Rank ${rank}`}
          >
            {rank}
          </div>
        ) : null}

        {/* Artwork — plays inline where we can frame the platform, otherwise links out */}
        {embed ? (
          <button
            type="button"
            onClick={() => onTogglePlay?.(playlist.id)}
            aria-label={
              isPlaying
                ? `Close ${playlist.title} player`
                : `Play ${playlist.title}`
            }
            aria-expanded={isPlaying}
            title={isPlaying ? "Close player" : "Play here"}
            className="group focus-visible:ring-ring relative shrink-0 self-start rounded-md focus-visible:ring-2 focus-visible:outline-none"
          >
            {artwork}
            <span
              className="absolute inset-0 flex items-center justify-center rounded-md bg-black/10 transition-colors group-hover:bg-black/30 data-[playing=true]:bg-black/40"
              data-playing={isPlaying}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-black shadow-lg transition-transform group-hover:scale-110">
                {isPlaying ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                )}
              </span>
            </span>
            {platformBadge}
          </button>
        ) : (
          <a
            href={playlist.url}
            onClick={() => journey("playlist_outbound")}
            target="_blank"
            rel="noopener noreferrer"
            className="relative shrink-0 self-start"
          >
            {artwork}
            {platformBadge}
          </a>
        )}

        {/* Main content */}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <a
            href={playlist.url}
            onClick={() => journey("playlist_outbound")}
            target="_blank"
            rel="noopener noreferrer"
            className="line-clamp-2 leading-snug font-semibold wrap-anywhere hover:underline"
          >
            {playlist.title}
          </a>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <a
              href={playlist.url}
              onClick={() => journey("playlist_outbound")}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-xs"
            >
              <span>{platform.name}</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
            {playlist.linkStatus === "broken" && (
              <span
                className="text-destructive flex items-center gap-1 text-xs"
                title="Our last few checks couldn't reach this playlist"
              >
                <Unlink className="h-3 w-3 shrink-0" />
                Link may be broken
              </span>
            )}
          </div>

          <p className="text-muted-foreground mt-1 line-clamp-3 text-sm">
            {playlist.description}
          </p>

          {/* Category badges */}
          <div className="mt-auto flex flex-wrap gap-1 pt-1">
            {playlist?.categories?.map((category) => (
              <Badge
                key={`playlist_${category}`}
                variant="secondary"
                className="cursor-default rounded-full px-2 text-xs"
              >
                {category}
              </Badge>
            ))}
          </div>
        </div>
      </div>
      <PlaylistActions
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

      {/* Inline player */}
      <AnimatePresence initial={false}>
        {isPlaying && embed && (
          <motion.div
            key="player"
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
            <PlaylistEmbed embed={embed} title={playlist.title} />
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

export function PlaylistActions({
  playlist,
  votes,
  handleVote,
  isAdmin,
  isSaved,
  onSave,
  onReport,
  isReported,
  onEdit,
  onDelete,
  onReviewArt,
  onRefresh,
  className,
}) {
  const inTimeout = !isAdmin && checkTimeout(votes, playlist.id);
  const userVote = votes[playlist.id]?.vote;
  const score = playlist.upVotes - playlist.downVotes;
  return (
    <div
      role="group"
      aria-label={playlist.title}
      className={cn("flex items-center border-t pt-1", className)}
    >
      <VoteButton
        title={playlist.title}
        isUpvote={true}
        isUserVote={userVote === "upVote"}
        inTimeout={inTimeout}
        onClick={() => handleVote(playlist.id, true)}
      />
      <span
        className={cn(
          "cursor-default text-sm font-bold tabular-nums",
          scoreColor(score),
        )}
      >
        {score}
      </span>
      <VoteButton
        title={playlist.title}
        isUpvote={false}
        isUserVote={userVote === "downVote"}
        inTimeout={inTimeout}
        onClick={() => handleVote(playlist.id, false)}
      />
      <div className="ml-auto flex items-center">
        {isAdmin && (
          <PlaylistAdminMenu
            playlist={playlist}
            onEdit={onEdit}
            onDelete={onDelete}
            onRefresh={onRefresh}
            onReviewArt={onReviewArt}
          />
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onSave(playlist.id)}
          aria-label={`${isSaved ? "Unsave" : "Save"} ${playlist.title}`}
          title={isSaved ? "Unsave playlist" : "Save for later"}
          className="text-muted-foreground flex items-center gap-1 text-xs"
        >
          <Heart
            className={cn("h-4 w-4", isSaved && "text-primary fill-current")}
          />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onReport(playlist)}
          disabled={isReported}
          aria-label={
            isReported
              ? `Already reported ${playlist.title}`
              : `Report ${playlist.title}`
          }
          title={
            isReported
              ? "Reported, thanks. We're on it"
              : "Report this playlist"
          }
          className={cn(
            "text-muted-foreground hover:text-destructive",
            isReported && "text-destructive opacity-70",
          )}
        >
          <Flag className={cn("h-3.5 w-3.5", isReported && "fill-current")} />
        </Button>
      </div>
    </div>
  );
}

// Helper function to see if we are in the 10 minute timeout
function checkTimeout(clientVotes, id) {
  const TEN_MINUTES_IN_MS = 10 * 60 * 1000;
  const vote = clientVotes[id];
  if (!vote || !vote.timestamp) {
    return false;
  }

  const currentTime = Date.now();
  return currentTime - vote.timestamp < TEN_MINUTES_IN_MS;
}
