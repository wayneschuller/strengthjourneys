/**
 * Everything worth telling an athlete about the best lifts they just typed in
 * on a strength standards page: their level for each lift, how far through it
 * they are and what the next level takes, their lift as a multiple of
 * bodyweight, plates a side and the next plate milestone, and, when squat,
 * bench and deadlift are all in, their total against the 1000lb club.
 *
 * Reads the quick-entry preview through useUserLiftingData, so it shows the
 * same numbers the standards slider above it does.
 */

import Link from "next/link";
import { useReadLocalStorage } from "usehooks-ts";
import {
  STRENGTH_LEVEL_EMOJI,
  useAthleteBio,
} from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { estimateE1RM } from "@/lib/estimate-e1rm";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { getWeakestLiftHint } from "@/lib/thousand-club";
import { convertWeight } from "@/lib/weight-units";
import { countPlates } from "@/lib/year-recap-milestones";
import { cn } from "@/lib/utils";

const LEVELS = [
  { key: "physicallyActive", label: "Physically Active" },
  { key: "beginner", label: "Beginner" },
  { key: "intermediate", label: "Intermediate" },
  { key: "advanced", label: "Advanced" },
  { key: "elite", label: "Elite" },
];
const LIFT_ORDER = ["Back Squat", "Bench Press", "Deadlift", "Strict Press"];
const BARBELL = { lb: { bar: 45, pair: 90 }, kg: { bar: 20, pair: 40 } };
const THOUSAND_LB = 1000;

function plural(count, noun) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * Where one e1RM sits against one lift's standards: the level reached, the
 * next one, how far it is, and how far through the current band the lift is.
 */
function placeOnStandards(e1rm, standard) {
  let reachedIndex = -1;
  LEVELS.forEach((level, index) => {
    if (e1rm >= standard[level.key]) reachedIndex = index;
  });
  const reached = reachedIndex >= 0 ? LEVELS[reachedIndex] : null;
  const next = LEVELS[reachedIndex + 1] ?? null;
  const floor = reached ? standard[reached.key] : 0;
  const ceiling = next ? standard[next.key] : null;
  return {
    level: reached?.label ?? "Getting Started",
    nextLevel: next?.label ?? null,
    nextAt: ceiling,
    gap: ceiling ? Math.max(1, Math.ceil(ceiling - e1rm)) : 0,
    bandProgress:
      ceiling && ceiling > floor
        ? Math.min(1, Math.max(0, (e1rm - floor) / (ceiling - floor)))
        : 1,
    beyondElite: !next && e1rm > standard.elite,
  };
}

function describeLift(entry, { unit, standards, formula, bodyWeight, hasBio }) {
  const standard = standards?.[entry.liftType];
  if (!standard) return null;
  const nativeE1rm =
    entry.reps === 1
      ? entry.weight
      : estimateE1RM(entry.reps, entry.weight, formula);
  const e1rm = Math.round(convertWeight(nativeE1rm, entry.unitType, unit));
  const place = placeOnStandards(e1rm, standard);

  const plateUnit = entry.unitType === "kg" ? "kg" : "lb";
  const plates = countPlates(entry.weight, plateUnit);
  const { bar, pair } = BARBELL[plateUnit];
  const nextPlateWeight = bar + pair * (plates + 1);

  return {
    liftType: entry.liftType,
    reps: entry.reps,
    weight: entry.weight,
    entryUnit: entry.unitType,
    e1rm,
    unit,
    isSingle: entry.reps === 1,
    ...place,
    bodyweightMultiple: hasBio && bodyWeight > 0 ? e1rm / bodyWeight : null,
    plates,
    nextPlateWeight,
    plateUnit,
    nextPlateGap: Math.ceil(nextPlateWeight - entry.weight),
  };
}

function LevelBar({ progress, className }) {
  return (
    <div
      className={cn(
        "bg-muted h-2 w-full overflow-hidden rounded-full",
        className,
      )}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-yellow-500 via-green-400 to-green-700"
        style={{ width: `${Math.round(progress * 100)}%` }}
      />
    </div>
  );
}

function headlineFor(lift, unit) {
  const emoji =
    STRENGTH_LEVEL_EMOJI[lift.beyondElite ? "Elite" : lift.level] ?? "";
  return `${emoji} ${lift.beyondElite ? "Beyond Elite" : lift.level}`.trim();
}

function factsFor(lift, unit) {
  const facts = [];
  facts.push(
    lift.isSingle
      ? `${lift.weight} ${lift.entryUnit} for a single`
      : `${lift.reps} × ${lift.weight} ${lift.entryUnit}, about ${lift.e1rm} ${unit} for one rep`,
  );
  if (lift.bodyweightMultiple) {
    facts.push(`${lift.bodyweightMultiple.toFixed(2)}× your bodyweight`);
  }
  if (lift.plates > 0) {
    facts.push(`${plural(lift.plates, "plate")} a side`);
  }
  return facts;
}

/**
 * `renderSaveOffer(lift)` draws the offer to keep these lifts. The report
 * places it, straight under what the next level takes, because that gap is the
 * reason to start a log. It gets the page's own lift, or null when the athlete
 * did not type that one.
 */
export function QuickLiftsReport({ liftType, className, renderSaveOffer }) {
  const { parsedData } = useUserLiftingData();
  const { standards, isMetric, bodyWeight, age, sex, bioDataIsDefault } =
    useAthleteBio();
  const formula =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
      initializeWithValue: false,
    }) ?? "Brzycki";
  const unit = isMetric ? "kg" : "lb";

  // One row per lift: the strongest entry, should a lift appear twice.
  const byLift = {};
  for (const entry of parsedData || []) {
    const lift = describeLift(entry, {
      unit,
      standards,
      formula,
      bodyWeight,
      hasBio: !bioDataIsDefault,
    });
    if (
      lift &&
      (!byLift[lift.liftType] || lift.e1rm > byLift[lift.liftType].e1rm)
    ) {
      byLift[lift.liftType] = lift;
    }
  }
  const main = byLift[liftType];
  const others = LIFT_ORDER.filter((l) => l !== liftType && byLift[l]).map(
    (l) => byLift[l],
  );
  if (!main && !others.length) return renderSaveOffer?.(null) ?? null;

  // The 1000lb club counts squat, bench and deadlift, always in pounds.
  const sbd = ["Back Squat", "Bench Press", "Deadlift"].map((l) => byLift[l]);
  const hasSbd = sbd.every(Boolean);
  const totalLb = hasSbd
    ? Math.round(
        sbd.reduce((sum, l) => sum + convertWeight(l.e1rm, unit, "lb"), 0),
      )
    : null;
  const weakest = hasSbd
    ? getWeakestLiftHint(
        convertWeight(sbd[0].e1rm, unit, "lb"),
        convertWeight(sbd[1].e1rm, unit, "lb"),
        convertWeight(sbd[2].e1rm, unit, "lb"),
      )
    : null;
  const shownTotal = hasSbd
    ? Math.round(convertWeight(totalLb, "lb", unit))
    : null;

  const profile = bioDataIsDefault
    ? null
    : `a ${age}-year-old ${sex === "female" ? "woman" : "man"} at ${bodyWeight} ${unit}`;

  return (
    <div className={cn("space-y-4 rounded-lg border p-4", className)}>
      {!main && renderSaveOffer?.(null)}
      {main && (
        <div className="space-y-3">
          <div>
            <p className="text-muted-foreground text-sm">
              Your {main.liftType}
            </p>
            <p
              data-journey-result="rank_result_seen"
              className="text-2xl font-bold sm:text-3xl"
            >
              {headlineFor(main, unit)}
            </p>
            {profile && (
              <p className="text-muted-foreground text-sm">
                Ranked against the standards for {profile}.
              </p>
            )}
          </div>

          <ul className="flex flex-wrap gap-2 text-sm">
            {factsFor(main, unit).map((fact) => (
              <li key={fact} className="bg-muted rounded-full px-3 py-1">
                {fact}
              </li>
            ))}
          </ul>

          {main.nextLevel ? (
            <div className="space-y-1.5">
              <LevelBar progress={main.bandProgress} />
              <p className="text-sm">
                {Math.round(main.bandProgress * 100)}% of the way to{" "}
                <span className="font-semibold">{main.nextLevel}</span>.{" "}
                {main.gap} {unit} more reaches it, at {main.nextAt} {unit}.
              </p>
            </div>
          ) : (
            <p className="text-sm font-medium">
              {main.beyondElite
                ? `Past the Elite standard by ${Math.round(main.e1rm - standards[main.liftType].elite)} ${unit}. Rare air.`
                : "Right at the Elite standard. Rare air."}
            </p>
          )}

          {renderSaveOffer?.(main)}

          {main.plates >= 0 && (
            <p className="text-muted-foreground text-sm">
              Next plate milestone: {plural(main.plates + 1, "plate")} a side at{" "}
              {main.nextPlateWeight} {main.plateUnit}, {main.nextPlateGap}{" "}
              {main.plateUnit} from your {main.isSingle ? "single" : "set"}.
            </p>
          )}
        </div>
      )}

      {others.length > 0 && (
        <div className={cn("space-y-2", main && "border-t pt-3")}>
          {others.map((lift) => (
            <div key={lift.liftType} className="space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-medium">{lift.liftType}</span>
                <span>
                  {headlineFor(lift, unit)} · {lift.e1rm} {unit}
                </span>
              </div>
              <LevelBar progress={lift.bandProgress} className="h-1.5" />
              {lift.nextLevel && (
                <p className="text-muted-foreground text-xs">
                  {lift.gap} {unit} to {lift.nextLevel}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {hasSbd && (
        <div className="border-t pt-3 text-sm">
          <p>
            <span className="font-semibold">
              Squat, bench and deadlift total: {shownTotal} {unit}
            </span>
            {totalLb >= THOUSAND_LB
              ? ". Welcome to the 1000lb club."
              : `. ${Math.ceil(convertWeight(THOUSAND_LB - totalLb, "lb", unit))} ${unit} to the 1000lb club.`}
          </p>
          {weakest && (
            <p className="text-muted-foreground mt-1">
              Your biggest opportunity is the {weakest.lift.toLowerCase()}:
              about {Math.round(convertWeight(weakest.gapLbs, "lb", unit))}{" "}
              {unit} would balance your total.
            </p>
          )}
          <Link
            prefetch={false}
            href="/1000lb-club-calculator"
            className="text-primary mt-1 inline-block underline underline-offset-2"
          >
            1000lb Club Calculator
          </Link>
        </div>
      )}

      {!hasSbd && (
        <p className="text-muted-foreground text-xs">
          Add your squat, bench and deadlift to see your total against the
          1000lb club.
        </p>
      )}
    </div>
  );
}
