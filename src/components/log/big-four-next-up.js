/**
 * "Your next lift": the big four ordered by what the athlete is due to train,
 * each with last time's top set and one linear-progression step up. A new
 * athlete sees their guided session instead (see lib/guided-start.js), fitted
 * to what they've logged so far.
 *
 * Deliberately not a gallery. The lift explorer and the add-lift picker are
 * grids of drawings to browse; this is a short list of instructions to act on
 * right now, so it leads with the lift name and the number to hit. `featured`
 * is four equal cards with the most due one quietly marked, since the choice
 * is always the athlete's. `compact` is a two-up list for tighter cards.
 *
 * An AI suggestion for today is different:
 * the AI writes the session, so only its two or three lifts are cards, in its
 * order, each with its target and reason. The choice stays the athlete's
 * through the lift gallery under the cards, which then holds every other lift.
 *
 * The plan comes from useNextLiftPlan. Pass `onStart` to start the lift in
 * place, or `getHref` to link to it from elsewhere.
 */

import { CoachVote } from "@/components/log/coach-vote";
import { useMemo } from "react";
import Link from "next/link";
import { useReadLocalStorage } from "usehooks-ts";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  LiftArtwork,
  LiftArtworkImage,
  getLiftArtwork,
} from "@/components/lift-artwork";
import { useLiftColors } from "@/hooks/use-lift-colors";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { getDefaultBarbellWeight } from "@/lib/barbell-defaults";
import { shiftYmd } from "@/lib/date-utils";
import { describeGuidedPlan } from "@/lib/guided-start";
import { getSuggestedNextSession } from "@/lib/next-session";
import { isRememberedBest } from "@/lib/remembered-bests";
import { getCuratedLift } from "@/lib/lifts/lift-registry";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { useCoachPlan } from "@/hooks/use-coach-plan";
import { useGuidedWords } from "@/hooks/use-guided-words";
import {
  LOG_COACH_PRIMARY_MODEL_ID,
  SHOW_LOG_COACH_MODEL_NAMES,
  getLogCoachModelShortLabel,
} from "@/lib/ai/log-coach-models";
import {
  describeWorkSets,
  formatNextUpSet,
  getNextLiftPlan,
} from "@/components/log/big-four-next-up-utils";

/**
 * The next-lift plan for a date, with the athlete's own context gathered in:
 * units, bar, and the bodyweight standards behind first-time targets.
 * `dashboardStage` (from getDashboardStage) decides novice or pattern.
 *
 * With the SJ AI Coach on, today's pattern plan is the coach's
 * (see useCoachPlan), with the rules plan until it comes and as its fallback.
 */
export function useNextLiftPlan({ referenceDate, dashboardStage }) {
  const rulesPlan = useRulesLiftPlan({ referenceDate, dashboardStage });
  const plan = useCoachPlan({ rulesPlan, referenceDate });
  return useGuidedWords({ plan, referenceDate });
}

/** The rules plan alone, with no AI coach laid over it. */
export function useRulesLiftPlan({ referenceDate, dashboardStage }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric, sex } = useAthleteBio();
  // The warmup calculator's bar choice, as the lift block reads it.
  const storedBarType =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.WARMUPS_BAR_TYPE, {
      initializeWithValue: false,
    }) ?? null;
  const barWeight = getDefaultBarbellWeight({ isMetric, sex, storedBarType });

  const rulesPlan = useMemo(
    () =>
      getNextLiftPlan({
        parsedData,
        referenceDate,
        isMetric,
        dashboardStage,
        barWeight,
      }),
    [parsedData, referenceDate, isMetric, dashboardStage, barWeight],
  );
  return rulesPlan;
}

/**
 * The rules plan for the next session to come, and which day that might be.
 * After training today it is planned from that later day, so today's sets count
 * as last time's, and at least a day ahead: a new athlete's lifts want the rest.
 */
export function useUpcomingLiftPlan({ today, dashboardStage }) {
  const { parsedData } = useUserLiftingData();
  const { trainedToday, rhythm } = useMemo(() => {
    const dates = new Set(
      (parsedData ?? [])
        .filter((entry) => !isRememberedBest(entry))
        .map(({ date }) => date),
    );
    return {
      trainedToday: dates.has(today),
      rhythm: getSuggestedNextSession([...dates], today),
    };
  }, [parsedData, today]);
  const plan = useRulesLiftPlan({
    referenceDate: trainedToday
      ? shiftYmd(today, Math.max(2, rhythm.days))
      : today,
    dashboardStage,
  });
  const needsRest = trainedToday ? rhythm.days < 2 : plan?.trainedYesterday;
  const dayLabel = needsRest
    ? "After a Rest Day"
    : `Maybe ${trainedToday ? rhythm.label : "Today"}`;
  return { plan, dayLabel };
}

export function BigFourNextUp({
  plan,
  variant = "featured",
  onStart,
  getHref,
  disabled = false,
  // Lifts to leave out of the compact list, e.g. ones trained this week.
  // Ignored for a novice plan, whose workout already says what's next.
  excludeLiftTypes = [],
}) {
  const { getColor } = useLiftColors();
  const isNovice = plan?.mode === "novice";
  const isCoach = plan?.source === "coach";
  // The AI writes the session: only its lifts are cards. Everything else
  // stays one tap away in the lift gallery below.
  const suggested = isCoach ? plan.lifts.slice(0, plan.coachLiftCount) : [];
  const logged = suggested.filter((lift) => lift.doneToday);
  const lifts = isNovice
    ? plan.lifts
    : isCoach
      ? suggested.filter((lift) => !lift.doneToday)
      : (plan?.lifts ?? []).filter(
          ({ liftType }) => !excludeLiftTypes.includes(liftType),
        );
  if (!lifts.length && !logged.length) return null;

  // The session note can mention a target the lifter has already moved past.
  const coachNote =
    isCoach && lifts.length === plan.coachLiftCount ? plan.coachNote : null;

  if (variant === "compact" && isCoach) {
    return (
      <CoachPlanCompact
        lifts={lifts}
        note={coachNote}
        logged={logged}
        comparePlan={plan.comparePlan}
        model={plan.coachModel}
        voteText={plan.coachNote}
        transcript={{
          asked: plan.coachAsked,
          answer: describePlan(
            plan.coachNote,
            plan.lifts.slice(0, plan.coachLiftCount),
          ),
        }}
        dayLabel={plan.coachDayLabel}
        onStart={onStart}
        getHref={getHref}
        disabled={disabled}
      />
    );
  }

  if (variant === "compact" && isNovice) {
    return (
      <NoviceCompact
        plan={plan}
        onStart={onStart}
        getHref={getHref}
        disabled={disabled}
      />
    );
  }

  if (variant === "compact") {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {lifts.map((lift, index) => (
          <NextUpAction
            key={lift.liftType}
            lift={lift}
            onStart={onStart}
            getHref={getHref}
            disabled={disabled}
            aria-label={getActionLabel(lift)}
            className="group border-border bg-card hover:bg-muted/40 relative flex items-center gap-3 overflow-hidden rounded-xl border py-3 pr-3 pl-4 text-left transition-colors hover:border-[color:color-mix(in_srgb,var(--lift-color)_55%,transparent)] disabled:pointer-events-none disabled:opacity-50"
            style={{ "--lift-color": getColor(lift.liftType) }}
          >
            <LiftColorEdge />
            <LiftArtwork
              liftType={lift.liftType}
              size="sm"
              animate={false}
              className="shrink-0"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-tight font-medium">
                {lift.liftType}
              </span>
              <span className="text-muted-foreground mt-0.5 block text-xs leading-snug">
                {index === 0 && lift.isDue ? "Up next. " : ""}
                {getTargetLine(lift)}
              </span>
            </span>
            <ArrowRight
              aria-hidden="true"
              className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors"
            />
          </NextUpAction>
        ))}
      </div>
    );
  }

  if (isNovice) {
    return (
      <NoviceWorkout
        plan={plan}
        onStart={onStart}
        getHref={getHref}
        disabled={disabled}
      />
    );
  }

  return (
    <section
      aria-labelledby="big-four-next-up-heading"
      className="w-full space-y-3"
    >
      <CoachPlanStatus plan={plan} />
      {isCoach ? (
        <CoachPlanHeading
          note={coachNote}
          logged={logged}
          model={plan.coachModel}
          voteText={plan.coachNote}
          transcript={{
            asked: plan.coachAsked,
            answer: describePlan(
              plan.coachNote,
              plan.lifts.slice(0, plan.coachLiftCount),
            ),
          }}
          dayLabel={plan.coachDayLabel}
        />
      ) : (
        <div className="space-y-0.5">
          <h2 id="big-four-next-up-heading" className="text-base font-semibold">
            Pick your lift
          </h2>
          <p className="text-muted-foreground text-sm">
            Suggested from your training pattern over the last two months.
          </p>
        </div>
      )}

      {/* Four equal cards, so the choice stays the athlete's. The suggestion
          earns a ring in its lift colour and a small label, nothing louder. */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {lifts.map((lift, index) => {
          // The coach's plan rings every lift in it, in its order; the
          // rules plan rings the one it thinks is due.
          const isSuggested = isCoach
            ? index < plan.coachLiftCount
            : index === 0 && lift.isDue;
          return (
            <FeaturedCard
              key={lift.liftType}
              lift={lift}
              isCoach={isCoach}
              isSuggested={isSuggested}
              onStart={onStart}
              getHref={getHref}
              disabled={disabled}
            />
          );
        })}
      </div>
      <ComparePlan
        plan={plan?.comparePlan}
        variant="featured"
        dayLabel={plan.coachDayLabel}
        doneLiftTypes={logged.map(({ liftType }) => liftType)}
        onStart={onStart}
        getHref={getHref}
        disabled={disabled}
      />
    </section>
  );
}

/**
 * The compare model's plan from the same facts (see
 * lib/ai/log-coach-models.js), under the coach's when one is set: its
 * heading and note, then its lifts as the same cards the coach's get, so the
 * two can be judged side by side and either started.
 */
function ComparePlan({
  plan,
  variant,
  dayLabel,
  doneLiftTypes = [],
  onStart,
  getHref,
  disabled,
}) {
  const lifts = (plan?.lifts ?? []).filter(
    ({ liftType }) => !doneLiftTypes.includes(liftType),
  );
  if (!lifts.length) return null;
  return (
    <div className="border-border/70 space-y-3 border-t border-dashed pt-3">
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-base font-semibold">
          {dayLabel ? `Training plan for ${dayLabel}` : "Today’s training plan"}
          <ModelLabel model={plan.model} />
          <CoachVote
            feature="plan"
            model={plan.model}
            text={plan.note || plan.lifts.map((lift) => lift.liftType).join()}
            className="ml-auto font-normal"
          />
        </p>
        {plan.note && (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {plan.note}
          </p>
        )}
      </div>
      {variant === "featured" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {lifts.map((lift) => (
            <FeaturedCard
              key={lift.liftType}
              lift={lift}
              isCoach
              isSuggested
              onStart={onStart}
              getHref={getHref}
              disabled={disabled}
            />
          ))}
        </div>
      ) : (
        <CompactCoachCards
          lifts={lifts}
          onStart={onStart}
          getHref={getHref}
          disabled={disabled}
        />
      )}
    </div>
  );
}

// One lift card in the full plan on /log, ringed in its colour when the
// plan suggests it.
function FeaturedCard({
  lift,
  isCoach,
  isSuggested,
  onStart,
  getHref,
  disabled,
}) {
  const { getColor } = useLiftColors();
  return (
    <NextUpAction
      lift={lift}
      onStart={onStart}
      getHref={getHref}
      disabled={disabled}
      aria-label={`${isSuggested ? "Suggested. " : ""}${getActionLabel(lift, isCoach)}`}
      className={`group bg-card hover:bg-muted/40 relative flex items-center gap-4 overflow-hidden rounded-xl border py-3 pr-4 pl-5 text-left shadow-sm transition-colors hover:border-[color:color-mix(in_srgb,var(--lift-color)_55%,transparent)] disabled:pointer-events-none disabled:opacity-50 ${
        isSuggested
          ? "border-[color:color-mix(in_srgb,var(--lift-color)_45%,transparent)] ring-1 ring-[color:color-mix(in_srgb,var(--lift-color)_30%,transparent)]"
          : ""
      }`}
      style={{ "--lift-color": getColor(lift.liftType) }}
    >
      <LiftColorEdge />
      <LiftArtwork
        liftType={lift.liftType}
        size="md"
        animate={false}
        className="h-14 shrink-0 md:h-16"
      />
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-base leading-tight font-semibold">
            {lift.liftType}
          </span>
          {isSuggested && !isCoach && (
            <span className="text-muted-foreground rounded-full border px-2 py-px text-[11px] leading-4 font-medium">
              Suggested
            </span>
          )}
        </span>
        <span className="block text-sm font-medium tabular-nums">
          {getTargetLine(lift, { tentative: isCoach })}
        </span>
        <span className="text-muted-foreground block text-xs leading-snug tabular-nums">
          {lift.coachReason ?? getContextLine(lift)}
        </span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors"
      />
    </NextUpAction>
  );
}

// The coach's lifts as the tighter cards of the home dashboard.
function CompactCoachCards({ lifts, onStart, getHref, disabled }) {
  const { getColor } = useLiftColors();
  return (
    <ol className="space-y-2">
      {lifts.map((lift) => (
        <li key={lift.liftType}>
          <NextUpAction
            lift={lift}
            onStart={onStart}
            getHref={getHref}
            disabled={disabled}
            aria-label={getActionLabel(lift, true)}
            className="group border-border bg-card hover:bg-muted/40 relative flex items-center gap-3 overflow-hidden rounded-xl border py-3 pr-3 pl-4 text-left transition-colors hover:border-[color:color-mix(in_srgb,var(--lift-color)_55%,transparent)] disabled:pointer-events-none disabled:opacity-50"
            style={{ "--lift-color": getColor(lift.liftType) }}
          >
            <LiftColorEdge />
            <LiftArtwork
              liftType={lift.liftType}
              size="sm"
              animate={false}
              className="shrink-0"
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm leading-tight font-medium">
                  {lift.liftType}
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {getTargetLine(lift, { tentative: true })}
                </span>
              </span>
              {lift.coachReason && (
                <span className="text-muted-foreground mt-0.5 block text-xs leading-snug">
                  {lift.coachReason}
                </span>
              )}
            </span>
            <ArrowRight
              aria-hidden="true"
              className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors"
            />
          </NextUpAction>
        </li>
      ))}
    </ol>
  );
}

/**
 * One model's plan for the session after today's (see useCoachNextSession):
 * the day, its note for the days between, and the lifts with targets. Shown
 * once the athlete has trained today, so it reads as a plan, not as more
 * lifts to start now.
 */
export function CoachNextSessionPlan({ plan, compare = false }) {
  if (!plan?.lifts?.length) return null;
  return (
    <div
      className={`border-border/70 space-y-1.5 rounded-xl border px-4 py-3 ${
        compare ? "bg-muted/30 border-dashed" : "bg-card"
      }`}
    >
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        <ModelLabel model={plan.model} />
        Next session: {capitalize(plan.day)}
        <CoachVote
          feature="next"
          model={plan.model}
          text={`${plan.day} ${plan.note ?? ""}`}
          transcript={{
            asked: plan.asked,
            answer: describePlan(`${plan.day}. ${plan.note ?? ""}`, plan.lifts),
          }}
          className="ml-auto"
        />
      </p>
      {plan.note && (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {plan.note}
        </p>
      )}
      <ol className="space-y-1 text-sm">
        {plan.lifts.map((lift) => (
          <li key={lift.liftType}>
            <span className="font-medium">{lift.liftType}</span>{" "}
            <span className="tabular-nums">
              {getTargetLine(lift, { tentative: true })}
            </span>
            {lift.coachReason && (
              <span className="text-muted-foreground"> {lift.coachReason}</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

// A plan in plain words, for the vote's transcript.
function describePlan(note, lifts) {
  return [
    note,
    ...lifts.map(
      (lift) =>
        `${lift.liftType}: ${getTargetLine(lift, { tentative: true })} ${lift.coachReason ?? ""}`,
    ),
  ]
    .filter(Boolean)
    .join("\n");
}

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

// The model's short name, beside its plan, while two models are compared.
function ModelLabel({ model }) {
  if (!SHOW_LOG_COACH_MODEL_NAMES) return null;
  return (
    <span className="border-border/70 text-foreground/70 rounded border px-1 py-px text-[10px] leading-none font-medium">
      {getLogCoachModelShortLabel(model)}
    </span>
  );
}

/**
 * A quiet line while the coach's plan is on its way. The lift shortcuts stay
 * usable meanwhile, and if no plan comes the rules plan simply stands.
 */
export function CoachPlanStatus({ plan }) {
  if (!plan?.coachPending) return null;
  return (
    <p role="status" className="text-muted-foreground text-sm">
      <span className="ai-thinking-text">Preparing today’s training plan…</span>
    </p>
  );
}

// ─── Supporting pieces ─────────────────────────────────────────────────────

/**
 * The heading over the SJ AI Coach's plan: whose plan it is, then the
 * coach's note on the session as a whole.
 */
function CoachPlanHeading({
  note,
  logged,
  model,
  voteText,
  transcript,
  dayLabel,
}) {
  return (
    <div className="space-y-1">
      <h2
        id="big-four-next-up-heading"
        className="flex items-center gap-2 text-base font-semibold"
      >
        {dayLabel ? `Training plan for ${dayLabel}` : "Today’s training plan"}
        <ModelLabel model={model ?? LOG_COACH_PRIMARY_MODEL_ID} />
        <CoachVote
          feature="plan"
          model={model ?? LOG_COACH_PRIMARY_MODEL_ID}
          text={voteText || "today"}
          transcript={transcript}
          className="ml-auto font-normal"
        />
      </h2>
      {logged.length > 0 && (
        <p className="text-muted-foreground text-sm">
          Logged today ·{" "}
          {logged
            .map(({ liftType, targetReached }) =>
              targetReached ? `${liftType} (target reached)` : liftType,
            )
            .join(", ")}
        </p>
      )}
      {note && (
        <p className="text-muted-foreground text-sm leading-relaxed">{note}</p>
      )}
    </div>
  );
}

/**
 * The coach's plan in a tighter card (the home dashboard): only the lifts it
 * chose, in its order, each with the target and its reason. Shown whatever
 * was trained earlier in the week, since the coach already weighed that.
 */
function CoachPlanCompact({
  lifts,
  logged,
  note,
  comparePlan,
  model,
  voteText,
  transcript,
  dayLabel,
  onStart,
  getHref,
  disabled,
}) {
  return (
    <section
      aria-labelledby="big-four-next-up-heading"
      className="w-full space-y-3"
    >
      <CoachPlanHeading
        note={note}
        logged={logged}
        model={model}
        voteText={voteText}
        transcript={transcript}
        dayLabel={dayLabel}
      />
      {!lifts.length && (
        <Link
          href="/log"
          className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
        >
          Open today’s log <ArrowRight aria-hidden className="size-4" />
        </Link>
      )}
      <CompactCoachCards
        lifts={lifts}
        onStart={onStart}
        getHref={getHref}
        disabled={disabled}
      />
      <ComparePlan
        plan={comparePlan}
        variant="compact"
        dayLabel={dayLabel}
        doneLiftTypes={logged.map(({ liftType }) => liftType)}
        onStart={onStart}
        getHref={getHref}
        disabled={disabled}
      />
    </section>
  );
}

/**
 * A new athlete's next session (see lib/guided-start.js): its lifts in order,
 * each startable, with the weight to aim for. The copy never names a program.
 * The athlete just sees good lifts in a sensible order.
 */
function NoviceWorkout({ plan, onStart, getHref, disabled }) {
  const { getColor } = useLiftColors();
  const [first] = plan.lifts;
  const { title, note, footer } = getNoviceCopy(plan);

  return (
    <section
      aria-labelledby="big-four-next-up-heading"
      className="w-full space-y-3"
    >
      <div className="space-y-0.5">
        <h2 id="big-four-next-up-heading" className="text-base font-semibold">
          {title}
        </h2>
        <p className="text-muted-foreground text-sm leading-relaxed">{note}</p>
      </div>

      <div
        className="bg-card relative overflow-hidden rounded-2xl border shadow-sm"
        style={{ "--lift-color": getColor(first.liftType) }}
      >
        <LiftColorEdge wide />
        <div className="space-y-4 p-4 pl-6 sm:p-5 sm:pl-7">
          <NoviceLifts
            plan={plan}
            onStart={onStart}
            getHref={getHref}
            disabled={disabled}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground text-xs">{footer}</p>
            <StartButton
              liftType={first.liftType}
              label={`Start with ${first.liftType}`}
              onStart={onStart}
              getHref={getHref}
              disabled={disabled}
            />
          </div>
        </div>
      </div>
      {plan.phase === "first" && <SetsExplained />}
    </section>
  );
}

// The same session inside a dashboard card, which carries the title itself.
function NoviceCompact({ plan, onStart, getHref, disabled }) {
  const { title, note, footer } = getNoviceCopy(plan);
  return (
    <div className="space-y-3">
      <div className="space-y-0.5">
        {plan.words?.headline && (
          <p className="text-base font-semibold">{title}</p>
        )}
        <p className="text-sm leading-relaxed">{note}</p>
      </div>
      <NoviceLifts
        plan={plan}
        onStart={onStart}
        getHref={getHref}
        disabled={disabled}
      />
      {footer && <p className="text-muted-foreground text-xs">{footer}</p>}
    </div>
  );
}

function SetsExplained() {
  return (
    <p className="text-muted-foreground text-xs leading-relaxed">
      In your log, 3×5 means 3 sets of 5 reps. A few minutes of rest between
      them helps.
    </p>
  );
}

function getNoviceCopy(plan) {
  const rules = describeGuidedPlan(plan);
  const copy = plan.words
    ? {
        ...rules,
        title: plan.words.headline ?? rules.title,
        note: plan.words.note,
      }
    : rules;
  if (plan.phase !== "program") return copy;
  const [from, to] =
    plan.workout === "A"
      ? ["bench press", "strict press"]
      : ["strict press", "bench press"];
  return {
    ...copy,
    footer: `Next time, the ${to} could take the place of the ${from}.`,
  };
}

/** The session's lifts, each one a way to start it. */
function NoviceLifts({ plan, onStart, getHref, disabled }) {
  const { getColor } = useLiftColors();
  return (
    <ol className="divide-border/60 @container divide-y rounded-xl border">
      {plan.lifts.map((lift) => (
        <li key={lift.liftType}>
          <NextUpAction
            lift={lift}
            onStart={onStart}
            getHref={getHref}
            disabled={disabled}
            aria-label={getActionLabel(lift, true)}
            className={`group hover:bg-muted/40 relative flex w-full items-center gap-3 py-3 pr-3 pl-4 text-left transition-colors disabled:pointer-events-none disabled:opacity-50 @lg:gap-5 @lg:pr-5`}
            style={{ "--lift-color": getColor(lift.liftType) }}
          >
            <LiftColorEdge />
            {/* Sized by the row, which is narrow in a dashboard column and very
                wide when the card has the page to itself. */}
            <LiftArtworkImage
              src={getLiftArtwork(lift.liftType)}
              className="h-12 w-auto shrink-0 @md:h-16 @lg:h-20 @2xl:h-24"
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-medium @lg:text-base">
                  {lift.liftType}
                </span>
                <span className="text-sm font-semibold tabular-nums @lg:text-base">
                  {getNoviceTarget(lift)}
                </span>
              </span>
              <span className="text-muted-foreground mt-0.5 block text-xs leading-snug tabular-nums @lg:text-sm">
                {/* How to find a weight and why it moved are the lesson, so
                    they are never reworded. */}
                {(!lift.stepReason &&
                  !isFindingWeight(lift) &&
                  plan.words?.lines[lift.liftType]) ||
                  getNoviceContextLine(lift)}
              </span>
            </span>
            <ArrowRight
              aria-hidden="true"
              className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors"
            />
          </NextUpAction>
        </li>
      ))}
    </ol>
  );
}

function StartButton({
  liftType,
  label,
  onStart,
  getHref,
  disabled,
  className = "",
}) {
  return (
    <Button
      asChild={!onStart}
      variant="outline"
      disabled={disabled}
      onClick={onStart ? () => onStart(liftType) : undefined}
      className={`shrink-0 rounded-xl ${className}`}
    >
      {onStart ? (
        <>
          {label}
          <ArrowRight aria-hidden="true" />
        </>
      ) : (
        <Link href={getHref(liftType)}>
          {label}
          <ArrowRight aria-hidden="true" />
        </Link>
      )}
    </Button>
  );
}

// A button when the lift starts in place, a link when it starts on /log.
function NextUpAction({
  lift,
  onStart,
  getHref,
  disabled,
  children,
  ...props
}) {
  if (onStart) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onStart(lift.liftType)}
        {...props}
      >
        {children}
      </button>
    );
  }
  return (
    <Link href={getHref(lift.liftType)} {...props}>
      {children}
    </Link>
  );
}

// The lift's own colour down the left edge, the same colour its lift block
// carries once started.
function LiftColorEdge({ wide = false }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute inset-y-0 left-0 ${wide ? "w-1.5" : "w-1"}`}
      style={{ backgroundColor: "var(--lift-color)" }}
    />
  );
}

// `tentative` for the AI's suggestion, which offers a target rather than
// setting one.
function getTargetLine(lift, { tentative = false } = {}) {
  const next = formatNextUpSet(lift.nextTopSet, lift.unit);
  if (next) return tentative ? `Maybe up to ${next}?` : `Go for ${next}?`;
  if (lift.firstTimeTarget) {
    return lift.firstTimeTarget.weight
      ? `Work up to ${formatNextUpSet(lift.firstTimeTarget, lift.unit)}?`
      : "Maybe start with the empty bar?";
  }
  if (lift.workSets && !lift.lastTopSet) {
    const sets = lift.workSets > 1 ? `${lift.workSets}×` : "";
    return `${sets}5 at a weight that moves well?`;
  }
  const last = formatNextUpSet(lift.lastTopSet, lift.unit);
  if (last) return `Last time ${last}`;
  return "Your first session";
}

/** A first time on a lift with no best typed in: they find the weight. */
export function isFindingWeight(lift) {
  return Boolean(lift.firstTimeTarget && !lift.firstTimeTarget.weight);
}

export function getNoviceTarget(lift) {
  if (isFindingWeight(lift)) return "Maybe start with the empty bar";
  const work = lift.nextTopSet ?? lift.firstTimeTarget;
  return work
    ? describeWorkSets(work, lift.unit)
    : `${lift.workSets > 1 ? `${lift.workSets} sets` : "1 set"} of 5 at a weight that moves well`;
}

// Under a novice target: where the number came from.
export function getNoviceContextLine(lift) {
  if (isFindingWeight(lift)) {
    return "You could add a little each set of 5. Where it slows down is a good weight to settle on.";
  }
  if (lift.rememberedBest) {
    return `From your best of ${lift.rememberedBest.weight}${lift.unit} for ${lift.rememberedBest.reps}. The empty bar is a good warmup.`;
  }
  if (lift.firstTimeTarget) {
    // They may not know the lift by name yet.
    return getCuratedLift(lift.liftType)?.homepageDescription ?? "First time";
  }
  if (!lift.lastTopSet) return getLastTrainedLabel(lift.daysSince);
  const { stepReason, nextTopSet, lastTopSet, unit, workSets } = lift;
  if (stepReason === "up") {
    return `Up ${Math.round((nextTopSet.weight - lastTopSet.weight) * 10) / 10}${unit}. Every set of five was there last time.`;
  }
  if (stepReason === "repeat") {
    return `Same weight, maybe for all ${workSets} sets this time.`;
  }
  if (stepReason === "fives") {
    const last = `Last time ${lastTopSet.weight}${unit} for ${lastTopSet.reps}.`;
    return nextTopSet.weight < lastTopSet.weight
      ? `${last} A little lighter, to build sets of five.`
      : `${last} Now for sets of five.`;
  }
  return `Same weight as last time.`;
}

// Under a pattern target: last time's set, then why it's in this order.
function getContextLine(lift) {
  const last = formatNextUpSet(lift.lastTopSet, lift.unit);
  const why = lift.usualWeekday
    ? `usually on ${lift.usualWeekday}s`
    : lift.companionOf
      ? `usually after ${lift.companionOf}`
      : lift.lastDate
        ? getLastTrainedLabel(lift.daysSince).toLowerCase()
        : null;
  if (last && why) return `Last time ${last}, ${why}`;
  if (last) return `Last time ${last}`;
  return why ? why[0].toUpperCase() + why.slice(1) : "Ready when you are";
}

function getLastTrainedLabel(days) {
  if (days <= 1) return "Trained yesterday";
  if (days < 14) return `Trained ${days} days ago`;
  if (days < 60) return `Trained ${Math.round(days / 7)} weeks ago`;
  if (days < 365) return `Trained ${Math.round(days / 30)} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "Trained a year ago" : `Trained ${years} years ago`;
}

function getActionLabel(lift, tentative = false) {
  return `Start ${lift.liftType}. ${getTargetLine(lift, { tentative })} ${lift.coachReason ?? ""}`.trim();
}
