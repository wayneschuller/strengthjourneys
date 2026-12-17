/**
 * The bodyweight page: the lifter's weigh-ins over time, strength for their
 * bodyweight, and a simple way to add weigh-ins.
 *
 * Weigh-ins are rows of the lifter's own sheet ("Bodyweight | | 84.2kg |
 * note"), the same rows the log's weigh-in strip writes, sent through the
 * log's sync queue (useLogSheetSync) so they are checked and kept offline
 * exactly like a set. See src/lib/bodyweight.js for the series itself.
 *
 * A lifter with fewer than ten weigh-ins gets the entry form first, since
 * the chart only becomes a story once there are a few points on it. Past
 * that, the chart leads and the form sits below it.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { NextSeo } from "next-seo";
import { useSession } from "next-auth/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Loader2,
  Pencil,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";

import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { convertWeight, unitTypeFor } from "@/lib/weight-units";
import { WeighInPasteDialog } from "@/components/log/weigh-in-strip";
import { useWeighInWriter } from "@/components/log/use-weigh-in-writer";
import { BodyweightTrendCard } from "@/components/visualizer/bodyweight-trend-card";
import { StartLiftingLogCard } from "@/components/onboarding/instructions-cards";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import {
  PageContainer,
  PageHeader,
  PageHeaderDescription,
  PageHeaderHeading,
} from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { roundTenth } from "@/lib/format-utils";

// Below this many weigh-ins, adding them is the page's first job.
const FEW_WEIGH_INS = 10;

export default function BodyweightPage() {
  const canonicalURL = "https://www.strengthjourneys.xyz/bodyweight";
  const description =
    "Find your IPF weight class in kg or lb. Track your bodyweight trend and compare strength before and after a bulk or cut.";
  return (
    <>
      <NextSeo
        title="Bodyweight Tracker & IPF Powerlifting Weight Classes"
        description={description}
        canonical={canonicalURL}
        openGraph={{
          url: canonicalURL,
          title: "Bodyweight Tracker & IPF Powerlifting Weight Classes",
          description,
          type: "website",
          site_name: "Strength Journeys",
        }}
      />
      <BodyweightMain />
    </>
  );
}

function BodyweightMain() {
  const { status: authStatus } = useSession();
  const { dataSource, hasLinkedSheet, parsedData, bodyweightSeries } =
    useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const unit = unitTypeFor(isMetric);
  const { canWrite, todayIso, saveWeighIn, deleteWeighIn, weighInSeries } =
    useWeighInWriter();

  // The queue's view, not the last read: a weigh-in added here shows at once
  // in the list and the chart, marked as saving until the sheet has it.
  const series = hasLinkedSheet ? weighInSeries : bodyweightSeries;
  const count = series?.length ?? 0;

  // Form first or chart first is settled once, from what the lifter had when
  // the page opened, so adding the tenth weigh-in never moves the form out
  // from under them.
  const [leadWithForm, setLeadWithForm] = useState(null);
  const isReady = hasLinkedSheet && Array.isArray(parsedData);
  // Set while rendering, React's pattern for state taken from props once.
  if (leadWithForm === null && isReady) {
    setLeadWithForm(count < FEW_WEIGH_INS);
  }
  const isEarly = leadWithForm ?? count < FEW_WEIGH_INS;

  const entry = canWrite ? (
    <WeighInEntryCard
      bodyweightSeries={series}
      todayIso={todayIso}
      unit={unit}
      compact={!isEarly}
      onSave={saveWeighIn}
      onDelete={deleteWeighIn}
    />
  ) : null;

  return (
    <PageContainer wide>
      <PageHeader>
        <PageHeaderHeading icon={Scale}>
          Bodyweight tracker for lifters
        </PageHeaderHeading>
        <PageHeaderDescription>
          Find your powerlifting class and see how your strength changes as you
          gain or lose weight.
        </PageHeaderDescription>
      </PageHeader>

      <div className="space-y-6 pb-10">
        {!hasLinkedSheet && <WeightClasses />}
        {dataSource === "loading" ||
        dataSource === "restoring" ? null : dataSource === "none" ? (
          <div className="[&>div]:max-w-none">
            <StartLiftingLogCard payoff="Your bodyweight chart" />
          </div>
        ) : !hasLinkedSheet ? (
          <SignInNotice isAuthenticated={authStatus === "authenticated"} />
        ) : (
          <div className="space-y-5">
            {isEarly && entry}
            {count >= 2 ? (
              <BodyweightTrendCard series={series} />
            ) : (
              <p className="text-muted-foreground px-1 text-sm">
                {count === 1
                  ? "One weigh-in so far. Your chart starts with the next one."
                  : "Your chart starts once you have two weigh-ins."}
              </p>
            )}
            {!isEarly && entry}
            <p className="text-muted-foreground px-1 text-sm">
              You can also add the day&apos;s weigh-in from the{" "}
              <Link href="/log" className="underline underline-offset-2">
                log
              </Link>
              , right above your lifts.
            </p>
          </div>
        )}
        {hasLinkedSheet && <WeightClasses latest={series?.at(-1)} />}
        <BodyweightFaq />
      </div>
    </PageContainer>
  );
}

/**
 * A date, a weight and a note, added one at a time, with the newest
 * weigh-ins listed beneath for a quick check or a delete. Compact once the
 * lifter has plenty of weigh-ins: then it is one row below the chart.
 */
function WeighInEntryCard({
  bodyweightSeries,
  todayIso,
  unit,
  compact,
  onSave,
  onDelete,
}) {
  const latest = bodyweightSeries?.at(-1) ?? null;
  const [date, setDate] = useState(todayIso);
  const [weight, setWeight] = useState(() =>
    latest ? String(roundTenth(convertWeight(latest.kg, "kg", unit))) : "",
  );
  const [notes, setNotes] = useState("");
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  // A beat of "Added" on the button, so the tap is answered at once; the row
  // itself appears in the list straight away and settles once it is saved.
  const [justAdded, setJustAdded] = useState(0);
  useEffect(() => {
    if (!justAdded) return;
    const timer = setTimeout(() => setJustAdded(0), 1400);
    return () => clearTimeout(timer);
  }, [justAdded]);
  const prefersReducedMotion = useReducedMotion();
  const recent = (bodyweightSeries ?? []).slice(-6).reverse();
  const takenDates = useMemo(
    () => new Set((bodyweightSeries ?? []).map((weighIn) => weighIn.date)),
    [bodyweightSeries],
  );

  const value = Number(String(weight).replace(",", "."));
  const isValid = value > 0 && date && date <= todayIso;

  const add = (event) => {
    event.preventDefault();
    if (!isValid) return;
    onSave({
      date,
      weight: roundTenth(value),
      unitType: unit,
      notes: notes.trim(),
    });
    setNotes("");
    setJustAdded((previous) => previous + 1);
  };

  return (
    <Card>
      <CardHeader className={compact ? "pb-3" : undefined}>
        <CardTitle className="text-lg">
          {compact ? "Add a weigh-in" : "Add your weigh-ins"}
        </CardTitle>
        {!compact && (
          <CardDescription>
            Add a few from the last weeks or months, from memory, an old
            notebook or another app. Your chart and your strength for your
            bodyweight start from them.
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={add} className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">Date</span>
            <Input
              type="date"
              value={date}
              max={todayIso}
              onChange={(event) => setDate(event.target.value)}
              className="h-9 w-40"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">Bodyweight ({unit})</span>
            <Input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              className="h-9 w-28"
            />
          </label>
          <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-xs">
            <span className="text-muted-foreground">Note (optional)</span>
            <Input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              className="h-9"
            />
          </label>
          <motion.div
            key={justAdded}
            initial={
              justAdded && !prefersReducedMotion ? { scale: 0.92 } : false
            }
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 18 }}
          >
            <Button
              type="submit"
              size="sm"
              className="h-9 min-w-[5.5rem]"
              disabled={!isValid}
            >
              {justAdded ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : (
                <Plus className="h-4 w-4" aria-hidden />
              )}
              {justAdded ? "Added" : "Add"}
            </Button>
          </motion.div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9"
            onClick={() => setIsPasteOpen(true)}
          >
            <ClipboardPaste className="h-4 w-4" aria-hidden />
            Paste a table
          </Button>
        </form>

        {!compact && recent.length > 0 && (
          <ul className="divide-y overflow-hidden rounded-md border text-sm">
            <AnimatePresence initial={false}>
              {recent.map((weighIn) => (
                <motion.li
                  key={weighIn.date}
                  layout={!prefersReducedMotion}
                  initial={
                    prefersReducedMotion ? false : { opacity: 0, height: 0 }
                  }
                  animate={{ opacity: 1, height: "auto" }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, height: 0 }
                  }
                  transition={{ duration: 0.22, ease: "easeOut" }}
                >
                  <WeighInRow
                    weighIn={weighIn}
                    unit={unit}
                    todayIso={todayIso}
                    takenDates={takenDates}
                    onSave={onSave}
                    onDelete={onDelete}
                  />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </CardContent>
      <WeighInPasteDialog
        open={isPasteOpen}
        onOpenChange={setIsPasteOpen}
        bodyweightSeries={bodyweightSeries}
        todayIso={todayIso}
        unit={unit}
        onSave={onSave}
      />
    </Card>
  );
}

/**
 * One weigh-in in the list, editable in place: tap it or its pencil for its
 * date, weight and note, Enter to save and Escape to leave it. A new date
 * moves the weigh-in there, as long as that day has none of its own.
 */
function WeighInRow({ weighIn, unit, todayIso, takenDates, onSave, onDelete }) {
  const shown = roundTenth(convertWeight(weighIn.kg, "kg", unit));
  const [isEditing, setIsEditing] = useState(false);
  const [date, setDate] = useState(weighIn.date);
  const [weight, setWeight] = useState(String(shown));
  const [notes, setNotes] = useState(weighIn.notes ?? "");

  const startEditing = () => {
    setDate(weighIn.date);
    setWeight(String(shown));
    setNotes(weighIn.notes ?? "");
    setIsEditing(true);
  };

  const value = Number(String(weight).replace(",", "."));
  const isMove = date !== weighIn.date;
  const isTaken = isMove && takenDates.has(date);
  const isValid = value > 0 && date && date <= todayIso && !isTaken;

  const save = (event) => {
    event.preventDefault();
    if (!isValid) return;
    const next = {
      date,
      weight: roundTenth(value),
      unitType: unit,
      notes: notes.trim(),
    };
    if (isMove) {
      onDelete(weighIn.date);
      onSave(next);
    } else if (
      roundTenth(value) !== shown ||
      notes.trim() !== (weighIn.notes ?? "")
    ) {
      onSave(next);
    }
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <form
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key === "Escape") setIsEditing(false);
        }}
        className="bg-muted/40 flex flex-wrap items-center gap-2 px-2 py-1.5"
      >
        <Input
          type="date"
          aria-label="Date"
          value={date}
          max={todayIso}
          onChange={(event) => setDate(event.target.value)}
          className="h-8 w-36"
        />
        <div className="flex items-center gap-1">
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            aria-label={`Bodyweight in ${unit}`}
            autoFocus
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
            className="h-8 w-24"
          />
          <span className="text-muted-foreground text-xs">{unit}</span>
        </div>
        <Input
          aria-label="Note"
          placeholder="Note (optional)"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          className="h-8 min-w-[8rem] flex-1"
        />
        <Button
          type="submit"
          size="icon"
          className="h-8 w-8"
          aria-label="Save this weigh-in"
          disabled={!isValid}
        >
          <Check className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-8 w-8"
          aria-label="Cancel"
          onClick={() => setIsEditing(false)}
        >
          <X className="h-4 w-4" />
        </Button>
        {isTaken && (
          <p className="text-muted-foreground w-full text-xs">
            {date} already has a weigh-in. Edit that one instead, or pick
            another day.
          </p>
        )}
      </form>
    );
  }

  return (
    <div className="group flex items-center gap-3 px-3 py-1.5">
      <button
        type="button"
        onClick={startEditing}
        className="hover:bg-muted/50 -mx-1 flex min-w-0 flex-1 items-center gap-3 rounded px-1 py-0.5 text-left"
        aria-label={`Edit the weigh-in on ${weighIn.date}`}
      >
        <span className="tabular-nums">{weighIn.date}</span>
        <span
          className={
            weighIn.pending
              ? "font-semibold tabular-nums opacity-70"
              : "font-semibold tabular-nums"
          }
        >
          {shown} {unit}
        </span>
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
          {weighIn.pending ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              Saving to your sheet
            </span>
          ) : (
            weighIn.notes
          )}
        </span>
      </button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        aria-label={`Edit the weigh-in on ${weighIn.date}`}
        onClick={startEditing}
      >
        <Pencil className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        aria-label={`Delete the weigh-in on ${weighIn.date}`}
        onClick={() => onDelete(weighIn.date)}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function SignInNotice({ isAuthenticated }) {
  return (
    <Card className="md:flex md:items-center md:justify-between md:[&>div:last-child]:pt-6">
      <CardHeader>
        <CardTitle className="text-xl">
          Your weigh-ins, beside your lifts
        </CardTitle>
        <CardDescription className="text-base leading-relaxed">
          Log a weigh-in now and then, and see your bodyweight over time and
          your strength for your bodyweight, month by month. It all lives in
          your own Google Sheet.
        </CardDescription>
      </CardHeader>
      {!isAuthenticated && (
        <CardContent>
          <GoogleSignInButton
            size="sm"
            cta="bodyweight_page"
            callbackUrl="/bodyweight"
          >
            Sign in to track your bodyweight
          </GoogleSignInButton>
        </CardContent>
      )}
    </Card>
  );
}

// IPF Open limits are inclusive. Junior-only classes are excluded.
const OPEN_CLASSES = {
  male: [59, 66, 74, 83, 93, 105, 120],
  female: [47, 52, 57, 63, 69, 76, 84],
};

function WeightClasses({ latest }) {
  const { sex, isMetric } = useAthleteBio();
  const [division, setDivision] = useState(null);
  const [input, setInput] = useState(null);
  const category = division ?? (sex === "female" ? "female" : "male");
  const unit = input?.unit ?? unitTypeFor(isMetric);
  const kg = input ? input.kg : (latest?.kg ?? 80);
  const limits = OPEN_CLASSES[category];
  const index = limits.filter((limit) => kg > limit).length;
  const lower = limits[index - 1];
  const upper = limits[index];
  const valid = Number.isFinite(kg) && kg > 0;
  const display = (value) =>
    Number(convertWeight(value, "kg", unit).toFixed(2));
  const label = (i) => (i === limits.length ? limits.at(-1) + "+" : limits[i]);
  const min = unit === "kg" ? 30 : 65;
  const max = unit === "kg" ? 180 : 400;
  const sliderValue = valid ? Math.min(max, Math.max(min, display(kg))) : min;
  const updateWeight = (text) =>
    setInput({
      text,
      unit,
      kg: convertWeight(Number(text.replace(",", ".")), unit, "kg"),
    });
  const distance = (value) => {
    const amount = display(value);
    return (amount === 0 && value > 0 ? "<0.01" : amount) + " " + unit;
  };
  return (
    <Card>
      <CardHeader>
        <h2 className="text-xl font-semibold">
          IPF powerlifting weight classes
        </h2>
        <CardDescription>
          Find your Open class at weigh-in. Try a different weight or division
          without changing your log.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-end gap-2">
                <label className="flex-1 text-sm font-medium">
                  Bodyweight
                  <Input
                    className="mt-1 w-24 text-lg font-semibold tabular-nums"
                    inputMode="decimal"
                    value={input?.text ?? display(kg)}
                    onChange={(e) => updateWeight(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Weight unit"
                  className="bg-background h-10 rounded-md border px-2 text-sm"
                  value={unit}
                  onChange={(e) => {
                    const next = e.target.value;
                    setInput({
                      unit: next,
                      kg,
                      text: valid
                        ? String(
                            Number(convertWeight(kg, "kg", next).toFixed(2)),
                          )
                        : "",
                    });
                  }}
                >
                  <option>kg</option>
                  <option>lb</option>
                </select>
              </div>
              <div className="bg-muted flex rounded-lg p-1">
                {Object.keys(OPEN_CLASSES).map((key) => (
                  <Button
                    key={key}
                    size="sm"
                    variant={category === key ? "default" : "ghost"}
                    aria-pressed={category === key}
                    onClick={() => setDivision(key)}
                  >
                    {key === "male" ? "Men" : "Women"}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <Slider
                aria-label={`Explore bodyweight in ${unit}`}
                className="h-9"
                min={min}
                max={max}
                step={0.1}
                value={[sliderValue]}
                onValueChange={([value]) => updateWeight(String(value))}
                tooltip={`${sliderValue} ${unit}`}
              />
              <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
                <span>
                  {min} {unit}
                </span>
                <span>
                  {max} {unit}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1 sm:grid-cols-8">
              {[...limits, Infinity].map((limit, i) => (
                <span
                  key={limit}
                  className={
                    valid && i === index
                      ? "bg-primary text-primary-foreground rounded-md py-2 text-center text-sm font-bold"
                      : "bg-muted rounded-md py-2 text-center text-sm"
                  }
                >
                  {label(i)} kg
                </span>
              ))}
            </div>
          </div>
          <div
            role="status"
            className="bg-primary/5 flex flex-col justify-center rounded-lg p-5 lg:p-7"
          >
            {valid ? (
              <>
                <p className="text-primary text-2xl font-bold lg:text-4xl">
                  {label(index)} kg class
                </p>
                <p className="mt-1 text-sm">
                  {upper
                    ? kg === upper
                      ? "Right at the class limit."
                      : distance(upper - kg) + " below the class limit."
                    : "This class has no upper limit."}{" "}
                  {lower &&
                    distance(kg - lower) +
                      " above the " +
                      lower +
                      " kg cutoff."}
                </p>
              </>
            ) : (
              "Enter a positive bodyweight."
            )}
          </div>
        </div>
        {latest && input && (
          <Button variant="outline" size="sm" onClick={() => setInput(null)}>
            Use weigh-in from {latest.date}
          </Button>
        )}
        <p className="text-muted-foreground text-xs leading-relaxed">
          The{" "}
          <a
            className="underline"
            href="https://www.powerlifting.sport/fileadmin/ipf/data/rules/technical-rules/english/IPF_Technical_Rules_Book_2026_1_January_2026.pdf#page=6"
          >
            IPF Open rules
          </a>{" "}
          use kilograms. Each limit is inclusive. The 53 kg men’s and 43 kg
          women’s classes are for juniors and sub-juniors only.
        </p>
      </CardContent>
    </Card>
  );
}

function BodyweightFaq() {
  return (
    <section>
      <h2 className="mb-2 text-xl font-semibold">
        Bodyweight, muscle gain and fat loss
      </h2>
      <div className="grid items-start gap-x-10 lg:grid-cols-2">
        <WeightQuestion question="What are the men’s and women’s IPF Open weight classes?">
          Men compete at {OPEN_CLASSES.male.join(", ")} and{" "}
          {OPEN_CLASSES.male.at(-1)}+ kg. Women compete at{" "}
          {OPEN_CLASSES.female.join(", ")} and {OPEN_CLASSES.female.at(-1)}+ kg.
          For example, a woman weighing 69 kg competes in the 69 kg class. At
          69.01 kg she’s in the 76 kg class.
        </WeightQuestion>
        <WeightQuestion question="Can I lift more and still get weaker for my bodyweight?">
          Yes. A 120 kg squat at 80 kg is 1.50 times bodyweight. Squatting 125
          kg at 85 kg is about 1.47 times bodyweight. You added 5 kg to the bar,
          but your bodyweight grew faster in percentage terms. For an absolute
          strength goal, the heavier squat still counts as progress.
        </WeightQuestion>
        <WeightQuestion question="How can I tell if I’m gaining muscle on a bulk?">
          A scale alone can’t tell you how much of a gain is muscle. Look back
          over several weeks of training. Can you do more reps with the same
          weight, depth and effort? Are your waist measurements changing? Keep
          those observations beside your weigh-ins so you can judge whether the
          bulk is helping your training.
        </WeightQuestion>
        <WeightQuestion question="How much protein helps build muscle?">
          For healthy adults lifting weights, about 1.6 g of protein per kg of
          bodyweight per day is a useful reference. At 80 kg that’s about 128 g
          from all food and supplements combined. A{" "}
          <a href="https://pubmed.ncbi.nlm.nih.gov/28698222/">
            review of 49 trials
          </a>{" "}
          found that above this intake, extra protein offered little further
          benefit for lean mass on average. Individual needs vary.
        </WeightQuestion>
        <WeightQuestion question="Should I keep lifting while trying to lose fat?">
          Yes. In a{" "}
          <a href="https://pubmed.ncbi.nlm.nih.gov/40909191/">
            review of weight loss studies
          </a>
          , adults with overweight or obesity who lifted while dieting lost more
          fat and retained more lean mass than those who only dieted. The groups
          lost similar amounts of weight overall. That’s one reason to follow
          your lifts alongside the scale.
        </WeightQuestion>
        <WeightQuestion question="Why did my weight jump overnight?">
          A salty meal or extra carbohydrates can temporarily increase{" "}
          <a href="https://health.clevelandclinic.org/weight-fluctuations">
            water retention
          </a>
          . Food and drink still being digested also weigh something. Before
          changing your plan, compare several weigh-ins taken under similar
          conditions.
        </WeightQuestion>
        <WeightQuestion question="When and how often should I weigh myself?">
          A weekly morning weigh-in is a simple starting point.{" "}
          <a href="https://www.england.nhs.uk/long-read/how-to-record-your-weight/">
            NHS England
          </a>{" "}
          recommends using the same scales on a firm, level surface at a
          consistent time of day. If you weigh more often, compare weekly
          averages so one unusual morning has less influence.
        </WeightQuestion>
      </div>
    </section>
  );
}

// Native disclosures keep the answers in the initial HTML for visitors
// who arrive before the lifting data or JavaScript has loaded.
function WeightQuestion({ question, children }) {
  return (
    <details className="group border-b">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-medium [&::-webkit-details-marker]:hidden">
        {question}
        <ChevronDown className="text-muted-foreground size-4 shrink-0 group-open:rotate-180" />
      </summary>
      <p className="text-muted-foreground [&_a]:text-primary pb-4 text-sm leading-relaxed [&_a]:underline [&_a]:underline-offset-2">
        {children}
      </p>
    </details>
  );
}
