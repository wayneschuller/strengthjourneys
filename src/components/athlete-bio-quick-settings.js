/**
 * Compact athlete bio controls shared by nav, calculators, standards pages,
 * and analysis cards that need editable age, sex, or bodyweight context.
 */
import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { UnitChooser } from "@/components/unit-type-chooser";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AnimatePresence, motion } from "motion/react";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { RecordedBodyweightButton } from "@/components/recorded-bodyweight-button";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { cn } from "@/lib/utils";
import { Activity, X } from "lucide-react";

/**
 * Dropdown variant of the athlete bio settings panel, used in the nav bar.
 * Renders an icon button that opens a dropdown with age, sex, and bodyweight controls.
 */
export function AthleteBioQuickSettings() {
  const {
    age,
    setAge,
    bodyWeight,
    setBodyWeight,
    sex,
    setSex,
    isMetric,
    toggleIsMetric,
    bioDataIsDefault,
  } = useAthleteBio();

  // Give the user time to explore the site before drawing attention to this
  // button — the ring/ping only appear after a 10s grace period, not on load.
  const [attentionArmed, setAttentionArmed] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setAttentionArmed(true), 10000);
    return () => clearTimeout(id);
  }, []);
  // Only nudge lifters who have committed: signed in ("sheet" or "none") or
  // previewing an import. Anonymous visitors browsing the tools get the larger
  // inline bio prompts on those pages instead.
  const { dataSource } = useUserLiftingData();
  const hasCommitted = isOwnData(dataSource) || dataSource === "none";
  const showAttention = attentionArmed && bioDataIsDefault && hasCommitted;

  return (
    <DropdownMenu>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon"
                variant="outline"
                aria-label="Set athlete bio data"
                className={cn(
                  "relative",
                  showAttention && "ring-2 ring-amber-400/70",
                )}
              >
                <Activity className="h-4 w-4" />
                {showAttention && (
                  <span className="absolute -top-1 -right-1 flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>
            {bioDataIsDefault
              ? "Add your bio for personalized strength ratings"
              : "Edit your bio data"}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <DropdownMenuContent className="w-72">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span>Your bio data</span>
          {showAttention && (
            <Badge
              variant="secondary"
              className="animate-pulse text-[0.6rem] font-semibold tracking-wide uppercase"
            >
              Recommended
            </Badge>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="space-y-3 px-3 pt-2 pb-3 text-xs">
          <p className="text-muted-foreground text-[11px] leading-snug">
            Tell us your age, sex, and bodyweight and we&apos;ll tailor your
            strength levels and percentile ratings to you.
          </p>
          {/* Row 1: Age input + sex switch */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Label
                htmlFor="nav-athlete-age"
                className="text-muted-foreground text-xs font-normal"
              >
                Age
              </Label>
              <Input
                id="nav-athlete-age"
                type="number"
                min={13}
                max={100}
                value={age}
                onChange={(event) => {
                  const value = parseInt(event.target.value || "0", 10);
                  if (!Number.isNaN(value)) {
                    setAge(value);
                  }
                }}
                className="h-7 w-16 px-2 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground text-xs font-semibold">
                M
              </span>
              <Switch
                id="nav-athlete-sex-switch"
                checked={sex === "female"}
                onCheckedChange={(checked) =>
                  setSex(checked ? "female" : "male")
                }
                className="h-5 w-9 data-[state=checked]:bg-pink-500 data-[state=unchecked]:bg-blue-500 [&>[data-state=checked]]:!translate-x-3"
              />
              <span className="text-muted-foreground pl-1 text-xs font-semibold">
                F
              </span>
            </div>
          </div>

          {/* Row 2: Bodyweight slider with inline unit chooser */}
          <div className="space-y-2 pt-3">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="nav-athlete-bodyweight-slider"
                className="text-muted-foreground text-xs font-normal"
              >
                Bodyweight
              </Label>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{bodyWeight}</span>
                <UnitChooser
                  isMetric={isMetric}
                  onSwitchChange={toggleIsMetric}
                />
              </div>
            </div>
            <div className="pt-0.5">
              <Slider
                id="nav-athlete-bodyweight-slider"
                min={isMetric ? 40 : 90}
                max={isMetric ? 180 : 400}
                step={1}
                value={[bodyWeight]}
                onValueChange={(values) => setBodyWeight(values[0])}
                aria-label="Bodyweight"
              />
            </div>
            <RecordedBodyweightButton
              bodyWeight={bodyWeight}
              setBodyWeight={setBodyWeight}
            />
          </div>
          <p className="text-muted-foreground pt-1 text-[10px] leading-snug">
            Saved in this browser, not on our servers. If you share your profile
            with AI, it shapes your suggestions too. See our{" "}
            <a
              href="/privacy-policy.html"
              className="underline underline-offset-2"
            >
              privacy policy
            </a>
            .
          </p>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Larger slider-based athlete bio controls for pages where the bio data is a
 * primary part of the experience, such as standards and percentile tools.
 *
 * @param {Object} props
 * @param {Function} [props.onUnitChange] - Optional override for unit changes. Receives next isMetric boolean.
 * @param {string} [props.className] - Optional wrapper classes.
 * @param {boolean} [props.stacked] - Keep one column at every width, for dialogs. Leaves out the hint, which the dialog's own words cover.
 */
export function AthleteBioSliderSettings({
  onUnitChange,
  className,
  stacked = false,
}) {
  const {
    age,
    setAge,
    bodyWeight,
    setBodyWeight,
    sex,
    setSex,
    isMetric,
    toggleIsMetric,
    bioDataIsDefault,
  } = useAthleteBio();

  const handleUnitSwitch = onUnitChange ?? toggleIsMetric;
  const unit = isMetric ? "kg" : "lb";

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {bioDataIsDefault && !stacked && (
        <p className="text-muted-foreground text-center text-xs">
          Set your real details so the standards reflect your profile instead of
          the default starting values.
        </p>
      )}

      <div
        className={cn(
          "grid grid-cols-1",
          stacked
            ? "gap-6"
            : "gap-4 xl:grid-cols-[minmax(0,1.1fr)_auto_minmax(0,1.35fr)] xl:items-end",
        )}
      >
        <div className="flex flex-col gap-1.5">
          <div className="flex items-end justify-between gap-4">
            <Label
              htmlFor="page-athlete-age-slider"
              className="text-muted-foreground text-sm font-semibold tracking-wide uppercase"
            >
              Age
            </Label>
            <div className="text-2xl font-bold">{age}</div>
          </div>
          <Slider
            id="page-athlete-age-slider"
            min={13}
            max={100}
            step={1}
            value={[age]}
            onValueChange={(values) => setAge(values[0])}
            aria-label="Age"
          />
          <div className="text-muted-foreground flex justify-between text-xs">
            <span>13</span>
            <span>100</span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 xl:min-w-[15rem]">
          <div className="flex items-end justify-center">
            <Label className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
              Sex
            </Label>
          </div>
          <div className="flex items-center justify-center gap-3">
            <span className="text-muted-foreground text-sm font-semibold">
              M
            </span>
            <Switch
              aria-label="Sex"
              checked={sex === "female"}
              onCheckedChange={(checked) => setSex(checked ? "female" : "male")}
              className="h-6 w-11 data-[state=checked]:bg-pink-500 data-[state=unchecked]:bg-blue-500"
            />
            <span className="text-muted-foreground text-sm font-semibold">
              F
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div
            className={cn(
              "flex",
              stacked
                ? "items-end justify-between"
                : "flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
            )}
          >
            <Label
              htmlFor="page-athlete-bodyweight-slider"
              className="text-muted-foreground text-sm font-semibold tracking-wide uppercase"
            >
              Bodyweight
            </Label>
            <div className="flex items-center gap-3">
              <div className="text-2xl font-bold">
                {bodyWeight}
                <span className="text-muted-foreground ml-1 text-sm font-medium">
                  {unit}
                </span>
              </div>
              <UnitChooser
                isMetric={isMetric}
                onSwitchChange={handleUnitSwitch}
              />
            </div>
          </div>
          <Slider
            id="page-athlete-bodyweight-slider"
            min={isMetric ? 40 : 90}
            max={isMetric ? 180 : 400}
            step={1}
            value={[bodyWeight]}
            onValueChange={(values) => setBodyWeight(values[0])}
            aria-label="Bodyweight"
          />
          <div className="text-muted-foreground flex justify-between text-xs">
            <span>
              {isMetric ? 40 : 90}
              {unit}
            </span>
            <span>
              {isMetric ? 180 : 400}
              {unit}
            </span>
          </div>
          <RecordedBodyweightButton
            bodyWeight={bodyWeight}
            setBodyWeight={setBodyWeight}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Inline variant of the athlete bio settings panel, used inside the calculator's Big Four strength section.
 * Shows a bio summary line with an edit toggle that slides out compact age, sex, and bodyweight controls.
 * Auto-opens once on mount when bio data is genuinely at defaults (never set by the user).
 *
 * @param {Object} props
 * @param {string} [props.liftNote] - Optional extra context appended to the summary line (e.g. "lifting 239lb in each lift type").
 * @param {boolean} [props.forceStackedControls] - Render controls below the summary and allow wrapping within the parent width.
 * @param {string} [props.defaultBioPrompt] - Custom summary text shown when bio data is still default/unset.
 * @param {Function} [props.onUnitChange] - Optional override for unit changes. Receives the next isMetric boolean.
 * @param {boolean} [props.bodyweightOnly] - Only show bodyweight/unit context and controls.
 * @param {boolean} [props.compactBodyweightSummary] - Use a terse bodyweight summary for tight card headers.
 * @param {"right"|"down"} [props.expandDirection] - Direction controls open on wider screens.
 */
export function AthleteBioInlineSettings({
  liftNote,
  forceStackedControls = false,
  defaultBioPrompt,
  onUnitChange,
  bodyweightOnly = false,
  compactBodyweightSummary = false,
  expandDirection = "right",
}) {
  const {
    age,
    setAge,
    bodyWeight,
    setBodyWeight,
    sex,
    setSex,
    isMetric,
    toggleIsMetric,
    bioDataIsDefault,
    bodyWeightIsDefault,
  } = useAthleteBio();

  // Auto-open once bio data is genuinely at defaults (user has never personalised).
  // We use a ref to always hold the latest bioDataIsDefault value (refs update during render,
  // before effects run). The setTimeout(0) is a macrotask — it fires after all React renders
  // and effects for the current cycle have fully settled, so the ref reflects the real
  // post-localStorage value regardless of child-before-parent effect ordering.
  const [isOpen, setIsOpen] = useState(false);
  const needsBioAttention = bodyweightOnly
    ? bodyWeightIsDefault
    : bioDataIsDefault;
  const needsBioAttentionRef = useRef(needsBioAttention);
  useEffect(() => {
    needsBioAttentionRef.current = needsBioAttention;
  }, [needsBioAttention]);
  useEffect(() => {
    const id = setTimeout(() => {
      if (needsBioAttentionRef.current) setIsOpen(true);
    }, 0);
    return () => clearTimeout(id);
  }, []); // mount-only — setTimeout defers decision until localStorage has been read
  const unit = isMetric ? "kg" : "lb";

  // JSX bio summary — values are bolded, labels stay light
  const bioSummaryContent =
    bodyweightOnly && compactBodyweightSummary && !bodyWeightIsDefault ? (
      <>
        BW{" "}
        <strong className="text-foreground font-semibold">
          {bodyWeight}
          {unit}
        </strong>
      </>
    ) : bodyweightOnly && !bodyWeightIsDefault ? (
      <>
        Using current bodyweight{" "}
        <strong className="text-foreground font-semibold">
          {bodyWeight}
          {unit}
        </strong>{" "}
        for added-load estimates.
      </>
    ) : needsBioAttention && defaultBioPrompt ? (
      defaultBioPrompt
    ) : (
      <>
        Strength levels for a{" "}
        <strong className="text-foreground font-semibold">
          {bodyWeight}
          {unit}
        </strong>{" "}
        <strong className="text-foreground font-semibold">{sex}</strong>, age{" "}
        <strong className="text-foreground font-semibold">{age}</strong>
        {liftNote ? ` ${liftNote}` : ""}
        {bioDataIsDefault ? " · enter your details" : ""}.
      </>
    );

  const ageOnChange = (e) => {
    const v = parseInt(e.target.value || "0", 10);
    if (!isNaN(v)) setAge(v);
  };
  const bwOnChange = (e) => {
    const v = parseInt(e.target.value || "0", 10);
    if (!isNaN(v)) setBodyWeight(v);
  };
  const handleUnitSwitch = onUnitChange ?? toggleIsMetric;
  const opensDown = expandDirection === "down";

  return (
    <div
      className={cn(
        "flex flex-col gap-1",
        opensDown ? "items-end" : "items-center",
        forceStackedControls && "w-full",
      )}
    >
      {/* Row 1: bio summary + toggle button — always visible */}
      <div
        className={cn(
          "flex items-center gap-2",
          forceStackedControls && "w-full flex-wrap justify-center",
        )}
      >
        <p
          className={cn(
            "text-xs",
            needsBioAttention ? "text-amber-500" : "text-muted-foreground",
            opensDown && "text-right",
            forceStackedControls && "text-center",
          )}
        >
          {bioSummaryContent}
        </p>

        {/* Button — desktop controls float right of it; mobile controls appear below */}
        <div className="relative shrink-0">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setIsOpen((o) => !o)}
                  aria-label={isOpen ? "Close bio settings" : "Edit bio data"}
                  className={cn(
                    "relative h-7 w-7",
                    needsBioAttention && !isOpen && "ring-2 ring-amber-400/70",
                  )}
                >
                  {isOpen ? (
                    <X className="h-3.5 w-3.5" />
                  ) : (
                    <Activity className="h-3.5 w-3.5" />
                  )}
                  {needsBioAttention && !isOpen && (
                    <span className="absolute -top-1 -right-1 flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
                    </span>
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {bodyweightOnly
                  ? "Set bodyweight"
                  : "Set athlete age, weight, and sex"}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {/* Desktop: controls float beside the button; compact header variant opens downward. */}
          <AnimatePresence>
            {isOpen && !forceStackedControls && (
              <motion.div
                className={cn(
                  "absolute z-20 items-center gap-x-2 whitespace-nowrap",
                  opensDown
                    ? "border-border bg-popover top-full right-0 mt-1 flex rounded-md border p-2 shadow-md"
                    : "top-1/2 left-full ml-2 hidden -translate-y-1/2 xl:flex",
                )}
                initial={
                  opensDown ? { opacity: 0, y: -4 } : { opacity: 0, x: -8 }
                }
                animate={
                  opensDown ? { opacity: 1, y: 0 } : { opacity: 1, x: 0 }
                }
                exit={opensDown ? { opacity: 0, y: -4 } : { opacity: 0, x: -8 }}
                transition={{ duration: 0.15 }}
              >
                {!bodyweightOnly && (
                  <>
                    <Label
                      htmlFor="inline-bio-age"
                      className="text-muted-foreground text-xs"
                    >
                      Age
                    </Label>
                    <Input
                      id="inline-bio-age"
                      type="number"
                      min={13}
                      max={100}
                      value={age}
                      onChange={ageOnChange}
                      className="h-7 w-16 px-2 text-xs"
                    />
                    <span className="text-muted-foreground text-xs font-semibold">
                      M
                    </span>
                    <Switch
                      id="inline-bio-sex"
                      checked={sex === "female"}
                      onCheckedChange={(c) => setSex(c ? "female" : "male")}
                      className="h-5 w-9 data-[state=checked]:bg-pink-500 data-[state=unchecked]:bg-blue-500 [&>[data-state=checked]]:!translate-x-3"
                    />
                    <span className="text-muted-foreground text-xs font-semibold">
                      F
                    </span>
                  </>
                )}
                <Input
                  type="number"
                  min={isMetric ? 40 : 90}
                  max={isMetric ? 180 : 400}
                  value={bodyWeight}
                  onChange={bwOnChange}
                  className="h-7 w-20 px-2 text-xs"
                />
                <UnitChooser
                  isMetric={isMetric}
                  onSwitchChange={handleUnitSwitch}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Mobile: controls appear on the next row, centred */}
      <AnimatePresence>
        {isOpen && !opensDown && (
          <motion.div
            className={cn(
              "items-center justify-center gap-x-2 gap-y-2",
              forceStackedControls
                ? "flex w-full flex-wrap justify-center"
                : "flex xl:hidden",
            )}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
          >
            {!bodyweightOnly && (
              <>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground text-xs">Age</span>
                  <Input
                    aria-label="Age"
                    type="number"
                    min={13}
                    max={100}
                    value={age}
                    onChange={ageOnChange}
                    className="h-7 w-16 px-2 text-xs"
                  />
                </div>

                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="text-muted-foreground text-xs font-semibold">
                    M
                  </span>
                  <Switch
                    aria-label="Sex"
                    checked={sex === "female"}
                    onCheckedChange={(c) => setSex(c ? "female" : "male")}
                    className="h-5 w-9 data-[state=checked]:bg-pink-500 data-[state=unchecked]:bg-blue-500 [&>[data-state=checked]]:!translate-x-3"
                  />
                  <span className="text-muted-foreground text-xs font-semibold">
                    F
                  </span>
                </div>
              </>
            )}

            <div className="flex items-center gap-2">
              <Input
                aria-label="Bodyweight"
                type="number"
                min={isMetric ? 40 : 90}
                max={isMetric ? 180 : 400}
                value={bodyWeight}
                onChange={bwOnChange}
                className="h-7 w-20 px-2 text-xs"
              />
              <UnitChooser
                isMetric={isMetric}
                onSwitchChange={handleUnitSwitch}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
