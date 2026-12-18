// A quiet pointer from today's log to the gym playlist leaderboard. Lifters
// pick music just before the first set, so the card offers one daily pick and
// opens to a few more; playing happens in their own music app.
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, AudioLines, ChevronDown, Music } from "lucide-react";
import { Card } from "@/components/ui/card";
import { journey } from "@/lib/analytics/journey";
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

function PickRow({ pick }) {
  return (
    <li>
      <a
        href={pick.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => journey("music_outbound")}
        className="hover:bg-muted/60 flex items-center gap-2.5 rounded-md p-1 transition-colors"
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
 * @param {string} [props.className]
 */
export function LogMusicCard({ picks, seedKey, variant = "rail", className }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!picks?.length) return null;

  const { featured, others } = getDailyPicks(picks, seedKey);
  const toggle = () => {
    if (!isOpen) journey("music_open");
    setIsOpen(!isOpen);
  };
  const listId = `log-music-${variant}`;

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
              {[featured, ...others].map((pick) => (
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
        "border-border/35 bg-muted/8 gap-0 p-4 shadow-sm",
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
