// A quiet pointer from today's log to the gym playlist leaderboard. Lifters
// pick music just before the first set, so the card offers one daily pick and
// opens to a few more; playing happens in their own music app. The day's
// pick can be voted on here, counting the same as a vote on the board.
import { useId, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLocalStorage } from "usehooks-ts";
import {
  ArrowBigDown,
  ArrowBigUp,
  ArrowRight,
  AudioLines,
  ChevronDown,
  Music,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { REVEAL_CLASSES, useDelayedReveal } from "@/hooks/use-delayed-reveal";
import { journey } from "@/lib/analytics/journey";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import {
  isVoteCoolingDown,
  sendPlaylistVote,
} from "@/lib/playlists/playlist-vote-client";
import { cn } from "@/lib/utils";

const LEADERBOARD_PATH = "/gym-playlist-leaderboard";
// The daily pick rotates through the top few, so the card isn't always #1.
const ROTATION_SIZE = 5;
const MORE_PICKS = 3;

function getDailyPicks(picks, seedKey) {
  const key = String(seedKey);
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  }
  const featuredIndex = hash % Math.min(picks.length, ROTATION_SIZE);
  const featured = picks[featuredIndex];
  const others = picks
    .filter((_, index) => index !== featuredIndex)
    .slice(0, MORE_PICKS);
  return { featured, others };
}

function Cover({ pick, className, iconClassName }) {
  const [failedUrl, setFailedUrl] = useState(null);
  if (!pick.thumbnailUrl || pick.thumbnailUrl === failedUrl) {
    return (
      <span
        className={cn(
          "bg-muted flex shrink-0 items-center justify-center rounded-md",
          className,
        )}
      >
        <Music className={cn("text-muted-foreground/50", iconClassName)} />
      </span>
    );
  }
  return (
    <Image
      src={pick.thumbnailUrl}
      alt=""
      width={160}
      height={160}
      unoptimized
      className={cn("shrink-0 rounded-md object-cover", className)}
      onError={() => setFailedUrl(pick.thumbnailUrl)}
    />
  );
}

/**
 * Optimistic voting on one playlist, sharing the leaderboard's localStorage
 * vote record so a vote here shows on the board and the cooldown holds in both.
 */
function usePlaylistVote(pick) {
  const [clientVotes, setClientVotes] = useLocalStorage(
    LOCAL_STORAGE_KEYS.PLAYLIST_VOTES,
    {},
    { initializeWithValue: false },
  );
  const [sheetInfo] = useLocalStorage(LOCAL_STORAGE_KEYS.SHEET_INFO, null, {
    initializeWithValue: false,
  });
  const [counts, setCounts] = useState({
    upVotes: pick.upVotes ?? 0,
    downVotes: pick.downVotes ?? 0,
  });

  const vote = async (isUpvote) => {
    const voteType = isUpvote ? "upVote" : "downVote";
    const field = isUpvote ? "upVotes" : "downVotes";
    const undo = () =>
      setCounts((prev) => ({ ...prev, [field]: prev[field] - 1 }));

    journey("music_vote");
    setClientVotes((prev) => ({
      ...prev,
      [pick.id]: { vote: voteType, timestamp: Date.now() },
    }));
    setCounts((prev) => ({ ...prev, [field]: prev[field] + 1 }));

    try {
      const result = await sendPlaylistVote(pick.id, voteType, sheetInfo?.ssid);
      if (result?.throttled) return undo();
      // The server total includes vote weight and everyone else's votes.
      if (Number.isFinite(result?.[field])) {
        setCounts((prev) => ({ ...prev, [field]: result[field] }));
      }
    } catch {
      undo();
      setClientVotes((prev) => {
        const next = { ...prev };
        delete next[pick.id];
        return next;
      });
    }
  };

  return {
    score: counts.upVotes - counts.downVotes,
    userVote: clientVotes?.[pick.id]?.vote,
    isCoolingDown: isVoteCoolingDown(clientVotes, pick.id),
    vote,
  };
}

function VoteControls({ pick, className }) {
  const { score, userVote, isCoolingDown, vote } = usePlaylistVote(pick);
  const arrow = (isUpvote) => {
    const Icon = isUpvote ? ArrowBigUp : ArrowBigDown;
    const isChosen = userVote === (isUpvote ? "upVote" : "downVote");
    return (
      <Button
        variant="ghost"
        size="icon"
        disabled={isCoolingDown}
        onClick={() => vote(isUpvote)}
        aria-label={`${isUpvote ? "Upvote" : "Downvote"} ${pick.title}`}
        aria-pressed={isChosen}
        title={isUpvote ? "Love this!" : "Doesn't vibe"}
        className="text-muted-foreground hover:text-foreground size-7 disabled:opacity-100"
      >
        <Icon
          className={cn(
            "size-4",
            isChosen && "text-primary fill-current",
            isCoolingDown && !isChosen && "opacity-40",
          )}
        />
      </Button>
    );
  };

  return (
    <div className={cn("flex shrink-0 items-center", className)}>
      {arrow(true)}
      <span className="min-w-6 text-center text-xs font-semibold tabular-nums">
        {score}
      </span>
      {arrow(false)}
    </div>
  );
}

function PickRow({ pick, withVotes = false }) {
  return (
    <li className="flex items-center gap-1">
      <a
        href={pick.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => journey("music_outbound")}
        className="hover:bg-muted/60 flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 transition-colors"
      >
        <Cover pick={pick} className="size-9" iconClassName="size-4" />
        <span className="min-w-0">
          <span className="line-clamp-1 text-sm font-medium wrap-anywhere">
            {pick.title}
          </span>
          <span className="text-muted-foreground block text-xs">
            {pick.platform}
          </span>
        </span>
      </a>
      {withVotes && <VoteControls pick={pick} />}
    </li>
  );
}

function BoardLink() {
  return (
    <Link
      href={LEADERBOARD_PATH}
      onClick={() => journey("music_board")}
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs font-medium transition-colors"
    >
      All gym playlists <ArrowRight className="size-3" />
    </Link>
  );
}

/**
 * Today's lifting music from the playlist leaderboard.
 * @param {Object} props
 * @param {Array} props.picks - Top-voted playlists from fetchTopPlaylistPicks.
 * @param {string} props.seedKey - The session date, so the pick holds for the day.
 * @param {"rail"|"line"} [props.variant] - "rail" for desktop side columns,
 *   "line" for a single collapsed row on smaller screens.
 * @param {boolean} [props.delayedReveal] - Fade in after revealDelayMs, like the quote card.
 * @param {number} [props.revealDelayMs]
 * @param {string} [props.className]
 */
export function LogMusicCard({
  picks,
  seedKey,
  variant = "rail",
  delayedReveal = false,
  revealDelayMs = 1500,
  className,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const isVisible = useDelayedReveal(delayedReveal, revealDelayMs);
  // The log mounts a rail card for laptops and another for wide screens.
  const listId = useId();
  if (!picks?.length) return null;

  const { featured, others } = getDailyPicks(picks, seedKey);
  const toggle = () => {
    if (!isOpen) journey("music_open");
    setIsOpen(!isOpen);
  };

  if (variant === "line") {
    return (
      <div className={cn("bg-muted/20 rounded-lg border", className)}>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={isOpen}
          aria-controls={listId}
          className="flex w-full items-center gap-3 p-2 text-left"
        >
          <Cover pick={featured} className="size-9" iconClassName="size-4" />
          <span className="min-w-0 flex-1">
            <span className="text-muted-foreground block text-xs">
              Lifting music for today
            </span>
            <span className="line-clamp-1 text-sm font-medium wrap-anywhere">
              {featured.title}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "text-muted-foreground size-4 shrink-0 transition-transform",
              isOpen && "rotate-180",
            )}
          />
        </button>
        {isOpen && (
          <div id={listId} className="space-y-2 border-t px-2 pt-2 pb-3">
            <ul className="space-y-0.5">
              <PickRow key={featured.id} pick={featured} withVotes />
              {others.map((pick) => (
                <PickRow key={pick.id} pick={pick} />
              ))}
            </ul>
            <div className="px-1">
              <BoardLink />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <Card
      className={cn(
        "border-border/35 bg-muted/8 p-4 shadow-sm",
        REVEAL_CLASSES.base,
        isVisible ? REVEAL_CLASSES.visible : REVEAL_CLASSES.hidden,
        className,
      )}
    >
      <p className="text-muted-foreground mb-3 flex items-center gap-1.5 text-xs font-medium">
        <AudioLines className="size-3.5" />
        Lifting Music
      </p>
      <a
        href={featured.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => journey("music_outbound")}
        className="group block"
      >
        <Cover
          pick={featured}
          className="aspect-square h-auto w-full"
          iconClassName="size-8"
        />
        <span className="mt-2 line-clamp-2 text-sm leading-snug font-medium wrap-anywhere group-hover:underline">
          {featured.title}
        </span>
        <span className="text-muted-foreground block text-xs">
          {featured.platform}
        </span>
      </a>
      <VoteControls
        key={featured.id}
        pick={featured}
        className="mt-1 -ml-1.5"
      />
      {others.length > 0 && (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={isOpen}
          aria-controls={listId}
          className="text-muted-foreground hover:text-foreground mt-3 inline-flex items-center gap-1 self-start text-xs font-medium transition-colors"
        >
          {isOpen ? "Fewer picks" : "More picks"}
          <ChevronDown
            className={cn(
              "size-3 transition-transform",
              isOpen && "rotate-180",
            )}
          />
        </button>
      )}
      {isOpen && (
        <ul id={listId} className="-mx-1 mt-2 space-y-0.5">
          {others.map((pick) => (
            <PickRow key={pick.id} pick={pick} />
          ))}
        </ul>
      )}
      <div className="mt-3">
        <BoardLink />
      </div>
    </Card>
  );
}
