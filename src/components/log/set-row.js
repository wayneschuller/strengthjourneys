/**
 * Editable set row for the session log.
 * Holds only what is being typed. The `set` it is given already carries every
 * change the lifter has made, saved or still on its way to the sheet, so the
 * row draws it as it is and reports each committed field through `onUpdate`.
 * A set of 0 reps is a missed attempt (lib/missed-sets.js): a faint red card
 * with a red "Missed" tag before its note.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { motion, useReducedMotion } from "motion/react";
import { Loader2, Trash2, Trophy, Medal } from "lucide-react";

import { getCelebrationStyles } from "@/lib/celebration";
import { getVideoSourceMeta } from "@/lib/video-thumbnails";
import { getSetIdentityKey } from "@/lib/pr-ranking";
import {
  MISSED_SET_LABEL,
  formatSetText,
  isMissedSet,
} from "@/lib/missed-sets";
import { getDisplayWeight } from "@/lib/processing-utils";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { getLiftDetailUrl } from "@/components/lift-type-indicator";
import { parseWeightInput } from "@/components/log/sheet-snapshot-utils";
import { CelebrationReveal } from "@/components/log/celebration-reveal";
import { VideoLinkButton } from "@/components/log/video-link-button";
import {
  AttachVideoLinkButton,
  SetVideoMenu,
} from "@/components/log/set-video-menu";
import { VideoSourceIcon } from "@/components/log/video-source-icon";
import { UnitLabel } from "@/components/log/unit-label";
import { CustomSetDraftRow } from "@/components/log/custom-set-draft-row";

const WARMUP_FRACTION = 0.6;

// --- Set row (click-to-edit) ---
// Layout: [reps] @ [weight][unit]  [notes flex-1]  [PR]

export function SetRow({
  set,
  isMetric,
  prMeta,
  celebration,
  isActiveCelebration,
  shouldPassiveAnimate,
  passiveDelay = 0,
  onUpdate,
  onDelete,
  isDeleteDisabled = false,
  strengthBadge,
  strengthTooltip = null,
  progressionBadge = null,
  usedSessionUrls,
  onSessionUrlAccepted,
  onSessionUrlReleased,
  reserveVideoSlot = false,
  weightFraction = null,
}) {
  const { toast } = useToast();
  const isReadOnly = !onUpdate;
  const [editingReps, setEditingReps] = useState(false);
  const [editingWeight, setEditingWeight] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  // Which field a phone tap opened the whole-set editor on, or null.
  const [phoneEditField, setPhoneEditField] = useState(null);
  const [draftReps, setDraftReps] = useState(String(set.reps ?? ""));
  const [draftWeight, setDraftWeight] = useState(String(set.weight ?? ""));
  const [draftNotes, setDraftNotes] = useState(set.notes ?? "");
  const isHoveredRef = useRef(false);
  // A video link found on the clipboard while the pointer rests on this row.
  const [offeredUrl, setOfferedUrl] = useState(null);
  const [justAttached, setJustAttached] = useState(false);
  const cancelledEditRef = useRef(false);
  const prefUnit = isMetric ? "kg" : "lb";
  const unitMismatch = set.unitType && set.unitType !== prefUnit;

  // Keep drafts in sync if SWR refreshes parsedData
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- draft state intentionally tracks external SWR refreshes
    setDraftReps(String(set.reps ?? ""));
  }, [set.reps]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- draft state intentionally tracks external SWR refreshes
    setDraftWeight(String(set.weight ?? ""));
  }, [set.weight]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- draft state intentionally tracks external SWR refreshes
    setDraftNotes(set.notes ?? "");
  }, [set.notes]);

  const displayReps = set.reps;
  const isMissed = isMissedSet(set);
  const missedTag = isMissed ? (
    <span className="border-destructive/40 bg-destructive/10 text-destructive mr-2 inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold">
      {MISSED_SET_LABEL}
    </span>
  ) : null;
  const displayWeight = set.weight;
  const displayNotes = set.notes ?? "";
  const displayUrl = set.URL ?? "";
  const rankingSummary = prMeta?.message ?? null;
  const rankingBadges = prMeta?.badges?.length
    ? prMeta.badges
    : rankingSummary
      ? [
          {
            scope: prMeta?.scope ?? prMeta?.status ?? null,
            message: rankingSummary,
          },
        ]
      : [];
  const hasRankingBadges = rankingBadges.length > 0;
  const rankingBadgeMaxClass = "max-w-[10.5rem]";
  const celebrationStyles = getCelebrationStyles({
    ...celebration,
    scope: prMeta?.scope ?? null,
  });
  // Each commit is queued for the sheet the moment it is made. Reps then
  // weight on one row, or a run of spinner clicks, still go out as a single
  // write: the sync queue folds changes to a row together while they wait.
  function commitReps() {
    if (cancelledEditRef.current) return;
    setEditingReps(false);
    const parsed = parseInt(draftReps, 10);
    if (!isNaN(parsed) && parsed !== set.reps) onUpdate?.({ reps: parsed });
  }

  function commitWeight() {
    if (cancelledEditRef.current) return;
    setEditingWeight(false);
    const num = parseWeightInput(draftWeight);
    if (!isNaN(num) && num !== set.weight) onUpdate?.({ weight: num });
  }

  function commitNotes() {
    const trimmed = draftNotes.trim();
    if (trimmed !== displayNotes.trim()) onUpdate?.({ notes: trimmed });
  }

  function commitUrl(value) {
    const trimmed = value.trim();
    if (trimmed === displayUrl.trim()) return;
    if (trimmed) onSessionUrlAccepted?.(trimmed);
    onUpdate?.({ url: trimmed });
  }

  // Tab walks one row as a single form: reps, weight, notes, each field
  // saving as it is left. Without this, Tab from an open field landed on
  // the next field's idle button and needed Enter to open it.
  function cancelNumberEdit() {
    // Some browsers fire blur as the input unmounts, which would save the
    // very edit being abandoned.
    cancelledEditRef.current = true;
    setDraftReps(String(displayReps ?? ""));
    setDraftWeight(String(displayWeight ?? ""));
    setEditingReps(false);
    setEditingWeight(false);
  }

  // The toast outlives the render that raised it, so Undo reaches the row's
  // current commit function instead of the one it closed over.
  const commitUrlRef = useRef(commitUrl);
  useEffect(() => {
    commitUrlRef.current = commitUrl;
  });

  // A one-click attach: the mark spinning into its slot is the confirmation,
  // and its menu has Remove for a link that landed on the wrong set.
  function attachCopiedUrl(url) {
    commitUrl(url);
    setJustAttached(true);
    // Cleared on a timer as well as on animation end, which never fires
    // when reduced motion leaves the animation out.
    setTimeout(() => setJustAttached(false), 1300);
  }

  function copyVideoLink() {
    navigator.clipboard
      ?.writeText(displayUrl)
      .then(() => toast({ title: "Video link copied", duration: 3000 }))
      .catch(() => {});
  }

  // Removing frees the link for another set, and Undo puts it straight back.
  function removeVideoLink() {
    const removedUrl = displayUrl;
    if (!removedUrl) return;
    commitUrl("");
    onSessionUrlReleased?.(removedUrl);
    toast({
      title: "Video link removed",
      description: `Taken off ${formatSetText({ reps: displayReps, weight: displayWeight, unit: set.unitType ?? "" })}.`,
      duration: 8000,
      action: (
        <ToastAction
          altText="Put the video link back"
          onClick={() => {
            commitUrlRef.current(removedUrl);
          }}
        >
          Undo
        </ToastAction>
      ),
    });
  }

  // The link's own menu is the only place it is edited. Emptying the field
  // there is a removal, and a replaced link is free for another set again.
  function saveEditedVideoLink(nextUrl) {
    if (!nextUrl) {
      removeVideoLink();
      return;
    }
    const previousUrl = displayUrl;
    if (nextUrl === previousUrl) return;
    commitUrl(nextUrl);
    if (previousUrl) onSessionUrlReleased?.(previousUrl);
  }

  function closeNotesEdit() {
    setEditingNotes(false);
    commitNotes();
  }

  // One tap attaches the link sitting on the clipboard, which is where a
  // video's share link lands. It answers false for anything else on the
  // clipboard, a link already used this session, or a browser that keeps the
  // clipboard to itself, and the button then opens a field to paste into.
  async function attachCopiedLink() {
    let copied = "";
    try {
      copied = (await navigator.clipboard.readText())?.trim() ?? "";
    } catch {
      copied = "";
    }
    if (
      copied &&
      !/\s/.test(copied) &&
      isHttpUrl(copied) &&
      !usedSessionUrls?.has(copied)
    ) {
      attachCopiedUrl(copied);
      return true;
    }
    return false;
  }

  // Hovering a set with no video looks at the clipboard and, if a video link
  // is waiting there, offers to attach it. Only where clipboard access is
  // already granted (Chrome and Edge, after the first paste here): a hover
  // must never raise a permission prompt, so other browsers stay quiet and
  // keep the link icon.
  async function offerCopiedLinkOnHover() {
    isHoveredRef.current = true;
    if (isReadOnly || displayUrl || editingNotes) return;
    // A tap fires mouseenter too, and the offer is drawn for a pointer.
    if (!window.matchMedia("(hover: hover) and (min-width: 768px)").matches)
      return;
    try {
      const permission = await navigator.permissions.query({
        name: "clipboard-read",
      });
      if (permission.state !== "granted") return;
      const copied = (await navigator.clipboard.readText())?.trim() ?? "";
      const source = /\s/.test(copied) ? null : getVideoSourceMeta(copied);
      // An unrecognised host is not worth interrupting for.
      const qualifies =
        source && source.kind !== "other" && !usedSessionUrls?.has(copied);
      if (isHoveredRef.current) setOfferedUrl(qualifies ? copied : null);
    } catch {
      // No clipboard access here; the link icon still works.
    }
  }

  function endHoverOffer() {
    isHoveredRef.current = false;
    setOfferedUrl(null);
  }

  function acceptOfferedUrl() {
    if (!offeredUrl) return;
    attachCopiedUrl(offeredUrl);
    setOfferedUrl(null);
  }

  function openNotesEdit() {
    if (openPhoneEditor("notes")) return;
    setEditingNotes(true);
  }

  // On a phone a tap on any part of the set opens the same panel as adding
  // one: big fields and plain Cancel and Save set buttons, saved as one
  // change. A pointer keeps the quicker inline edit, field by field.
  function openPhoneEditor(field) {
    if (window.matchMedia("(min-width: 768px)").matches) return false;
    setPhoneEditField(field);
    return true;
  }

  function savePhoneEdit({ reps, weight, notes }) {
    setPhoneEditField(null);
    const patch = {};
    if (reps !== set.reps) patch.reps = reps;
    if (weight !== set.weight) patch.weight = weight;
    if (notes.trim() !== displayNotes.trim()) patch.notes = notes.trim();
    if (Object.keys(patch).length) onUpdate?.(patch);
  }

  const videoSource = useMemo(
    () => getVideoSourceMeta(displayUrl),
    [displayUrl],
  );
  // An editable row always keeps the slot: it holds the add-video button
  // until there is a link to show.
  const showVideoSlot = reserveVideoSlot || Boolean(videoSource) || !isReadOnly;
  const hasBadges = Boolean(strengthBadge) || Boolean(progressionBadge);
  // A pending set keeps its badges and puts a spinner the trash button's size
  // where the trash goes, so the card stays the same height when it lands.
  const pendingMark = (
    <span className="inline-flex p-1">
      <Loader2 className="text-muted-foreground/70 h-3.5 w-3.5 animate-spin" />
    </span>
  );
  const offeredSource =
    offeredUrl && !displayUrl && !editingNotes
      ? getVideoSourceMeta(offeredUrl)
      : null;
  // The copied link's own mark, shown faint and swaying in the spot the real
  // one will take, with the instruction held open beside it.
  const offerGhost = offeredSource ? (
    <TooltipProvider delayDuration={0}>
      <Tooltip open>
        <TooltipTrigger asChild>
          <button
            type="button"
            // CSS sway for the same reason as the landing: see below.
            className="border-primary/60 bg-card hover:bg-accent hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-dashed shadow-sm motion-safe:animate-[log-video-offer_1.3s_ease-in-out_infinite] md:inline-flex"
            onClick={acceptOfferedUrl}
            aria-label={`Save the ${offeredSource.name} link you copied to this set`}
          >
            <VideoSourceIcon
              source={offeredSource}
              className="h-[18px] w-[18px] opacity-55"
            />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">
          <p>{`Click to save the ${offeredSource.name} link you copied to this set`}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ) : null;
  const attachButton =
    !isReadOnly && !displayUrl ? (
      <AttachVideoLinkButton
        onAttachCopied={attachCopiedLink}
        onSave={commitUrl}
      />
    ) : null;
  // Sets well under the day's heaviest are the way up to it, so their
  // numbers sit back and the working sets carry the list.
  const reducedMotion = useReducedMotion();
  const warmupClass =
    weightFraction !== null && weightFraction < WARMUP_FRACTION
      ? "opacity-60 focus-within:opacity-100 hover:opacity-100"
      : "";
  const metaBadgeClassName = "h-8 rounded-full px-3 text-xs font-semibold";

  return (
    <motion.div
      className={cn(
        "group relative py-3",
        // Each set is its own card: a hairline divider alone did not show
        // where one set ends and the next begins, least of all on a phone
        // where the numbers, note and badge row stack tall.
        "border-border/60 rounded-xl border px-3",
        !celebrationStyles.rowClassName &&
          (isMissed ? "border-destructive/25 bg-destructive/5" : "bg-card"),
        !isMissed &&
          weightFraction === 1 &&
          !celebrationStyles.rowClassName &&
          "border-[color-mix(in_srgb,var(--lift-color)_36%,var(--border))] bg-[color-mix(in_srgb,var(--lift-color)_5%,var(--card))]",
        celebrationStyles.rowClassName,
        celebrationStyles.rowClassName && "mx-0 rounded-xl",
      )}
      onMouseEnter={offerCopiedLinkOnHover}
      onMouseLeave={endHoverOffer}
      initial={shouldPassiveAnimate ? { opacity: 0, y: 12 } : false}
      animate={{
        opacity: 1,
        y: 0,
        boxShadow: isActiveCelebration
          ? [
              "0 0 0 rgba(0,0,0,0)",
              prMeta?.scope === "lifetime"
                ? "0 0 0 2px rgba(251,191,36,0.35), 0 18px 40px -22px rgba(245,158,11,0.8)"
                : "0 0 0 2px rgba(96,165,250,0.28), 0 18px 40px -22px rgba(59,130,246,0.75)",
              "0 0 0 rgba(0,0,0,0)",
            ]
          : "0 0 0 rgba(0,0,0,0)",
      }}
      transition={{
        opacity: shouldPassiveAnimate
          ? { duration: 0.28, delay: passiveDelay, ease: "easeOut" }
          : { duration: 0.18, ease: "easeOut" },
        y: shouldPassiveAnimate
          ? { duration: 0.32, delay: passiveDelay, ease: "easeOut" }
          : { duration: 0.18, ease: "easeOut" },
        boxShadow: { duration: 0.6, ease: "easeOut" },
      }}
    >
      {set._pending && !reducedMotion && !shouldPassiveAnimate && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[var(--lift-color)]"
          initial={{ opacity: 0.16 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
        />
      )}
      {phoneEditField && (
        <CustomSetDraftRow
          liftType={set.liftType}
          unitType={set.unitType}
          defaultWeight={displayWeight}
          defaultNotes={displayNotes}
          initialReps={displayReps ?? ""}
          initialWeight={displayWeight ?? ""}
          focusField={phoneEditField}
          submitLabel="Save set"
          onCommit={savePhoneEdit}
          onCancel={() => setPhoneEditField(null)}
          onDelete={
            onDelete && !set._pending
              ? () => {
                  setPhoneEditField(null);
                  onDelete();
                }
              : undefined
          }
          isDeleteDisabled={isDeleteDisabled}
        />
      )}
      {/* Main row: reps@weight + notes + desktop meta rail. On a phone the
          notes drop under the numbers so both get a full-width, thumb-sized
          target; from md up they sit beside them as before. */}
      <div
        className={cn(
          "flex flex-col gap-1 md:flex-row md:items-center md:gap-4",
          phoneEditField && "hidden",
        )}
      >
        {/* Reps @ Weight unit — tight visual unit.
            Every part of this cluster is a fixed width, so the notes column
            starts at the same x on every row. min-w is not enough: a wide
            value like 132.5 outgrows it and drags that row's notes right. */}
        <div className="flex shrink-0 items-center">
          <div className={cn("w-20 md:w-9", warmupClass)}>
            {editingReps && !isReadOnly ? (
              <input
                // Text, not number, as in CustomSetDraftRow: spinner arrows
                // clip a two digit rep count. md:w-9 matches the fixed slot so
                // editing never pushes into the "@".
                type="text"
                inputMode="numeric"
                className="border-primary h-14 w-20 rounded-sm border px-2 py-0.5 text-right text-3xl font-semibold tabular-nums focus:outline-none md:h-auto md:w-9 md:px-0.5 md:text-2xl"
                title="0 reps logs a missed attempt"
                value={draftReps}
                onChange={(e) =>
                  setDraftReps(e.target.value.replace(/\D/g, "").slice(0, 3))
                }
                onBlur={commitReps}
                onFocus={(e) => {
                  cancelledEditRef.current = false;
                  e.currentTarget.select();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitReps();
                  } else if (e.key === "Tab" && !e.shiftKey) {
                    e.preventDefault();
                    commitReps();
                    setEditingWeight(true);
                  } else if (e.key === "Escape") {
                    cancelNumberEdit();
                  }
                }}
                autoFocus
              />
            ) : isReadOnly ? (
              <div className="text-foreground/80 w-full py-0.5 text-right text-3xl font-semibold tabular-nums md:text-2xl">
                {displayReps}
              </div>
            ) : (
              <button
                className="hover:bg-muted/60 min-h-14 w-full rounded-sm py-0.5 text-right text-3xl font-semibold tabular-nums md:min-h-0 md:text-2xl"
                onClick={() => {
                  if (openPhoneEditor("reps")) return;
                  cancelledEditRef.current = false;
                  setEditingReps(true);
                }}
              >
                {displayReps}
              </button>
            )}
          </div>
          <span
            className={cn(
              "text-muted-foreground mx-2 text-xl md:mx-0.5 md:text-lg",
              warmupClass,
            )}
          >
            @
          </span>
          {/* Weight and unit share one fixed box, wide enough for a four digit
              weight with a decimal. The unit still hugs the number rather than
              floating at the far edge. */}
          <div
            className={cn(
              "flex w-40 shrink-0 items-center md:w-28",
              warmupClass,
            )}
          >
            {editingWeight && !isReadOnly ? (
              <input
                type="text"
                inputMode="decimal"
                className="border-primary h-14 w-32 rounded-sm border px-2 py-0.5 text-3xl font-semibold tabular-nums focus:outline-none md:h-auto md:w-24 md:px-1 md:text-2xl"
                value={draftWeight}
                onChange={(e) => setDraftWeight(e.target.value)}
                onBlur={commitWeight}
                onFocus={(e) => {
                  cancelledEditRef.current = false;
                  e.currentTarget.select();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitWeight();
                  } else if (e.key === "Tab") {
                    e.preventDefault();
                    commitWeight();
                    if (e.shiftKey) setEditingReps(true);
                    else openNotesEdit();
                  } else if (e.key === "Escape") {
                    cancelNumberEdit();
                  }
                }}
                autoFocus
              />
            ) : isReadOnly ? (
              <div className="text-foreground/80 py-0.5 text-left text-3xl font-semibold tabular-nums md:text-2xl">
                {displayWeight}
              </div>
            ) : (
              <button
                className="hover:bg-muted/60 min-h-14 rounded-sm py-0.5 pr-2 text-left text-3xl font-semibold tabular-nums md:min-h-0 md:pr-0 md:text-2xl"
                onClick={() => {
                  if (openPhoneEditor("weight")) return;
                  cancelledEditRef.current = false;
                  setEditingWeight(true);
                }}
              >
                {displayWeight}
              </button>
            )}
            <UnitLabel unitType={set.unitType} mismatch={unitMismatch} />
          </div>

          {/* Video mark — the clip belongs to the set, so it rides with the
              numbers rather than crowding the badge rail on the right. The
              slot is reserved for every row of a lift that has any video at
              all, and for every row that can take one, which keeps the marks
              in one clean vertical line and stops notes reflowing between
              filmed and unfilmed sets. */}
          {showVideoSlot && (
            <div className="flex w-8 shrink-0 justify-center">
              {offeredSource ? (
                offerGhost
              ) : !displayUrl ? (
                attachButton
              ) : (
                <div
                  // A link that has just landed spins in, overshoots and
                  // settles with a wobble (log-video-landed in celebration.js).
                  // Plain CSS on purpose: the page's AnimatePresence runs with
                  // initial={false}, which silences the mount animation of
                  // every motion element that appears inside a lift card.
                  className={
                    justAttached
                      ? "motion-safe:animate-[log-video-landed_1.1s_ease-out]"
                      : undefined
                  }
                  onAnimationEnd={() => setJustAttached(false)}
                >
                  {isReadOnly || !videoSource ? (
                    <VideoLinkButton url={displayUrl} source={videoSource} />
                  ) : (
                    <SetVideoMenu
                      url={displayUrl}
                      source={videoSource}
                      onSave={saveEditedVideoLink}
                      onCopy={copyVideoLink}
                      onRemove={removeVideoLink}
                      // The pointer is still parked on the mark it just
                      // clicked, and a menu opening there would upstage the
                      // landing.
                      suppressHover={justAttached}
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Notes — flex-1, tap to edit. The video link is edited from its
            own menu on the mark, not here. */}
        <div className="min-w-0 flex-1 md:max-w-[calc(100%-18rem)]">
          {editingNotes && !isReadOnly ? (
            <input
              type="text"
              // 16px on a phone: smaller and iOS zooms the page on focus.
              className="border-input text-muted-foreground focus:border-primary min-h-11 w-full border-b bg-transparent py-2 text-base focus:outline-none md:min-h-0 md:py-0.5 md:text-xs"
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              onBlur={closeNotesEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") {
                  e.preventDefault();
                  closeNotesEdit();
                } else if (e.key === "Tab" && e.shiftKey) {
                  e.preventDefault();
                  closeNotesEdit();
                  setEditingWeight(true);
                }
              }}
              onPaste={(e) => {
                // A link pasted into the note is the video for this set.
                // File it as the link and save it at once, unless the set
                // already has one, where a paste stays a plain paste.
                const pasted = e.clipboardData?.getData("text")?.trim() ?? "";
                if (displayUrl) return;
                if (/\s/.test(pasted) || !isHttpUrl(pasted)) return;
                e.preventDefault();
                commitUrl(pasted);
              }}
              placeholder="notes..."
              autoFocus
            />
          ) : (
            <div className="space-y-0.5">
              {isReadOnly ? (
                <div className="text-muted-foreground w-full text-left text-sm md:text-[13px]">
                  {missedTag}
                  {displayNotes}
                </div>
              ) : (
                <button
                  className="text-muted-foreground hover:text-foreground min-h-10 w-full text-left text-sm md:min-h-0 md:text-[13px]"
                  onClick={openNotesEdit}
                >
                  {missedTag}
                  {displayNotes || "notes..."}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="hidden w-[17rem] shrink-0 items-center justify-end gap-2 md:flex">
          <div className="ml-auto flex items-center gap-2">
            {strengthBadge && (
              <TooltipProvider delayDuration={0}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex">{strengthBadge}</span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    {strengthTooltip}
                    <p
                      className={
                        strengthTooltip ? "mt-1 opacity-70" : undefined
                      }
                    >
                      Click for {set.liftType} strength levels
                    </p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            <span className="inline-flex flex-col items-end gap-1">
              {hasRankingBadges &&
                rankingBadges.map((badge) => (
                  <PrRankBadge
                    key={`${badge.scope}-${badge.message}`}
                    badge={badge}
                    liftType={set.liftType}
                    animationKey={`desktop-rank-${getSetIdentityKey(set)}-${badge.message}`}
                    className={cn(metaBadgeClassName, rankingBadgeMaxClass)}
                  />
                ))}
              {progressionBadge && (
                <ProgressionBadge
                  badge={progressionBadge}
                  liftType={set.liftType}
                  isMetric={isMetric}
                  className={cn(metaBadgeClassName, rankingBadgeMaxClass)}
                />
              )}
            </span>
          </div>
          {set._pending
            ? pendingMark
            : onDelete && (
                <TooltipProvider delayDuration={0}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        className="text-muted-foreground/60 hover:text-destructive disabled:text-muted-foreground/40 disabled:hover:text-muted-foreground/40 rounded-sm p-1 transition-colors disabled:cursor-not-allowed md:opacity-0 md:group-hover:opacity-100 disabled:md:opacity-35"
                        onClick={onDelete}
                        disabled={isDeleteDisabled}
                        aria-label="Delete set"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      <p>Delete set</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
        </div>
      </div>

      {/* Mobile: badges + ranking on a second row. Delete lives in the
          phone edit panel, a tap on the set away. */}
      {!phoneEditField && (hasBadges || hasRankingBadges || set._pending) && (
        <div className="mt-1 flex flex-wrap items-center gap-2 md:hidden">
          {strengthBadge && (
            <TooltipProvider delayDuration={0}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">{strengthBadge}</span>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {strengthTooltip}
                  <p
                    className={strengthTooltip ? "mt-1 opacity-70" : undefined}
                  >
                    Click for {set.liftType} strength levels
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {hasRankingBadges &&
            rankingBadges.map((badge) => (
              <PrRankBadge
                key={`${badge.scope}-${badge.message}`}
                badge={badge}
                liftType={set.liftType}
                animationKey={`mobile-rank-${getSetIdentityKey(set)}-${badge.message}`}
                className={cn(metaBadgeClassName, "max-w-full")}
              />
            ))}
          {progressionBadge && (
            <ProgressionBadge
              badge={progressionBadge}
              liftType={set.liftType}
              isMetric={isMetric}
              className={cn(metaBadgeClassName, "max-w-full")}
            />
          )}
          {set._pending && <span className="ml-auto">{pendingMark}</span>}
        </div>
      )}
    </motion.div>
  );
}

// A PR badge opens the lift's rep PRs; its tooltip carries the record it
// passed or the one it is chasing.
function PrRankBadge({ badge, liftType, animationKey, className }) {
  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            href={getLogPRBadgeHref(liftType, badge)}
            className="inline-flex"
          >
            <CelebrationReveal animationKey={animationKey}>
              <Badge
                variant="outline"
                className={cn(className, getPrToneClass(badge))}
              >
                {badge.rank === 0 &&
                  (badge.scope === "lifetime" ? (
                    <Trophy aria-hidden className="mr-1 size-3.5 shrink-0" />
                  ) : (
                    <Medal aria-hidden className="mr-1 size-3.5 shrink-0" />
                  ))}
                <span className="truncate">
                  {badge.rank === 0 && badge.emoji
                    ? badge.message.replace(badge.emoji, "").trim()
                    : badge.message}
                </span>
              </Badge>
            </CelebrationReveal>
          </Link>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-[16rem]">
          {badge.detail && <p>{badge.detail}</p>}
          <p className={badge.detail ? "mt-1 opacity-70" : undefined}>
            {getLogPRBadgeTooltip(liftType)}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// Says which set this one moved past, and opens the lift's progress chart.
function ProgressionBadge({ badge, liftType, isMetric, className }) {
  const { previousSet, previousDate } = badge;
  const { value, unit } = getDisplayWeight(previousSet, isMetric);
  const dateLabel = new Date(`${previousDate}T00:00:00`).toLocaleDateString(
    "en-US",
    { month: "short", day: "numeric" },
  );
  const href = getLiftDetailUrl(liftType, "#progress-chart");
  const pill = (
    <Badge
      variant="outline"
      className={cn(
        className,
        "text-foreground border-[color-mix(in_srgb,var(--lift-color)_35%,var(--border))] bg-[color-mix(in_srgb,var(--lift-color)_10%,transparent)]",
      )}
    >
      <span className="truncate">{badge.message}</span>
    </Badge>
  );

  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          {href ? (
            <Link href={href} className="inline-flex">
              {pill}
            </Link>
          ) : (
            <span className="inline-flex">{pill}</span>
          )}
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-[18rem]">
          <p>
            Beats {previousSet.reps}@{value}
            {unit} from {dateLabel}
          </p>
          {badge.streak >= 2 && (
            <p className="mt-1">
              Up {badge.streak} sessions running:{" "}
              {formatProgressionChain(badge.chain, isMetric)}
            </p>
          )}
          {href && (
            <p className="mt-1 opacity-70">
              Click for the {liftType} progress chart
            </p>
          )}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// The staircase, newest last. A long run keeps its latest steps.
const CHAIN_STEPS_SHOWN = 6;

function formatProgressionChain(chain, isMetric) {
  const steps = chain.slice(-CHAIN_STEPS_SHOWN).map((entry) => {
    const { value, unit } = getDisplayWeight(entry, isMetric);
    return { text: `${entry.reps}@${value}`, unit };
  });
  const lastUnit = steps.at(-1)?.unit ?? "";
  const body = steps.map(({ text }) => text).join(" → ");
  return `${chain.length > CHAIN_STEPS_SHOWN ? "… → " : ""}${body}${lastUnit}`;
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function getLogPRBadgeHref(liftType, badge) {
  return getLiftDetailUrl(liftType, "#lift-prs", {
    prScope: badge?.scope,
    prReps: badge?.reps,
  });
}

function getLogPRBadgeTooltip(liftType) {
  if (!liftType) return "Click for rep PRs";
  return `Click for ${liftType} rep PRs`;
}

function getPrToneClass({ scope, rank }) {
  if (rank === 0 && scope === "lifetime")
    return "border-amber-400/55 bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-200";
  if (rank === 0 && scope === "yearly")
    return "border-slate-400/55 bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100";
  if (scope === "lifetime") return "text-amber-600";
  if (scope === "yearly") return "text-blue-500";
  return "text-muted-foreground";
}
