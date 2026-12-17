/**
 * The log's look back at a past meet: a gold card above the session with the
 * meet's name, how long ago it was, the attempts that counted and the total.
 *
 * Only ever shown for a meet day in the past. On the day itself the log stays
 * exactly as it always is, because a lifter logging between attempts needs
 * the app they know, not a new layout. The caller enforces that by passing
 * the meet only when the session date is before today.
 *
 * A filmed attempt gets a big gold play button. Hosts that allow framing
 * (YouTube, Vimeo, Google Drive) play in a dialog on the page; the rest,
 * Google Photos above all, refuse to be embedded, so the button opens them in
 * a new tab, and their button wears that site's own mark instead.
 */
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Play } from "lucide-react";

import { getDisplayWeight } from "@/lib/processing-utils";
import { getVideoEmbedUrl, getVideoSourceMeta } from "@/lib/video-thumbnails";
import { MEET_LIFTS, formatMeetTotal } from "@/lib/meet-detection";
import { describeBestSince, getMeetTotalBestSince } from "@/lib/best-since";
import { MEET_GOLD, MeetMedalGlyph } from "@/components/meet-medal";
import { MeetShareButton } from "@/components/log/meet-share-button";
import { VideoSourceIcon } from "@/components/log/video-source-icon";
import { getLiftArtwork, LiftArtworkImage } from "@/components/lift-artwork";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { capitalize } from "@/lib/format-utils";

/**
 * @param {Object} props
 * @param {{name: string|null, topSets: Object}} props.meetDay - From meetDays.
 * @param {Map} props.meetDays - Every meet, to place this total among them.
 * @param {Map|null} props.bestSince - From the data provider.
 * @param {string} props.sessionDate - YYYY-MM-DD, always before today.
 * @param {string} props.todayIso - YYYY-MM-DD.
 * @param {boolean} props.isMetric - Display unit for weights and the total.
 */
export function MeetDayBanner({
  meetDay,
  meetDays,
  bestSince,
  sessionDate,
  todayIso,
  isMetric,
}) {
  const prefersReducedMotion = useReducedMotion();
  const attempts = MEET_LIFTS.map(({ liftType, name }) => ({
    name,
    liftType,
    set: meetDay.topSets[liftType],
  })).filter(({ set }) => set);
  const total = formatMeetTotal(meetDay.topSets, isMetric);
  const ago = getTimeAgo(sessionDate, todayIso);
  // The attempt whose clip is playing in the dialog, if any.
  const [playing, setPlaying] = useState(null);

  return (
    <motion.section
      aria-label="Meet day"
      className="relative mb-5 overflow-hidden rounded-2xl border px-4 py-3.5 sm:px-5 sm:py-4"
      style={{
        borderColor: `color-mix(in srgb, ${MEET_GOLD} 55%, transparent)`,
        background: `linear-gradient(135deg, color-mix(in srgb, ${MEET_GOLD} 14%, var(--card)) 0%, var(--card) 60%)`,
      }}
      initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
    >
      <div className="flex items-center gap-3.5">
        <motion.span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2"
          style={{ borderColor: MEET_GOLD, background: "var(--background)" }}
          initial={prefersReducedMotion ? false : { scale: 0.4, rotate: -30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{
            type: "spring",
            stiffness: 260,
            damping: 12,
            delay: 0.15,
          }}
        >
          <MeetMedalGlyph size={26} />
        </motion.span>
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-snug font-semibold sm:text-xl">
            {meetDay.name ?? "Meet day"}
          </p>
          <p className="text-muted-foreground text-sm">
            {meetDay.name ? `Meet day, ${ago}` : capitalize(ago)}
          </p>
        </div>
        <MeetShareButton
          meetDay={meetDay}
          sessionDate={sessionDate}
          isMetric={isMetric}
          className="shrink-0 self-start"
        />
      </div>

      {/* Two by two: squat, bench, deadlift, and the total as the fourth. */}
      {attempts.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {attempts.map(({ name, liftType, set }, index) => (
            <AttemptTile
              key={name}
              name={name}
              liftType={liftType}
              set={set}
              standout={describeBestSince(bestSince?.get(set), sessionDate)}
              isMetric={isMetric}
              index={index}
              onPlay={() => setPlaying({ name, set })}
            />
          ))}
          {total && (
            <TotalTile
              total={total}
              standout={describeBestSince(
                getMeetTotalBestSince(meetDays, sessionDate),
                sessionDate,
                "total",
              )}
              index={attempts.length}
            />
          )}
        </div>
      )}

      <Dialog
        open={!!playing}
        onOpenChange={(open) => !open && setPlaying(null)}
      >
        <DialogContent className="overflow-hidden p-0 sm:max-w-3xl">
          <DialogTitle className="sr-only">
            {playing
              ? `${playing.name} at ${meetDay.name ?? "the meet"}`
              : "Meet video"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            The video of this meet attempt.
          </DialogDescription>
          {playing && (
            <div className="aspect-video w-full bg-black">
              <iframe
                src={getVideoEmbedUrl(playing.set.URL || playing.set.url)}
                title={`${playing.name} video`}
                className="h-full w-full"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </motion.section>
  );
}

/**
 * The same look back, cut down for a narrow column (the session browser beside
 * the charts): the medal, the meet's name, the attempts that counted and the
 * total. No clips or share button here; the log's full banner is one click
 * away through the card's own link.
 *
 * Follows the banner's rule of never showing on the day itself, and works out
 * today for itself so callers only pass the session.
 *
 * @param {Object} props
 * @param {{name: string|null, topSets: Object}} props.meetDay - From meetDays.
 * @param {string} props.sessionDate - YYYY-MM-DD.
 * @param {boolean} props.isMetric - Display unit for weights and the total.
 */
export function MeetDayCompactBanner({ meetDay, sessionDate, isMetric }) {
  const todayIso = getLocalTodayIso();
  if (!meetDay || !(sessionDate < todayIso)) return null;

  const attempts = MEET_LIFTS.map(({ liftType, name }) => ({
    name,
    set: meetDay.topSets[liftType],
  })).filter(({ set }) => set);
  const total = formatMeetTotal(meetDay.topSets, isMetric);
  const ago = getTimeAgo(sessionDate, todayIso);

  return (
    <section
      aria-label="Meet day"
      className="overflow-hidden rounded-xl border px-3.5 py-3"
      style={{
        borderColor: `color-mix(in srgb, ${MEET_GOLD} 55%, transparent)`,
        background: `linear-gradient(135deg, color-mix(in srgb, ${MEET_GOLD} 14%, var(--card)) 0%, var(--card) 70%)`,
      }}
    >
      <div className="flex items-center gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2"
          style={{ borderColor: MEET_GOLD, background: "var(--background)" }}
        >
          <MeetMedalGlyph size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="leading-snug font-semibold text-pretty">
            {meetDay.name ?? "Meet day"}
          </p>
          <p className="text-muted-foreground text-xs">
            {meetDay.name ? `Meet day, ${ago}` : capitalize(ago)}
          </p>
        </div>
      </div>

      {attempts.length > 0 && (
        <dl className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(4.25rem,1fr))] gap-x-3 gap-y-2">
          {attempts.map(({ name, set }) => {
            const { value, unit } = getDisplayWeight(set, isMetric);
            return (
              <div key={name}>
                <dt className="text-muted-foreground text-xs">{name}</dt>
                <dd className="font-bold tracking-tight tabular-nums">
                  {value}
                  <span className="text-xs font-semibold">{unit}</span>
                  {set.reps > 1 ? (
                    <span className="text-muted-foreground text-xs font-normal">
                      {` × ${set.reps}`}
                    </span>
                  ) : null}
                </dd>
              </div>
            );
          })}
          {total && (
            <div>
              <dt className="text-muted-foreground text-xs">Total</dt>
              <dd
                className="font-extrabold tracking-tight tabular-nums"
                style={{ color: MEET_GOLD }}
              >
                {total}
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

// The tiles rise in one after another, squat first, the total last.
function tileMotion(index, prefersReducedMotion) {
  return {
    initial: prefersReducedMotion ? false : { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.35, ease: "easeOut", delay: 0.2 + index * 0.08 },
  };
}

// One attempt, with the lift's drawing as its poster: the lifter stands large
// on a gold-lit floor beside the weight and the note from that set. When the
// attempt was filmed a badge sits beside the weight, gold with a play mark for
// clips that play here and wearing the site's own mark for clips that live on
// their own site. It stays off the drawing, where it always landed on a
// lifter, and the drawing plays the clip too for anyone who taps the lifter.
function AttemptTile({
  name,
  liftType,
  set,
  standout,
  isMetric,
  index,
  onPlay,
}) {
  const prefersReducedMotion = useReducedMotion();
  const { value, unit } = getDisplayWeight(set, isMetric);
  const url = set.URL || set.url || null;
  const source = url ? getVideoSourceMeta(url) : null;
  const canEmbed = !!(url && getVideoEmbedUrl(url));
  const note = set.notes?.trim();
  const label = `Watch the ${name.toLowerCase()} attempt`;
  const src = getLiftArtwork(liftType);

  const stage = (
    <>
      {/* The spotlight and the floor the lifter stands on. */}
      <span
        aria-hidden="true"
        className="absolute inset-0 transition-opacity duration-300 group-hover/stage:opacity-100 sm:opacity-80"
        style={{
          background: `radial-gradient(ellipse 60% 70% at 50% 62%, color-mix(in srgb, ${MEET_GOLD} 30%, transparent), transparent 72%)`,
        }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-x-[12%] bottom-[3%] h-[10%] rounded-[50%] blur-[3px]"
        style={{
          background: `color-mix(in srgb, ${MEET_GOLD} 38%, transparent)`,
        }}
      />
      {src && (
        <motion.span
          className="relative block transition-transform duration-300 ease-out group-hover/stage:-translate-y-0.5 group-hover/stage:scale-[1.04]"
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{
            type: "spring",
            stiffness: 220,
            damping: 16,
            delay: 0.3 + index * 0.1,
          }}
        >
          <LiftArtworkImage
            src={src}
            alt=""
            className="h-auto w-full object-contain"
          />
        </motion.span>
      )}
    </>
  );

  const stageClass =
    "group/stage relative block w-32 shrink-0 self-center sm:w-44 focus-visible:outline-none";

  // The badge and the drawing open the same clip. Only the badge is announced
  // and reachable by keyboard, so a screen reader hears one control, not two.
  const watch = (className, children, { announced }) => {
    const a11y = announced
      ? {
          "aria-label": canEmbed
            ? label
            : `${label} on ${source?.name ?? "its site"}`,
        }
      : { "aria-hidden": true, tabIndex: -1 };
    return canEmbed ? (
      <button
        type="button"
        onClick={onPlay}
        className={`${className} cursor-pointer`}
        {...a11y}
      >
        {children}
      </button>
    ) : (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={source?.name ? `Watch on ${source.name}` : label}
        className={className}
        {...a11y}
      >
        {children}
      </a>
    );
  };

  const badge =
    url &&
    watch(
      "group/play relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-md transition-transform duration-300 hover:scale-110 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
      <>
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full opacity-40 group-hover/play:animate-ping"
          style={{ background: MEET_GOLD }}
        />
        <span
          className="relative flex h-full w-full items-center justify-center rounded-full"
          style={
            canEmbed
              ? { background: MEET_GOLD, color: "white" }
              : {
                  background: "var(--background)",
                  border: `2px solid ${MEET_GOLD}`,
                }
          }
        >
          {canEmbed ? (
            <Play className="h-4 w-4 translate-x-px fill-current" />
          ) : (
            <VideoSourceIcon source={source} className="h-5 w-5" />
          )}
        </span>
      </>,
      { announced: true },
    );

  return (
    <motion.div
      {...tileMotion(index, prefersReducedMotion)}
      className="bg-background/75 flex min-h-[8rem] items-stretch gap-3 overflow-hidden rounded-xl border py-3 pr-3 pl-4"
    >
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <p className="text-muted-foreground text-sm font-medium">{name}</p>
        <div className="mt-0.5 flex items-center gap-3">
          <p className="text-3xl font-bold tracking-tight tabular-nums">
            {value}
            <span className="text-xl font-semibold">{unit}</span>
            {set.reps > 1 ? (
              <span className="text-muted-foreground text-base font-normal">
                {` × ${set.reps}`}
              </span>
            ) : null}
          </p>
          {badge}
        </div>
        {standout && (
          <p className="mt-1 text-sm leading-snug font-semibold">{standout}</p>
        )}
        {note && (
          <p
            className="text-muted-foreground mt-1 line-clamp-2 text-sm leading-snug italic"
            title={note}
          >
            “{note}”
          </p>
        )}
      </div>
      {url ? (
        watch(stageClass, stage, { announced: false })
      ) : (
        <div className={stageClass}>{stage}</div>
      )}
    </motion.div>
  );
}

// The fourth square: the meet total, the one number a meet is remembered by.
function TotalTile({ total, standout, index }) {
  const prefersReducedMotion = useReducedMotion();
  return (
    <motion.div
      {...tileMotion(index, prefersReducedMotion)}
      className="relative flex min-h-[8rem] flex-col justify-center overflow-hidden rounded-xl border-2 px-4 py-3"
      style={{
        borderColor: MEET_GOLD,
        background: `linear-gradient(140deg, color-mix(in srgb, ${MEET_GOLD} 22%, var(--background)) 0%, var(--background) 75%)`,
      }}
    >
      <MeetMedalGlyph
        size={120}
        className="pointer-events-none absolute -right-3 -bottom-5 opacity-20"
      />
      {/* One pass of light across the total once the tiles have landed. */}
      {!prefersReducedMotion && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12"
          style={{
            background: `linear-gradient(90deg, transparent, color-mix(in srgb, white 55%, transparent), transparent)`,
          }}
          initial={{ left: "-40%" }}
          animate={{ left: "120%" }}
          transition={{ duration: 1.1, ease: "easeInOut", delay: 0.9 }}
        />
      )}
      <p className="text-muted-foreground text-sm font-medium">Meet total</p>
      <p
        className="relative mt-0.5 text-4xl font-extrabold tracking-tight tabular-nums sm:text-5xl"
        style={{ color: MEET_GOLD }}
      >
        {total}
      </p>
      {standout && (
        <p className="relative mt-1 text-sm leading-snug font-semibold">
          {standout}
        </p>
      )}
      <p className="text-muted-foreground mt-0.5 text-sm">
        Squat, bench and deadlift
      </p>
    </motion.div>
  );
}

// Today in the lifter's own timezone, as YYYY-MM-DD.
function getLocalTodayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function getTimeAgo(sessionDate, todayIso) {
  const [sy, sm, sd] = sessionDate.split("-").map(Number);
  const [ty, tm, td] = todayIso.split("-").map(Number);
  const months = (ty - sy) * 12 + (tm - sm) - (td < sd ? 1 : 0);
  if (months >= 12) {
    const years = Math.floor(months / 12);
    return `${years} year${years === 1 ? "" : "s"} ago`;
  }
  if (months >= 1) return `${months} month${months === 1 ? "" : "s"} ago`;
  const days = Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(sy, sm - 1, sd)) / 86400000,
  );
  if (days <= 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return `${Math.floor(days / 7)} weeks ago`;
}
