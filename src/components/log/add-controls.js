/**
 * Add controls for the training log, including last-session context,
 * in-session coaching, smart set suggestions, and custom lift entry.
 */

import { LogCoachAvatar } from "@/components/log/log-coach-avatar";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from "motion/react";
import { cn } from "@/lib/utils";
import { defaultFilter } from "cmdk";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ClipboardPlus,
  PenLine,
  PlayCircle,
  Plus,
  Repeat,
  Shuffle,
  Sparkles,
} from "lucide-react";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { getConsecutiveWorkoutGroups } from "@/components/home-dashboard/session-exercise-block";
import { DRAWN_LIFT_TYPES, LiftArtwork } from "@/components/lift-artwork";
import { logFatActionClass } from "@/components/log/session-footer-actions";
import { getCuratedLift } from "@/lib/lifts/lift-registry";
import { getDisplayWeight } from "@/lib/processing-utils";
import { formatSetText, isMissedSet } from "@/lib/missed-sets";
import { getDaysBetweenYmd, getReadableDateString } from "@/lib/date-utils";
import { useLiftColors } from "@/hooks/use-lift-colors";
import {
  getYouTubeThumbnailSrc,
  getYouTubeWatchHref,
} from "@/components/log/utils";

export function LiftSuggestions({
  liftType,
  sessionDate,
  parsedData,
  isMetric,
  onNavigateToDate,
}) {
  const lastSets = useMemo(() => {
    if (!parsedData) return null;
    const prior = parsedData.filter(
      (e) => e.liftType === liftType && e.date < sessionDate,
    );
    if (!prior.length) return null;
    const lastDate = prior[prior.length - 1].date;
    return prior.filter((e) => e.date === lastDate);
  }, [parsedData, liftType, sessionDate]);

  if (!lastSets) return null;

  const summary = getConsecutiveWorkoutGroups(lastSets)
    .map((group) => {
      const firstSet = lastSets[group[0]];
      const { value, unit } = getDisplayWeight(firstSet, isMetric);
      return formatSetText({
        reps: firstSet.reps,
        weight: value,
        unit,
        count: group.length,
      });
    })
    .join("  ·  ");

  const lastDate = lastSets[0].date;
  const dateLabel = getReadableDateString(lastDate);

  return (
    <p className="text-muted-foreground pb-1 text-xs leading-relaxed tabular-nums">
      Last{" "}
      {onNavigateToDate ? (
        <button
          type="button"
          onClick={() => onNavigateToDate(lastDate)}
          className="hover:text-foreground decoration-muted-foreground/40 font-medium underline underline-offset-2"
        >
          {dateLabel}
        </button>
      ) : (
        dateLabel
      )}
      : {summary}
    </p>
  );
}

export function LiftTechniqueAssist({
  techniqueAssist,
  videoBesideHeader = false,
}) {
  const [showCues, setShowCues] = useState(false);
  const cuesId = useId();
  const hasCues = techniqueAssist?.cues?.length > 0;
  if (!hasCues && !techniqueAssist?.videoAssist) return null;
  // On desktop the lift header carries the video as LiftVideoThumb, so the
  // fold-out here is for phones.
  const desktopHiddenClass = videoBesideHeader ? "md:hidden" : "";

  return (
    <div
      className={`mx-3 mt-2 space-y-3 sm:mx-4 md:mx-5 ${hasCues ? "" : desktopHiddenClass}`}
    >
      {hasCues && (
        <div>
          <button
            type="button"
            aria-expanded={showCues}
            aria-controls={cuesId}
            onClick={() => setShowCues((open) => !open)}
            className="text-muted-foreground hover:text-foreground bg-muted/40 flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-xs font-semibold sm:hidden"
          >
            Form cues
            <ChevronDown
              aria-hidden
              className={`size-4 motion-safe:transition-transform ${showCues ? "rotate-180" : ""}`}
            />
          </button>
          <div
            id={cuesId}
            className={`space-y-2 pt-2 sm:block sm:pt-0 ${showCues ? "" : "hidden"}`}
          >
            {/* What the lift is, for someone who only has the artwork to go on */}
            {techniqueAssist.summary && (
              <p className="text-foreground/80 pb-1 text-sm">
                {techniqueAssist.summary}
              </p>
            )}
            <p className="text-muted-foreground/70 hidden text-[10px] font-semibold tracking-[0.22em] uppercase sm:block">
              Form cues
            </p>
            <ul className="space-y-1.5">
              {techniqueAssist.cues.map((cue) => (
                <li
                  key={cue}
                  className="text-muted-foreground flex items-start gap-2 text-sm"
                >
                  <span className="bg-primary/60 mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" />
                  <span>{cue}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {techniqueAssist?.videoAssist && (
        <div className={`pt-1 ${desktopHiddenClass}`}>
          <LiftCoachVideoAssist videoAssist={techniqueAssist.videoAssist} />
        </div>
      )}
    </div>
  );
}

/**
 * The form-check video as a thumbnail card, for the right of a lift block's
 * header on desktop. One click opens the video.
 */
export function LiftVideoThumb({ videoAssist }) {
  const videoUrl = videoAssist?.videoUrl;
  if (!videoUrl) return null;
  const href = getYouTubeWatchHref(videoUrl) ?? videoUrl;
  const thumbnailSrc = getYouTubeThumbnailSrc(videoUrl);

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="group border-border/60 bg-card hover:border-primary/40 block overflow-hidden rounded-xl border shadow-sm transition-colors"
    >
      <div className="bg-muted relative aspect-video overflow-hidden">
        {thumbnailSrc ? (
          <Image
            src={thumbnailSrc}
            alt=""
            fill
            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            unoptimized
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/5" />
        <span className="absolute top-1/2 left-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-slate-900 shadow-sm transition-transform group-hover:scale-110">
          <PlayCircle className="size-5" />
        </span>
        <p className="absolute inset-x-2.5 bottom-2 text-xs leading-tight font-semibold text-white">
          {videoAssist.prompt}
        </p>
      </div>
    </a>
  );
}

function LiftCoachCopy({ inSessionCoaching, alignClass = "" }) {
  if (!inSessionCoaching) return null;

  return (
    <div className={`border-border/40 border-b px-4 py-3 ${alignClass}`}>
      <div className="space-y-1.5">
        {inSessionCoaching.eyebrow && (
          <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.22em] uppercase">
            {inSessionCoaching.eyebrow}
          </p>
        )}
        {inSessionCoaching.title && (
          <p className="text-foreground text-sm font-semibold">
            {inSessionCoaching.title}
          </p>
        )}
        {inSessionCoaching.body && (
          <p className="text-muted-foreground text-sm">
            {inSessionCoaching.body}
          </p>
        )}
        {inSessionCoaching.effortCue && (
          <p className="text-muted-foreground/75 text-xs italic">
            {inSessionCoaching.effortCue}
          </p>
        )}
      </div>
    </div>
  );
}

function LiftCoachVideoAssist({ videoAssist }) {
  const [isOpen, setIsOpen] = useState(Boolean(videoAssist.defaultOpen));
  const activeVideoUrl = videoAssist?.videoUrl;
  const activeVideoHref = getYouTubeWatchHref(activeVideoUrl) ?? activeVideoUrl;
  const activeThumbnailSrc = getYouTubeThumbnailSrc(activeVideoUrl);

  if (!activeVideoUrl) return null;

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <div className="border-border/60 bg-background/75 overflow-hidden rounded-xl border">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="hover:bg-accent/30 flex w-full items-center justify-between gap-3 px-3 py-3 text-left transition-colors"
          >
            <div className="min-w-0">
              <p className="text-foreground flex items-center gap-2 text-sm font-medium">
                <PlayCircle className="text-muted-foreground h-4 w-4" />
                {videoAssist.prompt}
              </p>
            </div>
            <ChevronRight
              className={`text-muted-foreground h-4 w-4 shrink-0 transition-transform ${
                isOpen ? "rotate-90" : ""
              }`}
            />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="border-border/50 border-t px-3 py-3">
          <a
            href={activeVideoHref}
            target="_blank"
            rel="noreferrer"
            className="group border-border/60 bg-card hover:border-primary/40 hover:bg-accent/20 block overflow-hidden rounded-xl border transition-colors"
          >
            <div className="bg-muted relative aspect-video overflow-hidden">
              {activeThumbnailSrc ? (
                <Image
                  src={activeThumbnailSrc}
                  alt={`${videoAssist.prompt} thumbnail`}
                  fill
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  unoptimized
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/5" />
              <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-semibold text-white">
                    Watch the quick form check
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/92 px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-sm">
                  <PlayCircle className="h-3.5 w-3.5" />
                  Play
                </span>
              </div>
            </div>
          </a>
          {videoAssist.slug ? (
            <div className="mt-3">
              <Link
                href={`/${videoAssist.slug}`}
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium"
              >
                Open the full lift guide
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : null}
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

function getSuggestionIcon(button, lastRealSet) {
  if (!lastRealSet?.weight || button.weight == null) {
    return {
      Icon: Plus,
      className: "text-muted-foreground",
    };
  }

  if (button.weight === lastRealSet.weight) {
    return {
      Icon: Repeat,
      className: "text-muted-foreground",
    };
  }

  if (button.weight > lastRealSet.weight) {
    return {
      Icon: ArrowUp,
      className: "text-emerald-600",
    };
  }

  return {
    Icon: ArrowDown,
    className: "text-sky-600",
  };
}

function SmartAddButtonGrid({
  buttons,
  lastRealSet,
  onAddSet,
  onStartCustomSet,
  showHint,
  disabled = false,
}) {
  // Mobile browsers may swallow the click after a long press. Open the
  // draft while held and consume any follow-up click from that gesture.
  const press = useRef(null);
  useEffect(() => () => clearTimeout(press.current?.timer), []);
  function cancelHold() {
    if (!press.current) return;
    clearTimeout(press.current.timer);
    press.current.ignoreClick = true;
  }
  const holdHandlers = (suggestion, index) => ({
    onContextMenu: (event) => event.preventDefault(),
    onPointerDown(event) {
      if (!event.isPrimary || event.button !== 0 || disabled) return;
      cancelHold();
      const button = event.currentTarget;
      button.setPointerCapture(event.pointerId);
      press.current = {
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => {
          if (!button.isConnected || button.disabled) return;
          press.current.ignoreClick = true;
          // The draft moves the tile. Suppress the synthetic tap at its
          // old position so it cannot blur Notes or hit another control.
          if (event.pointerType === "touch") {
            const controller = new AbortController();
            const signal = controller.signal;
            button.addEventListener(
              "touchend",
              (end) => {
                end.preventDefault();
                controller.abort();
              },
              { signal, passive: false },
            );
            button.addEventListener("touchcancel", () => controller.abort(), {
              signal,
            });
          }
          onStartCustomSet({ ...suggestion, index });
        }, 450),
      };
    },
    onPointerMove(event) {
      const p = press.current;
      if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 12)
        cancelHold();
    },
    onPointerUp: () => clearTimeout(press.current?.timer),
    onPointerCancel: cancelHold,
    onLostPointerCapture: () => clearTimeout(press.current?.timer),
  });
  const visibleButtons = buttons.slice(0, 4);
  // Every option is a tile with an edge and a fill, so the row reads as
  // buttons to press rather than a table of figures like the readouts above.
  const tileClass =
    "group flex min-w-0 rounded-xl border text-sm transition-[background-color,border-color,transform] motion-safe:active:scale-[0.97]";
  const tileStateClass = disabled
    ? "cursor-not-allowed opacity-50"
    : "hover:border-primary/60 hover:bg-primary/15 focus-visible:border-primary/60 focus-visible:bg-primary/15 active:bg-primary/20";
  // The same primary circle carries the plus on each suggestion and the pen
  // on the custom set, so all five read as one family of actions.
  const actionCircleClass =
    "bg-primary/10 text-primary group-hover:bg-primary/20 flex size-8 shrink-0 items-center justify-center rounded-full transition-colors";
  const desktopGridClass =
    visibleButtons.length >= 4 ? "sm:grid-cols-5" : "sm:grid-cols-4";
  // On a phone the custom set always closes the grid as a full-width row, so
  // the suggestions above it have to pair up. An odd count gives the first
  // suggestion a row of its own rather than leaving a hole beside the last.
  const leadSpansRow = visibleButtons.length % 2 === 1;

  return (
    <>
      <div className="px-3 pt-3 pb-3">
        <p className="text-muted-foreground mb-2 px-1 text-sm">
          Add your next set
        </p>
        <div className={`grid grid-cols-2 gap-2 ${desktopGridClass}`}>
          {visibleButtons.map((s, i) => {
            // The AI's next set on its way: its place is held so no tile
            // moves when it lands.
            if (s.pending) {
              return (
                <div
                  key={i}
                  aria-hidden="true"
                  className={`${tileClass} border-border/60 min-h-[7.5rem] flex-col items-center justify-center gap-1.5 border-dashed px-2 py-3 text-center ${
                    leadSpansRow && i === 0 ? "col-span-2 sm:col-span-1" : ""
                  }`}
                >
                  <LogCoachAvatar busy />
                  <span className="text-muted-foreground/70 text-[10px] tracking-wider uppercase">
                    AI suggestion
                  </span>
                </div>
              );
            }
            const repeat =
              lastRealSet &&
              s.weight === lastRealSet.weight &&
              s.reps === lastRealSet.reps &&
              s.unitType === lastRealSet.unitType;
            const { Icon, className: iconClassName } = s.ai
              ? { Icon: Sparkles, className: "text-primary" }
              : getSuggestionIcon(s, lastRealSet);

            return (
              <button
                key={s.ai ? `ai-${i}-${s.reps}-${s.weight}-${s.unitType}` : i}
                type="button"
                disabled={disabled}
                aria-label={`Add a set of ${s.reps} at ${s.weight}${s.unitType}${
                  s.sublabel ? `, ${s.sublabel}` : ""
                }`}
                className={`${tileClass} ${tileStateClass} min-h-[7.5rem] flex-col items-center justify-start gap-1.5 px-2 py-3 text-center ${
                  s.ai ? "select-none [-webkit-touch-callout:none]" : ""
                } ${
                  leadSpansRow && i === 0 ? "col-span-2 sm:col-span-1" : ""
                } bg-background/40 border-[color-mix(in_srgb,var(--lift-color)_28%,var(--border))]`}
                {...(s.ai && holdHandlers(s, i))}
                onClick={(event) => {
                  if (s.ai && event.detail && press.current?.ignoreClick)
                    return;
                  if (s.ai && event.shiftKey) {
                    onStartCustomSet({ ...s, index: i });
                    return;
                  }
                  onAddSet(
                    {
                      reps: s.reps,
                      weight: s.weight,
                      unitType: s.unitType,
                    },
                    { index: i },
                  );
                }}
              >
                <span aria-hidden="true" className={actionCircleClass}>
                  {repeat ? (
                    <Repeat className="size-4" />
                  ) : (
                    <Plus className="size-4" />
                  )}
                </span>
                {/* Every suggestion looks the same: ranking one as the
                    pick is easy to get wrong and pulls the eye. */}
                <span className="text-foreground flex flex-wrap items-baseline justify-center gap-x-1 font-medium tabular-nums">
                  <span className="text-muted-foreground">{s.reps} @</span>
                  <span className="whitespace-nowrap">
                    <strong className="text-xl tracking-tight">
                      {s.weight}
                    </strong>
                    <span className="text-muted-foreground ml-0.5 text-xs">
                      {s.unitType}
                    </span>
                  </span>
                </span>
                {/* The arrow says how this set compares with the last one,
                    so it sits beside the words that say the same thing. */}
                <span className="text-muted-foreground/80 flex items-center gap-1 text-[10px] font-normal tracking-wider uppercase">
                  {(!repeat || s.ai) && (
                    <Icon
                      aria-hidden="true"
                      className={`size-3 shrink-0 ${iconClassName}`}
                    />
                  )}
                  {s.sublabel}
                </span>
                {s.rankingMessage && (
                  <span
                    className={`text-[10px] font-normal tracking-wide uppercase ${
                      s.rankingScope === "lifetime"
                        ? "text-amber-500"
                        : "text-blue-500"
                    }`}
                  >
                    {s.rankingMessage}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            disabled={disabled}
            // A full-width row on a phone, where it is the one control that
            // always applies; one more column beside the suggestions from sm.
            // The dashed edge marks it as the open-ended choice.
            className={`${tileClass} ${tileStateClass} border-muted-foreground/50 col-span-2 min-h-16 items-center justify-center gap-3 border-dashed px-4 py-3 sm:col-span-1 sm:min-h-[7.5rem] sm:flex-col sm:justify-start sm:gap-1.5 sm:px-2`}
            onClick={() => onStartCustomSet()}
          >
            <span aria-hidden="true" className={actionCircleClass}>
              <PenLine className="size-4" />
            </span>
            <span className="flex min-w-0 flex-col items-start gap-1.5 sm:items-center">
              <span className="text-foreground font-medium">
                Add custom set
              </span>
              <span className="text-muted-foreground/80 text-[10px] tracking-wider uppercase">
                any reps or weight
              </span>
            </span>
          </button>
        </div>
      </div>
      {showHint && disabled && (
        <p className="text-muted-foreground/60 pt-1 pb-2 text-center text-[11px] italic">
          Waiting on your sheet. Add controls return as soon as it answers.
        </p>
      )}
    </>
  );
}

function PastSessionSmartAddButtons({
  liftType,
  buttons,
  lastRealSet,
  onAddSet,
  onStartCustomSet,
  showHint,
  disabled = false,
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const transition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.18, ease: "easeOut" };

  return (
    // Collapsed, this is a small pill sized to its label, so a past session's
    // card is not crossed by a full-width strip. It widens into the full
    // suggestion grid only once opened.
    <div
      className={
        isExpanded
          ? "border-border bg-muted/20 mt-2 overflow-hidden rounded-b-xl border-t"
          : "mt-2 mb-3 ml-4 w-fit"
      }
      onMouseEnter={() => setIsExpanded(true)}
      onMouseLeave={() => setIsExpanded(false)}
      onFocusCapture={() => setIsExpanded(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setIsExpanded(false);
        }
      }}
    >
      <button
        type="button"
        disabled={disabled}
        className={`text-muted-foreground flex items-center text-left text-xs transition-colors ${
          isExpanded
            ? "w-full justify-between px-4 py-2.5"
            : "border-border bg-muted/20 gap-1.5 rounded-full border py-1.5 pr-2 pl-3"
        } ${
          disabled
            ? "cursor-not-allowed opacity-50"
            : "hover:bg-accent/30 hover:text-foreground"
        }`}
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
      >
        <span className="flex items-center gap-2">
          <Plus className="h-3.5 w-3.5" />
          {`Add another ${liftType} set`}
        </span>
        <span className="text-muted-foreground/70 flex items-center gap-1 text-[10px]">
          <motion.span
            animate={{ rotate: isExpanded ? 90 : 0 }}
            transition={transition}
            className="inline-flex"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </motion.span>
        </span>
      </button>
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={transition}
            className="border-border/40 bg-muted/30 overflow-hidden border-t"
          >
            <SmartAddButtonGrid
              buttons={buttons}
              lastRealSet={lastRealSet}
              onAddSet={onAddSet}
              onStartCustomSet={onStartCustomSet}
              showHint={showHint}
              disabled={disabled}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function SmartAddButtons({
  inSessionCoachState,
  lastRealSet,
  liftType,
  onAddSet,
  onStartCustomSet,
  showHint,
  hasBigFourIcon = false,
  isPastSession = false,
  collapseSuggestions = false,
  disabled = false,
}) {
  if (!inSessionCoachState?.buttons?.length) {
    return (
      <div className="border-border bg-muted/30 mt-2 overflow-hidden rounded-b-xl border-t">
        <button
          type="button"
          disabled={disabled}
          className={`text-muted-foreground flex w-full items-center justify-center gap-2 py-3.5 text-sm transition-colors ${
            disabled
              ? "cursor-not-allowed opacity-50"
              : "hover:bg-accent/50 hover:text-foreground"
          }`}
          // Reps and weight only. Handing over the whole set would carry its
          // notes along, and a new set gets its own timestamp.
          // After a miss, Add set is the retry: one rep at the same weight.
          onClick={() =>
            onAddSet(
              lastRealSet && {
                reps: isMissedSet(lastRealSet) ? 1 : lastRealSet.reps,
                weight: lastRealSet.weight,
                unitType: lastRealSet.unitType,
              },
            )
          }
        >
          <Plus className="h-4 w-4" />
          Add set
        </button>
      </div>
    );
  }

  if (
    collapseSuggestions ||
    (isPastSession && inSessionCoachState.mode === "history")
  ) {
    return (
      <PastSessionSmartAddButtons
        liftType={liftType}
        buttons={inSessionCoachState.buttons}
        lastRealSet={lastRealSet}
        onAddSet={onAddSet}
        onStartCustomSet={onStartCustomSet}
        showHint={showHint}
        disabled={disabled}
      />
    );
  }

  return (
    <div className="border-border bg-muted/30 mt-2 overflow-hidden rounded-b-xl border-t">
      <LiftCoachCopy
        inSessionCoaching={inSessionCoachState.inSessionCoaching}
        alignClass={hasBigFourIcon ? "md:pl-34" : ""}
      />
      <SmartAddButtonGrid
        buttons={inSessionCoachState.buttons}
        lastRealSet={lastRealSet}
        onAddSet={onAddSet}
        onStartCustomSet={onStartCustomSet}
        showHint={showHint}
        disabled={disabled}
      />
    </div>
  );
}

/**
 * When a lift was last trained, for its gallery tile. Relative on today's
 * session, where "how long since?" is the question being asked; a plain date
 * when back-filling or browsing another day, where "ago" would mislead.
 */
function getLastLiftedLabel(lastDate, sessionDate, isToday) {
  if (!lastDate || !sessionDate) return null;
  if (!isToday) return `Last ${getReadableDateString(lastDate)}`;

  const days = getDaysBetweenYmd(lastDate, sessionDate);
  if (days <= 1) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 365) return `${Math.round(days / 30)} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "A year ago" : `${years} years ago`;
}

const NEW_LIFT_VALUE_PREFIX = "create-";

// Below this a match is letters that merely appear in order: "Leg Press" inside
// "cLosE Grip bench PRESS". Real abbreviations such as "ohp" score well above it.
const MIN_LIFT_SEARCH_SCORE = 0.05;

/**
 * Scores the add-lift search so Enter does what was meant. The "add a new lift"
 * row ranks below any real match, so "squat" picks Back Squat rather than
 * writing a new lift type to the sheet, but above stray matches, so a full new
 * name like "Leg Press" adds that lift rather than a lookalike.
 */
function scoreLiftSearch(value, search, keywords) {
  if (value.startsWith(NEW_LIFT_VALUE_PREFIX)) return MIN_LIFT_SEARCH_SCORE / 2;
  const score = defaultFilter(value, search, keywords);
  return score >= MIN_LIFT_SEARCH_SCORE ? score : 0;
}

// Themed drawings use SVG <use>, so native image lazy loading cannot
// defer them. Reserve the tile height and mount each drawing just ahead
// of the scroll, keeping it mounted for the trip back up.
function GalleryArtwork({ liftType }) {
  const slot = useRef(null);
  const nearby = useInView(slot, { once: true, margin: "400px 0px" });
  return (
    <span
      ref={slot}
      aria-hidden="true"
      className="flex h-16 w-full items-center justify-center sm:h-14"
    >
      {nearby && (
        <LiftArtwork
          liftType={liftType}
          size="md"
          animate={false}
          className="h-full max-h-full w-auto"
        />
      )}
    </span>
  );
}

// The catalogue is already ranked by recent training. Start at the
// less-used end and rotate through it in groups of three. The session date
// keeps the first picks identical on the server and during hydration.
function galleryIdeas(remaining, sessionDate, shuffle) {
  if (remaining.length <= 3) return remaining;
  const day = sessionDate ? getDaysBetweenYmd("2000-01-01", sessionDate) : 0;
  // Prefer movements outside the last month. Keep at least two rows
  // available to shuffle when the lifter trains most of the catalogue.
  const neglected = remaining.filter(
    ({ lastDate }) =>
      !lastDate ||
      (sessionDate && getDaysBetweenYmd(lastDate, sessionDate) >= 30),
  );
  const pool = neglected.length >= 6 ? neglected : remaining.slice(-6);
  const start = (Math.abs(day) + shuffle) * 3;
  return [0, 1, 2].map((i) => pool[(start + i) % pool.length]);
}

function NewLiftTile({ className, disabled, onClick }) {
  return (
    <button
      onClick={onClick}
      type="button"
      disabled={disabled}
      className={cn(
        className,
        "border-primary/40 col-span-full flex-row gap-3 border-dashed text-left sm:col-span-2",
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 96 64"
        className="w-20 shrink-0 motion-safe:transition-transform motion-safe:group-hover:-rotate-6"
      >
        <ellipse
          cx="46"
          cy="58"
          rx="35"
          ry="3"
          fill="currentColor"
          opacity=".1"
        />
        <g transform="rotate(-18 46 32)">
          <rect x="2" y="29" width="88" height="6" rx="2" fill="#94a3b8" />
          <path d="M3 33h86" stroke="#475569" strokeWidth="2" />
          {[0, 1].map((side) => (
            <g
              key={side}
              transform={side ? "translate(92 0) scale(-1 1)" : undefined}
            >
              <rect
                x="15"
                y="12"
                width="12"
                height="40"
                rx="5"
                fill="#244a90"
              />
              <rect x="15" y="12" width="8" height="40" rx="4" fill="#3982df" />
              <rect x="8" y="19" width="7" height="26" rx="3" fill="#fbbf24" />
              <path
                d="M19 17v8"
                stroke="#93c5fd"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          ))}
        </g>
        <circle
          cx="70"
          cy="44"
          r="15"
          fill="#0d9488"
          strokeWidth="3"
          className="stroke-card"
        />
        <path
          d="M63 44h14m-7-7v14"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-sm font-semibold">
        Add a new lift
        <span className="text-muted-foreground block text-xs font-normal">
          Search or name your own
        </span>
      </span>
    </button>
  );
}

/**
 * A search over every lift, above a visible gallery of the illustrated ones.
 * Both empty and active sessions use this same catalogue. Tiles lead with what
 * has been trained lately and say when each was last done. `readOnly` shows
 * the gallery to preview visitors without add or search controls, headed
 * by `readOnlyCta` so the reason is plain.
 *
 * `startCollapsed` is for a session old enough that adding a lift is the
 * exception. The artwork stays one tap away behind a single button, and
 * opens only when asked.
 */
export function AddLiftButton({
  onAddLift,
  chips,
  excludeLiftTypes,
  sessionLiftTypes,
  sessionDate,
  isToday = false,
  label,
  disabled = false,
  readOnly = false,
  readOnlyCta = null,
  anyLiftExamples,
  startCollapsed = false,
}) {
  const [liftType, setLiftType] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [shuffle, setShuffle] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const searchId = useId();
  const searchInputRef = useRef(null);
  const { getColor } = useLiftColors();
  const { allLifts, drawnLifts, otherLifts } = useMemo(() => {
    const excluded = new Set(excludeLiftTypes ?? []);
    const inSession = new Set(sessionLiftTypes ?? []);
    const chipsByName = new Map((chips ?? []).map((chip) => [chip.name, chip]));
    const recentSets = (name) => chipsByName.get(name)?.recentSets ?? 0;
    const frequency = (name) => chipsByName.get(name)?.frequency ?? 0;
    // Recent training leads, lifetime volume breaks ties, and stable ties
    // keep catalogue order for lifts with no logged history.
    const lifts = [
      ...new Set([
        ...DRAWN_LIFT_TYPES,
        ...inSession,
        ...(chips ?? []).map(({ name }) => name),
      ]),
    ]
      .sort(
        (a, b) => recentSets(b) - recentSets(a) || frequency(b) - frequency(a),
      )
      .map((name) => ({
        name,
        inSession: inSession.has(name),
        color: getColor(name),
        isDrawn: DRAWN_LIFT_TYPES.includes(name),
        // So "RDL" or "OHP" finds the drawn lift instead of a new lift type.
        synonyms: getCuratedLift(name)?.synonyms,
        lastDate: chipsByName.get(name)?.lastDate,
        lastLiftedLabel: getLastLiftedLabel(
          chipsByName.get(name)?.lastDate,
          sessionDate,
          isToday,
        ),
      }));
    // A lift already on the page only needs a row when someone searches for it.
    const available = lifts.filter(
      (lift) => !lift.inSession && !excluded.has(lift.name),
    );
    return {
      allLifts: lifts,
      drawnLifts: available.filter((lift) => lift.isDrawn),
      otherLifts: available.filter((lift) => !lift.isDrawn),
    };
  }, [
    chips,
    excludeLiftTypes,
    sessionLiftTypes,
    sessionDate,
    isToday,
    getColor,
  ]);
  const regulars = drawnLifts.slice(0, 6);
  const remaining = drawnLifts.slice(6);
  const ideas = galleryIdeas(remaining, sessionDate, shuffle);
  const curated = remaining.length > ideas.length;
  const regularsLabel =
    regulars.every((lift) => lift.lastLiftedLabel) && !readOnly
      ? "Your regulars"
      : "Start here";

  // Keep a row's drawings level when only some tiles have a date under them,
  // without reserving the line for a lifter who has no history yet.
  const hasAnyLastLifted = drawnLifts.some((lift) => lift.lastLiftedLabel);

  function clearSearch() {
    setLiftType("");
    // Also drops a phone's keyboard, and stops the list reopening on focus.
    searchInputRef.current?.blur();
  }

  function findLift(name) {
    return allLifts.find(
      (lift) => lift.name.toLowerCase() === name.toLowerCase(),
    );
  }

  function submit(name) {
    if (disabled) return;
    const raw = (name ?? liftType).trim();
    if (!raw) return;
    // Preserve existing spelling (including acronyms) when matching a lift.
    const known = findLift(raw);
    const clean =
      known?.name ??
      raw.replace(
        /\S+/g,
        (word) => word[0].toUpperCase() + word.slice(1).toLowerCase(),
      );
    clearSearch();
    onAddLift(clean);
  }

  const typed = liftType.trim();
  const hasExactMatch = Boolean(findLift(typed));
  const tileClass =
    "group relative flex min-w-0 flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-border/60 bg-card/80 px-2 py-3 text-center shadow-sm transition-colors";
  const interactiveTileClass =
    "hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";
  // The strip along the top is the lift block's own colour bar, so a tile
  // already looks like the card it becomes. Hover tints the border to match.
  const liftTileClass = `${tileClass} ${
    readOnly
      ? ""
      : `${interactiveTileClass} hover:border-[color:color-mix(in_srgb,var(--lift-color)_55%,transparent)]`
  }`;
  const TileElement = readOnly ? "div" : "button";
  // Focus offers the lifts without drawings. Typing searches the full
  // catalogue, including any tiles tucked behind the mobile expander.
  // Typed results outlive focus: dismissing a phone's
  // keyboard to read them must not close them.
  const searchResults = typed ? allLifts : otherLifts;
  const showResults =
    Boolean(typed) || (searchFocused && otherLifts.length > 0);

  function renderTile({ name, color, lastLiftedLabel }, visibility = "") {
    return (
      <TileElement
        key={name}
        {...(readOnly
          ? {}
          : {
              type: "button",
              "aria-label": lastLiftedLabel
                ? `Add ${name}. ${lastLiftedLabel}`
                : `Add ${name}`,
              disabled,
              onClick: () => submit(name),
            })}
        className={cn(
          liftTileClass,
          "max-sm:gap-1 max-sm:px-1 max-sm:py-2",
          visibility,
        )}
        style={{ "--lift-color": color }}
      >
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{ backgroundColor: color }}
        />
        <GalleryArtwork liftType={name} />
        <span className="flex flex-col items-center">
          <span className="flex min-h-10 items-center text-xs leading-snug font-medium wrap-anywhere sm:text-sm">
            {name}
          </span>
          {hasAnyLastLifted && (
            <span
              className={`text-muted-foreground text-[11px] sm:text-xs ${
                lastLiftedLabel ? "" : "invisible"
              }`}
            >
              {lastLiftedLabel ?? "\u00a0"}
            </span>
          )}
        </span>
      </TileElement>
    );
  }

  const gallery = (
    <>
      {!readOnly && (
        <p className="text-muted-foreground text-sm" id={`${searchId}-hint`}>
          Type any lift name, even one you made up. Choose{" "}
          <strong className="text-foreground font-medium">Add</strong> to create
          it.
        </p>
      )}
      {!readOnly && (
        <Command
          filter={scoreLiftSearch}
          className={`bg-background rounded-xl border ${
            showResults ? "" : "[&_[cmdk-input-wrapper]]:border-b-0"
          }`}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              clearSearch();
            }
          }}
        >
          <CommandInput
            ref={searchInputRef}
            aria-label="Search lifts or create a new lift"
            aria-describedby={`${searchId}-hint`}
            placeholder="Search lifts or type a new name"
            value={liftType}
            disabled={disabled}
            onValueChange={setLiftType}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
          />
          {showResults && (
            <CommandList
              className="max-h-64"
              // Keeps focus in the input, so pressing a row selects it rather
              // than blurring the input and closing the list first.
              onMouseDown={(event) => event.preventDefault()}
            >
              <CommandGroup heading={typed ? "Lift types" : "Your other lifts"}>
                {searchResults.map(
                  ({ name, isDrawn, synonyms, lastLiftedLabel, inSession }) => (
                    <CommandItem
                      key={name}
                      value={name}
                      keywords={synonyms}
                      disabled={disabled}
                      onSelect={() => submit(name)}
                    >
                      {isDrawn ? (
                        <LiftArtwork
                          liftType={name}
                          size="sm"
                          animate={false}
                          className="shrink-0"
                        />
                      ) : (
                        // Holds the names in one column beside the drawings.
                        typed && <span className="size-10 shrink-0" />
                      )}
                      <span className="min-w-0">{name}</span>
                      {(inSession || lastLiftedLabel) && (
                        <span className="text-muted-foreground ml-auto shrink-0 pl-2 text-xs">
                          {inSession ? "In session · Add set" : lastLiftedLabel}
                        </span>
                      )}
                    </CommandItem>
                  ),
                )}
              </CommandGroup>
              {typed && !hasExactMatch && (
                <CommandGroup heading="New lift type">
                  <CommandItem
                    value={`${NEW_LIFT_VALUE_PREFIX}${typed}`}
                    disabled={disabled}
                    onSelect={() => submit()}
                  >
                    <ClipboardPlus className="size-4" />
                    {`Add "${typed}"`}
                  </CommandItem>
                </CommandGroup>
              )}
            </CommandList>
          )}
        </Command>
      )}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {curated && (
          <h3 className="col-span-full text-sm font-semibold sm:hidden">
            {regularsLabel}
          </h3>
        )}
        {regulars.map((lift) => renderTile(lift))}
        {curated && (
          <div className="col-span-full flex items-center justify-between sm:hidden">
            <h3 className="text-sm font-semibold">Something different</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground h-10 gap-1.5 px-2 text-xs"
              onClick={() => setShuffle((n) => n + 1)}
            >
              <motion.span
                aria-hidden
                key={shuffle}
                initial={
                  shuffle && !prefersReducedMotion
                    ? { rotate: -180, scale: 0.7 }
                    : false
                }
                animate={{ rotate: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 320, damping: 16 }}
              >
                <Shuffle className="size-3.5" />
              </motion.span>
              Shuffle
            </Button>
          </div>
        )}
        {/* Deal the new trio from the centre. Keep each grid slot in place
            and skip the entrance on first paint and for reduced motion. */}
        {curated &&
          ideas.map((lift, index) => (
            <motion.div
              key={`deal-${shuffle}-${index}`}
              className="flex min-w-0 sm:hidden"
              initial={
                shuffle && !prefersReducedMotion
                  ? {
                      x: `${(1 - index) * 86}%`,
                      y: 10,
                      rotate: (index - 1) * 14 - 5,
                      scale: 0.82,
                      opacity: 0,
                    }
                  : false
              }
              animate={{ x: "0%", y: 0, rotate: 0, scale: 1, opacity: 1 }}
              transition={{
                type: "spring",
                stiffness: 330,
                damping: 23,
                delay: index * 0.055,
                opacity: { duration: 0.12 },
              }}
            >
              {renderTile(lift, "w-full")}
            </motion.div>
          ))}
        {curated && (
          <Button
            type="button"
            variant="outline"
            className="col-span-full min-h-11 gap-2 sm:hidden"
            aria-expanded={showAll}
            aria-controls={`${searchId}-more`}
            onClick={() => setShowAll((open) => !open)}
          >
            {showAll ? "Show fewer lift ideas" : "Show more lift ideas"}
            <ChevronDown
              aria-hidden
              className={cn(
                "size-4 motion-safe:transition-transform",
                showAll && "rotate-180",
              )}
            />
          </Button>
        )}
        <div
          id={`${searchId}-more`}
          className={curated && !showAll ? "hidden sm:contents" : "contents"}
        >
          {remaining.map((lift) =>
            renderTile(
              lift,
              curated && ideas.includes(lift) ? "max-sm:hidden" : "",
            ),
          )}
          {readOnly && (
            // Does the job of the signed-in search, so a visitor never reads the
            // drawings as the whole catalogue.
            <div
              className={`${tileClass} bg-muted/20 col-span-full border-dashed px-4 sm:col-span-2`}
            >
              <span
                aria-hidden="true"
                className="flex h-12 items-center justify-center sm:h-14"
              >
                <span className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-full">
                  <Plus className="size-4" strokeWidth={1.5} />
                </span>
              </span>
              <span className="text-sm leading-snug font-medium">
                Plus anything with reps and a weight
              </span>
              <span className="text-muted-foreground text-xs text-pretty">
                {anyLiftExamples}
              </span>
            </div>
          )}
        </div>
        {!readOnly && (
          <NewLiftTile
            className={cn(tileClass, interactiveTileClass)}
            disabled={disabled}
            onClick={() => {
              const input = searchInputRef.current;
              input?.focus({ preventScroll: true });
              input?.scrollIntoView({ block: "center" });
            }}
          />
        )}
      </div>
      {disabled && (
        <p className="text-muted-foreground text-xs">
          Add controls will re-enable once the current update finishes.
        </p>
      )}
    </>
  );

  if (startCollapsed) {
    const triggerLabel =
      label ?? (readOnly ? "Lifts you can log" : "Add a lift");

    return (
      <>
        <Button
          type="button"
          variant="outline"
          aria-expanded={galleryOpen}
          className={`${logFatActionClass} sm:col-start-1 sm:row-start-1`}
          onClick={() => {
            if (galleryOpen) clearSearch();
            setGalleryOpen((open) => !open);
          }}
        >
          {!readOnly && <Plus />}
          {triggerLabel}
          <ChevronDown
            className={`transition-transform ${galleryOpen ? "rotate-180" : ""} ${
              prefersReducedMotion ? "" : "duration-200"
            }`}
          />
        </Button>
        <AnimatePresence initial={false}>
          {galleryOpen && (
            <motion.div
              key="add-lift-gallery"
              initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, height: 0 }
              }
              transition={{
                duration: prefersReducedMotion ? 0 : 0.2,
                ease: "easeOut",
              }}
              className="overflow-hidden sm:col-span-full"
            >
              <div className="space-y-3 pt-1">
                {readOnly && readOnlyCta}
                {gallery}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  return (
    <section
      aria-labelledby={`${searchId}-heading`}
      className="w-full space-y-3"
    >
      <h2 id={`${searchId}-heading`} className="text-base font-semibold">
        {label ?? (readOnly ? "Lifts you can log" : "Add a lift")}
      </h2>
      {readOnly && readOnlyCta}
      {gallery}
    </section>
  );
}
