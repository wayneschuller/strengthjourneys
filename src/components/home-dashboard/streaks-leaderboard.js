/**
 * Ranked streak-bar view for The Long Game card.
 *
 * A bar's length is the streak's length in weeks and its thickness is the average
 * weekly tonnage, over a deliberately narrow range so the list never looks ragged.
 * Nothing else is encoded in the bar. An earlier version shaded one block per week
 * by session count, which looked good but promised a per-week explanation the UI
 * never gave — every marked-out block asked a question nothing answered. The bar is
 * a single solid form again; older runs simply fade back so the list reads as a
 * timeline, which the date written on each bar already explains.
 *
 * A powerlifting meet that fell inside a run, or in the week that ended it, sits
 * on the bar as a gold medal at the week it happened. It is a mark laid over the bar, not a property of it.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { ChevronDown } from "lucide-react";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from "motion/react";
import {
  COUNT_UP_EASE,
  CountUp,
  formatCountUpInteger,
} from "@/components/count-up";
import {
  MeetMedalGlyph,
  MeetTooltipLine,
  getMeetLogHref,
} from "@/components/meet-medal";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { getDisplayWeight } from "@/lib/processing-utils";
import {
  MIN_SESSIONS_PER_WEEK,
  MIN_STREAK_WEEKS,
  PR_TIER_STILL_STANDING,
  PR_TIER_LIFETIME_AT_TIME,
  PR_TIER_TWELVE_MONTH_AT_TIME,
} from "@/lib/home-dashboard/streak-leaderboard-metrics";
import { cn } from "@/lib/utils";

const TIER_META = {
  [PR_TIER_STILL_STANDING]: { emoji: "⭐", label: "still stands" },
  [PR_TIER_LIFETIME_AT_TIME]: { emoji: "\u{1F3C6}", label: "lifetime PR then" },
  [PR_TIER_TWELVE_MONTH_AT_TIME]: {
    emoji: "\u{1F538}",
    label: "12-mo PR then",
  },
};

const MAX_VISIBLE_STREAKS = 8;
const MIN_BAR_HEIGHT_PX = 24;
const MAX_BAR_HEIGHT_PX = 36;
// Gap between the start of a bar and the date written inside it.
const LABEL_INSET_PX = 10;
const DARK_LABEL = "rgba(15, 23, 42, 0.88)";
const LIGHT_LABEL = "rgba(255, 255, 255, 0.96)";

// Opening sequence, in seconds. Each bar grows for a time scaled to its length,
// so the longer runs keep building after the shorter ones have landed and the
// longest on the board arrives last, the way those weeks actually piled up. The
// week count beside each bar ticks up on the same curve, so the number and the
// bar reach the end together.
const ROW_STAGGER_S = 0.08;
const BAR_START_S = 0.1;
const BAR_MIN_GROW_S = 0.5;
const BAR_EXTRA_GROW_S = 1.0;
const LONGEST_LANDS_S = BAR_START_S + BAR_MIN_GROW_S + BAR_EXTRA_GROW_S;
const SHEEN_S = 0.9;

function getBarTiming(animationIndex, lengthFraction) {
  const delay = BAR_START_S + animationIndex * ROW_STAGGER_S;
  const duration = BAR_MIN_GROW_S + BAR_EXTRA_GROW_S * lengthFraction;
  return { delay, duration, landsAt: delay + duration };
}

// 0 for the oldest streak on the board, 1 for the most recent. Linear on the end
// date so a run of streaks in the same year sits at the same depth.
function getRecencyFraction(endWeek, oldestEnd, newestEnd) {
  if (oldestEnd === newestEnd) return 1;
  const span = parseISO(newestEnd) - parseISO(oldestEnd);
  if (span <= 0) return 1;
  return (parseISO(endWeek) - parseISO(oldestEnd)) / span;
}

function formatStreakRange(startWeek, endWeek, isActive = false) {
  const s = parseISO(startWeek);
  const e = parseISO(endWeek);
  if (isActive) return `${format(s, "MMM yyyy")} → now`;
  if (s.getFullYear() === e.getFullYear()) {
    return `${format(s, "MMM")} → ${format(e, "MMM yyyy")}`;
  }
  return `${format(s, "MMM yyyy")} → ${format(e, "MMM yyyy")}`;
}

function getRelativeLuminance(r, g, b) {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/*
 * The date sits on the bar, and the bar colour is a theme variable that runs
 * from deep green to bright yellow, so the text colour is chosen from the
 * resolved colour rather than fixed. Re-read whenever the theme class changes.
 */
function useLabelColorOnBar(containerRef) {
  const [labelColor, setLabelColor] = useState(DARK_LABEL);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const read = () => {
      const probe = document.createElement("span");
      probe.style.color = "var(--heatmap-2)";
      container.appendChild(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      const channels = resolved.match(/[\d.]+/g)?.map(Number);
      if (!channels || channels.length < 3) return;
      const luminance = getRelativeLuminance(...channels.slice(0, 3));
      const contrastWithWhite = 1.05 / (luminance + 0.05);
      const contrastWithDark = (luminance + 0.05) / 0.06;
      setLabelColor(
        contrastWithWhite >= contrastWithDark ? LIGHT_LABEL : DARK_LABEL,
      );
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });
    return () => observer.disconnect();
  }, [containerRef]);
  return labelColor;
}

// The meets that belong to a streak, oldest first, each with the week of the
// run it landed in (0 for the first week) so the bar can place its medal. A
// meet in the week that broke the streak belongs to it too: a taper week is
// often short of sessions, and the run was the build-up to that meet. Its
// medal goes on the last week of the bar.
function getStreakMeets(streak, meetDays) {
  const start = parseISO(streak.startWeek);
  const meets = [];
  for (const [date, meetDay] of meetDays ?? []) {
    const weekIndex = Math.floor(
      differenceInCalendarDays(parseISO(date), start) / 7,
    );
    if (weekIndex < 0 || weekIndex > streak.weeks) continue;
    meets.push({
      date,
      ...meetDay,
      weekIndex: Math.min(weekIndex, streak.weeks - 1),
    });
  }
  return meets.sort((a, b) => a.date.localeCompare(b.date));
}

export function StreaksLeaderboard({
  streaks,
  firstSessionDate = null,
  isSharing = false,
  canStart = true,
}) {
  const { isMetric } = useAthleteBio();
  const { meetDays } = useUserLiftingData();
  const prefersReducedMotion = useReducedMotion();
  const [showAll, setShowAll] = useState(false);
  // One open row at a time — several expanded details would shunt the list around.
  const [expandedKey, setExpandedKey] = useState(null);
  const shouldAnimate = !isSharing && !prefersReducedMotion;
  // The card remembers its last view, so the board can arrive with the page
  // while still below the fold. Holding the opening until it is actually on
  // screen means the lifter sees the bars grow rather than a finished board.
  const boardRef = useRef(null);
  const isBoardInView = useInView(boardRef, { once: true, amount: 0.25 });
  // canStart hands the card control of the running order: the consistency rings
  // above open first, and the bars grow on the back of that wave.
  const isRevealed = !shouldAnimate || (isBoardInView && canStart);
  const labelColorOnBar = useLabelColorOnBar(boardRef);

  const ranked = useMemo(() => {
    if (!streaks?.length) return [];
    return [...streaks].sort((a, b) => {
      if (b.weeks !== a.weeks) return b.weeks - a.weeks;
      if ((b.avgWeeklyTonnage || 0) !== (a.avgWeeklyTonnage || 0)) {
        return (b.avgWeeklyTonnage || 0) - (a.avgWeeklyTonnage || 0);
      }
      // tiebreak: more recent first
      return b.endWeek.localeCompare(a.endWeek);
    });
  }, [streaks]);

  const stats = useMemo(() => {
    if (!ranked.length) return null;
    const maxWeeks = ranked[0].weeks;
    // Bar thickness encodes avg weekly tonnage so it's comparable across
    // streaks of different lengths (otherwise long streaks always look fat).
    const weeklyTonnages = ranked.map((s) => s.avgWeeklyTonnage || 0);
    const minT = Math.min(...weeklyTonnages);
    const maxT = Math.max(...weeklyTonnages);
    const range = Math.max(maxT - minT, 1);

    // Recency drives how far back a bar sits visually. Measured on the end date
    // rather than rank so a cluster of streaks in one year fades together.
    const endWeeks = ranked.map((s) => s.endWeek);
    const oldestEnd = endWeeks.reduce((a, b) => (a < b ? a : b));
    const newestEnd = endWeeks.reduce((a, b) => (a > b ? a : b));

    const weeksOnStreak = ranked.reduce((total, s) => total + s.weeks, 0);
    // "305 weeks on streak" means nothing without knowing how many weeks of
    // training it is drawn from, so the denominator travels with it.
    const trainingWeeks = firstSessionDate
      ? Math.max(
          weeksOnStreak,
          Math.ceil(
            (differenceInCalendarDays(new Date(), parseISO(firstSessionDate)) +
              1) /
              7,
          ),
        )
      : null;
    const streakShare = trainingWeeks
      ? Math.round((weeksOnStreak / trainingWeeks) * 100)
      : null;

    return {
      maxWeeks,
      minT,
      range,
      oldestEnd,
      newestEnd,
      weeksOnStreak,
      trainingWeeks,
      streakShare,
    };
  }, [ranked, firstSessionDate]);

  const meetsByStreak = useMemo(() => {
    const byStreak = new Map();
    if (!meetDays?.size) return byStreak;
    for (const s of ranked) {
      const meets = getStreakMeets(s, meetDays);
      if (meets.length) byStreak.set(s, meets);
    }
    return byStreak;
  }, [ranked, meetDays]);

  if (!ranked.length) {
    return (
      <div className="text-muted-foreground py-8 text-center text-xs">
        No streaks yet. A streak is {MIN_STREAK_WEEKS}+ consecutive weeks with{" "}
        {MIN_SESSIONS_PER_WEEK}+ sessions each.
      </div>
    );
  }

  const visible =
    showAll && !isSharing ? ranked : ranked.slice(0, MAX_VISIBLE_STREAKS);
  // A run in progress is the one streak worth seeing whatever it ranks, so when
  // the board's top rows are all older and longer it gets pinned below them.
  const activeStreak = ranked.find((s) => s.isActive) || null;
  const pinnedActive =
    activeStreak && !visible.includes(activeStreak) ? activeStreak : null;
  const hidden = ranked.length - visible.length - (pinnedActive ? 1 : 0);

  const renderStreakBar = (s, index) => {
    const lengthPct = (s.weeks / stats.maxWeeks) * 100;
    const heightPx =
      MIN_BAR_HEIGHT_PX +
      Math.round(
        (((s.avgWeeklyTonnage || 0) - stats.minT) / stats.range) *
          (MAX_BAR_HEIGHT_PX - MIN_BAR_HEIGHT_PX),
      );
    const key = `${s.startWeek}-${s.endWeek}`;
    const recency = getRecencyFraction(
      s.endWeek,
      stats.oldestEnd,
      stats.newestEnd,
    );
    return (
      <StreakBar
        key={key}
        streak={s}
        meets={meetsByStreak.get(s)}
        lengthPct={lengthPct}
        heightPx={heightPx}
        recency={recency}
        isMetric={isMetric}
        isSharing={isSharing}
        isLongest={s === ranked[0]}
        labelColorOnBar={labelColorOnBar}
        timing={getBarTiming(
          Math.min(index, MAX_VISIBLE_STREAKS),
          s.weeks / stats.maxWeeks,
        )}
        animationIndex={Math.min(index, MAX_VISIBLE_STREAKS)}
        shouldAnimate={shouldAnimate}
        isRevealed={isRevealed}
        isExpanded={expandedKey === key}
        onToggle={() =>
          setExpandedKey((previous) => (previous === key ? null : key))
        }
      />
    );
  };

  return (
    <div ref={boardRef} className="flex flex-col gap-2 px-1 pb-2">
      {isSharing && (
        <div className="mb-1 flex items-baseline justify-between gap-2 border-b pb-1">
          <h3 className="text-foreground text-sm font-semibold">
            Training Streaks
          </h3>
          <span className="text-muted-foreground text-[10px]">
            {MIN_STREAK_WEEKS}+ weeks · {MIN_SESSIONS_PER_WEEK}+ sessions/week
          </span>
        </div>
      )}

      <StreakSummaryLine
        streakCount={ranked.length}
        longestWeeks={stats.maxWeeks}
        weeksOnStreak={stats.weeksOnStreak}
        trainingWeeks={stats.trainingWeeks}
        streakShare={stats.streakShare}
        shouldAnimate={shouldAnimate}
        isRevealed={isRevealed}
      />

      {visible.map((s, index) => renderStreakBar(s, index))}

      {!isSharing && (hidden > 0 || showAll) && (
        <button
          type="button"
          onClick={() => setShowAll((previous) => !previous)}
          className="text-muted-foreground/70 hover:text-foreground focus-visible:ring-ring rounded-sm pt-1 text-center text-[10px] transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          {showAll
            ? "Show fewer"
            : `+${hidden} more ${hidden === 1 ? "streak" : "streaks"}`}
        </button>
      )}
      {isSharing && hidden > 0 && (
        <div className="text-muted-foreground/70 pt-1 text-center text-[10px]">
          +{hidden} more {hidden === 1 ? "streak" : "streaks"}
        </div>
      )}

      {pinnedActive && (
        <div className="border-border/50 mt-2 flex flex-col gap-1.5 border-t pt-3">
          <div className="text-foreground/80 text-[10px] leading-none font-medium">
            Current streak
          </div>
          {renderStreakBar(pinnedActive, MAX_VISIBLE_STREAKS)}
        </div>
      )}

      <StreakLegend hasMeets={meetsByStreak.size > 0} />
    </div>
  );
}

// One quiet line of context above the bars. For a lifter with years of history the
// share of training life spent on a streak is the most interesting number here, so
// it goes last where the eye lands.
function StreakSummaryLine({
  streakCount,
  longestWeeks,
  weeksOnStreak,
  trainingWeeks,
  streakShare,
  shouldAnimate,
  isRevealed,
}) {
  // These count up on the longest bar's clock, so "longest 48 weeks" and the
  // 48-week bar land at the same moment. The denominator stays still: it is
  // the frame the other figures are read against, not a result.
  const countProps = { shouldAnimate, isRevealed, duration: LONGEST_LANDS_S };
  return (
    <div className="text-muted-foreground mb-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px] leading-tight">
      <span>
        <span className="text-foreground font-semibold tabular-nums">
          <StreakCount value={streakCount} {...countProps} />
        </span>{" "}
        {streakCount === 1 ? "streak" : "streaks"}
      </span>
      <span aria-hidden>·</span>
      <span>
        longest{" "}
        <span className="text-foreground font-semibold tabular-nums">
          <StreakCount value={longestWeeks} {...countProps} />
        </span>{" "}
        weeks
      </span>
      <span aria-hidden>·</span>
      <span>
        <span className="text-foreground font-semibold tabular-nums">
          <StreakCount value={weeksOnStreak} {...countProps} />
        </span>
        {trainingWeeks !== null && (
          <>
            {" of "}
            <span className="tabular-nums">{trainingWeeks}</span>
          </>
        )}{" "}
        weeks on streak
        {streakShare !== null && (
          <span className="text-foreground font-semibold tabular-nums">
            {" "}
            (<StreakCount value={streakShare} {...countProps} />
            %)
          </span>
        )}
      </span>
    </div>
  );
}

/*
 * A whole number that ticks in with the board's opening, or sits still when the
 * board is not animating. The still path matters for the share image: its
 * capture remounts the rows, and a fresh count would start again from zero
 * and could be photographed as "0 wk".
 */
function StreakCount({
  value,
  shouldAnimate,
  isRevealed,
  duration,
  delay = 0,
}) {
  if (!shouldAnimate) return value;
  return (
    <CountUp
      value={value}
      format={formatCountUpInteger}
      duration={duration}
      delay={delay}
      start={isRevealed}
    />
  );
}

// States the rule for what counts as a streak, and names the one thing about a bar
// that is not self-evident. Bar length is obviously weeks — it has the number
// beside it — and the fade is obviously age, because the date is right there.
// Thickness is the encoding nobody would guess, so it is the one spelled out.
function StreakLegend({ hasMeets }) {
  return (
    <div className="text-muted-foreground/80 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 pt-1 text-[10px] leading-none">
      <span>
        Streak = {MIN_STREAK_WEEKS}+ weeks in a row at {MIN_SESSIONS_PER_WEEK}+
        sessions
      </span>
      <span aria-hidden>·</span>
      <span>bar thickness = average weekly tonnage</span>
      {hasMeets && (
        <>
          <span aria-hidden>·</span>
          <span className="flex items-center gap-1">
            <MeetMedalGlyph size={11} className="shrink-0" />
            meet
          </span>
        </>
      )}
    </div>
  );
}

function StreakBar({
  streak,
  meets,
  lengthPct,
  heightPx,
  recency,
  isMetric,
  isSharing,
  isLongest,
  labelColorOnBar,
  timing,
  animationIndex,
  shouldAnimate,
  isRevealed,
  isExpanded,
  onToggle,
}) {
  const dateLabel = formatStreakRange(
    streak.startWeek,
    streak.endWeek,
    streak.isActive,
  );
  // The label is written twice: once inside the bar in a colour that reads on
  // it, once in the space after the bar in the page's text colour. Each copy is
  // laid out against the full track width and clipped to its own side, so a
  // label longer than a short bar carries on past the bar's end without being
  // measured, and the growing bar uncovers its half as it arrives.
  // A short live run spills its date past the bar, so the live dot goes after
  // whichever ends later: the bar or the words.
  const labelTextRef = useRef(null);
  const [labelWidthPx, setLabelWidthPx] = useState(0);
  useLayoutEffect(() => {
    if (!(streak.isActive || meets?.length) || !labelTextRef.current) return;
    setLabelWidthPx(labelTextRef.current.offsetWidth);
  }, [streak.isActive, dateLabel, meets, isSharing, streak.weeks]);
  const labelTextClass = cn(
    "absolute inset-y-0 flex items-center whitespace-nowrap text-[11px] leading-none tabular-nums",
    streak.isActive ? "font-semibold" : "font-medium",
  );

  // Reserve the final digit width so the date stays still as the weeks tick up.
  const label = isSharing ? (
    dateLabel
  ) : (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-baseline text-sm font-bold">
        <span style={{ minWidth: `${String(streak.weeks).length}ch` }}>
          <StreakCount
            value={streak.weeks}
            shouldAnimate={shouldAnimate}
            isRevealed={isRevealed}
            duration={timing.duration}
            delay={timing.delay}
          />
        </span>
        w
      </span>
      {dateLabel}
      <ChevronDown
        aria-hidden="true"
        className="size-3.5 shrink-0 opacity-80 group-hover/streak:opacity-100 group-aria-expanded/streak:rotate-180 group-aria-expanded/streak:opacity-100 motion-safe:transition-[opacity,rotate]"
      />
    </span>
  );

  // mask-image is unsupported by html2canvas-pro, so skip the active-streak
  // fade-trail during capture — the bar would otherwise still get the mask
  // computed-style and the captured image would clip the right edge.
  // A short active bar can end mid-label. Keep the text opaque up to the cut.
  const activeMask = `linear-gradient(to right, black max(88%, ${LABEL_INSET_PX + labelWidthPx}px), transparent 100%)`;
  const barStyle = {
    position: "relative",
    // Keeps the opening sheen inside the bar's rounded corners.
    overflow: "hidden",
    width: `${lengthPct}%`,
    height: `${heightPx}px`,
    borderRadius: "7px",
    // Every bar is the same heatmap green so the board reads as one material.
    // The run in progress used to be painted in --primary, which is near-black
    // in the default theme and landed like a hole punched in the list. It now
    // carries its own weight through full opacity, the fade-trail off its right
    // edge, and its bold date label.
    backgroundColor: "var(--heatmap-2)",
    // A light-to-dark wash across the bar's height reads as a lit surface rather
    // than as data, which a left-to-right gradient would have implied. The run in
    // progress gets the wash turned up and a hairline lit edge, so it sits under
    // a brighter light than the finished runs without leaving the green family.
    backgroundImage: streak.isActive
      ? "linear-gradient(to bottom, rgba(255,255,255,0.32), rgba(255,255,255,0.04) 55%, rgba(0,0,0,0.12))"
      : "linear-gradient(to bottom, rgba(255,255,255,0.16), rgba(255,255,255,0) 55%, rgba(0,0,0,0.10))",
    boxShadow: streak.isActive
      ? "inset 0 0 0 1px rgba(255,255,255,0.40), 0 1px 4px rgba(0,0,0,0.18)"
      : "0 1px 2px rgba(0,0,0,0.08)",
    // Oldest run on the board sits furthest back; the date beside it says why.
    // Kept gentle now the date is written on the bar and has to stay legible.
    opacity: streak.isActive ? 1 : 0.72 + 0.28 * recency,
    ...(streak.isActive && !isSharing
      ? {
          maskImage: activeMask,
          WebkitMaskImage: activeMask,
        }
      : null),
  };

  const RowTag = isSharing ? motion.div : motion.button;
  const rowInteractionProps = isSharing
    ? {}
    : {
        type: "button",
        onClick: onToggle,
        "aria-expanded": isExpanded,
        "aria-label": `${dateLabel}, ${streak.weeks} week streak${
          meets ? `, ${meets.map((m) => m.name ?? "Meet day").join(", ")}` : ""
        }`,
      };

  const row = (
    <RowTag
      {...rowInteractionProps}
      className={cn(
        "flex w-full items-center gap-2 rounded-sm text-left",
        isSharing
          ? "cursor-default"
          : "group/streak min-h-8 cursor-pointer focus-visible:outline-none",
      )}
      initial={shouldAnimate ? { opacity: 0, y: 6 } : false}
      animate={
        shouldAnimate
          ? isRevealed
            ? { opacity: 1, y: 0 }
            : { opacity: 0, y: 6 }
          : undefined
      }
      transition={
        shouldAnimate
          ? {
              duration: 0.35,
              delay: animationIndex * ROW_STAGGER_S,
              ease: [0.22, 1, 0.36, 1],
            }
          : undefined
      }
    >
      <div className="relative min-w-0 flex-1">
        {/* Clip-wipe rather than a width tween so the bar's lit surface keeps
            its shape while it reveals. */}
        <motion.div
          className="group-hover/streak:brightness-110 group-aria-expanded/streak:brightness-110 motion-safe:transition-[filter]"
          style={barStyle}
          initial={shouldAnimate ? { clipPath: "inset(0 100% 0 0)" } : false}
          // Left unset when not animating so the share capture, which does not
          // handle every CSS effect, gets a bar with no clip-path at all.
          animate={
            shouldAnimate
              ? {
                  clipPath: isRevealed
                    ? "inset(0 0% 0 0)"
                    : "inset(0 100% 0 0)",
                }
              : undefined
          }
          transition={
            shouldAnimate
              ? {
                  duration: timing.duration,
                  delay: timing.delay,
                  ease: COUNT_UP_EASE,
                }
              : undefined
          }
        >
          <span
            aria-hidden
            className={cn(labelTextClass, "left-0")}
            style={{
              width: `${10000 / lengthPct}%`,
              paddingLeft: LABEL_INSET_PX,
              color: labelColorOnBar,
            }}
          >
            <span ref={labelTextRef} className="flex">
              {label}
            </span>
          </span>
          {/* One pass of light across the longest run as it lands: the record
              on the board gets its moment, once, and then the board goes still. */}
          {isLongest && shouldAnimate && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 w-1/4"
              style={{
                backgroundImage:
                  "linear-gradient(100deg, transparent, rgba(255,255,255,0.55), transparent)",
              }}
              initial={{ x: "-100%" }}
              animate={{ x: isRevealed ? "400%" : "-100%" }}
              transition={{
                duration: SHEEN_S,
                delay: timing.landsAt - 0.25,
                ease: "easeInOut",
              }}
            />
          )}
        </motion.div>
        {!isSharing && (
          <span
            aria-hidden
            className="group-focus-visible/streak:ring-ring group-aria-expanded/streak:inset-ring-foreground/25 pointer-events-none absolute inset-y-0 left-0 rounded-[7px] group-focus-visible/streak:ring-2 group-focus-visible/streak:ring-offset-2 group-aria-expanded/streak:inset-ring-2"
            style={{ width: `${lengthPct}%` }}
          />
        )}
        {lengthPct < 100 && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 overflow-hidden"
            style={{ left: `${lengthPct}%` }}
          >
            <span
              className={cn(
                labelTextClass,
                streak.isActive ? "text-foreground" : "text-muted-foreground",
              )}
              style={{
                left: `${(-lengthPct / (100 - lengthPct)) * 100}%`,
                paddingLeft: LABEL_INSET_PX,
              }}
            >
              {label}
            </span>
          </span>
        )}
        {/* Meet medals are siblings of the bar for the same reason as the live
            dot below: the bar clips, masks and fades, and a medal should do
            none of those. Each one sits over the week its meet happened and
            pops in as the growing bar gets there. */}
        {meets?.map((meet, index) => {
          const along = (meet.weekIndex + 0.5) / streak.weeks;
          return (
            <motion.span
              key={meet.date}
              aria-hidden
              className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
              // Keep early meets clear of the longer inline label on narrow screens.
              style={{
                left: isSharing
                  ? `${lengthPct * along}%`
                  : `max(${lengthPct * along}%, ${LABEL_INSET_PX + labelWidthPx + 10 + index * 15}px)`,
              }}
              initial={shouldAnimate ? { scale: 0 } : false}
              animate={
                shouldAnimate ? { scale: isRevealed ? 1 : 0 } : undefined
              }
              transition={
                shouldAnimate
                  ? {
                      type: "spring",
                      stiffness: 520,
                      damping: 16,
                      delay: timing.delay + timing.duration * along,
                    }
                  : undefined
              }
            >
              <MeetMedalGlyph size={14} className="block drop-shadow-sm" />
            </motion.span>
          );
        })}
        {/* A live dot just past where the bar fades out. It is a sibling of the
            bar rather than part of it so the bar's fade mask leaves it alone,
            and it says the thing a short bar cannot: this one is still running.
            It pops in as the bar reaches it, so the run arrives and then shows
            it is alive. Held out of the share capture, where a paused pulse
            would freeze at whatever opacity the animation happened to be at. */}
        {streak.isActive && !isSharing && (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute top-1/2 -translate-y-1/2"
            style={{
              left: `max(calc(${Math.min(lengthPct, 98)}% + 6px), ${
                LABEL_INSET_PX + labelWidthPx + 6 + (meets?.length ?? 0) * 15
              }px)`,
            }}
            initial={shouldAnimate ? { scale: 0 } : false}
            animate={{ scale: isRevealed ? 1 : 0 }}
            transition={
              shouldAnimate
                ? {
                    type: "spring",
                    stiffness: 520,
                    damping: 16,
                    delay: timing.landsAt - 0.1,
                  }
                : undefined
            }
          >
            <span
              className={cn(
                "block h-1.5 w-1.5 rounded-full",
                shouldAnimate && "animate-pulse",
              )}
              style={{ backgroundColor: "var(--heatmap-2)" }}
            />
          </motion.span>
        )}
      </div>

      {isSharing && (
        <span
          className={cn(
            "w-[38px] shrink-0 text-right text-sm leading-none font-semibold tabular-nums",
            streak.isActive ? "text-primary" : "text-foreground",
          )}
        >
          {streak.weeks}
          <span className="text-muted-foreground ml-0.5 text-[10px] font-normal">
            wk
          </span>
        </span>
      )}
    </RowTag>
  );

  if (isSharing) {
    return (
      <div className="flex flex-col gap-1">
        {row}
        <StreakInlineSummary
          streak={streak}
          meets={meets}
          isMetric={isMetric}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {row}

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key="streak-detail"
            className="overflow-hidden"
            initial={shouldAnimate ? { height: 0, opacity: 0 } : false}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="border-border/50 mt-2 ml-1 border-l pb-1 pl-3">
              <StreakDetail
                streak={streak}
                meets={meets}
                dateLabel={dateLabel}
                isMetric={isMetric}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StreakInlineSummary({ streak, meets, isMetric }) {
  const avgWeekly = Math.round((streak.avgWeeklyTonnage || 0) / 1000);
  const topPrs = (streak.prs || []).slice(0, 3);
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-1 text-[10px] leading-tight">
      <span>~{avgWeekly.toLocaleString()}k/wk</span>
      {meets?.map((meet) => (
        <span
          key={meet.date}
          className="flex items-center gap-1 font-medium text-amber-600"
        >
          <MeetMedalGlyph size={10} className="shrink-0" />
          {meet.name ?? "Meet day"}
        </span>
      ))}
      {topPrs.map((pr, idx) => {
        const w = getDisplayWeight(pr, isMetric);
        const meta = TIER_META[pr.tier] || TIER_META[3];
        return (
          <span
            key={`${pr.date}-${pr.liftType}-${pr.reps}-${idx}`}
            className="text-foreground/80"
          >
            <span aria-hidden>{meta.emoji}</span> {pr.liftType} {pr.reps}@
            {w.value}
            {w.unit}
          </span>
        );
      })}
      {streak.prCount > topPrs.length && (
        <span className="italic">
          +{streak.prCount - topPrs.length} more PR
          {streak.prCount - topPrs.length === 1 ? "" : "s"}
        </span>
      )}
    </div>
  );
}

function StreakDetail({ streak, meets, dateLabel, isMetric }) {
  const avgWeekly = Math.round((streak.avgWeeklyTonnage || 0) / 1000);
  const bestWeek = streak.weekCounts?.length
    ? Math.max(...streak.weekCounts)
    : null;
  return (
    <div className="space-y-1.5 text-xs">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">
          {streak.weeks}-week streak
          {streak.isActive ? " (active)" : ""}
        </span>
        <span className="text-muted-foreground text-[10px]">{dateLabel}</span>
      </div>
      <div className="text-muted-foreground">
        Avg weekly tonnage: ~{avgWeekly.toLocaleString()}k
        {bestWeek !== null && ` · best week: ${bestWeek} sessions`}
      </div>
      {meets?.map((meet) => (
        <Link
          key={meet.date}
          href={getMeetLogHref(meet)}
          className="block rounded-sm hover:underline"
          aria-label={`${meet.name ?? "Meet day"}, open ${meet.date} in the log`}
        >
          <MeetTooltipLine meet={meet} />
        </Link>
      ))}
      {streak.prs?.length > 0 ? (
        <ul className="space-y-0.5">
          {streak.prs.map((pr, idx) => {
            const w = getDisplayWeight(pr, isMetric);
            const meta = TIER_META[pr.tier] || TIER_META[3];
            return (
              <li
                key={`${pr.date}-${pr.liftType}-${pr.reps}-${idx}`}
                className="flex items-center gap-1.5"
              >
                <span aria-hidden>{meta.emoji}</span>
                <span className="font-medium">
                  {pr.liftType} {pr.reps}@{w.value}
                  {w.unit}
                </span>
                <span className="text-muted-foreground ml-auto text-[10px]">
                  {meta.label}
                </span>
              </li>
            );
          })}
          {streak.prCount > streak.prs.length && (
            <li className="text-muted-foreground text-[10px] italic">
              +{streak.prCount - streak.prs.length} more PRs
            </li>
          )}
        </ul>
      ) : (
        <div className="text-muted-foreground italic">
          Showed up. No PRs landed during this run.
        </div>
      )}
    </div>
  );
}
