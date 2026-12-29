/**
 * The home dashboard's part of the guided start (see lib/guided-start.js): what
 * today's session earned and what comes next, for the week card, and the big
 * four with their ranks filling in, in place of the month card until there is
 * a month to compare.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useReadLocalStorage } from "usehooks-ts";

import { DemoModeBadge } from "@/components/demo-mode-badge";
import { LiftArtwork } from "@/components/lift-artwork";
import { getLiftDetailUrl } from "@/components/lift-type-indicator";
import { formatNextUpSet } from "@/components/log/big-four-next-up-utils";
import { useRulesLiftPlan } from "@/components/log/big-four-next-up";
import { ProfileSetupForm } from "@/components/onboarding/profile-setup-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  STRENGTH_LEVEL_EMOJI,
  useAthleteBio,
} from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { shiftYmd } from "@/lib/date-utils";
import {
  getBigFourRanks,
  getGuidedEarnings,
  liftInSentence,
} from "@/lib/guided-start";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { getSuggestedNextSession } from "@/lib/next-session";
import { getRatingBadgeVariant } from "@/lib/strength-level-ui";

function useRankOptions() {
  const { standards, isMetric } = useAthleteBio();
  const e1rmFormula =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
      initializeWithValue: false,
    }) ?? "Brzycki";
  return useMemo(
    () => ({ standards, isMetric, e1rmFormula }),
    [standards, isMetric, e1rmFormula],
  );
}

/** After today's session: what it earned, then the next one. */
export function GuidedSessionDone({ today, dashboardStage }) {
  const { parsedData } = useUserLiftingData();
  const options = useRankOptions();
  const { bioDataIsDefault, isMetric } = useAthleteBio();
  const unit = isMetric ? "kg" : "lb";
  const earned = useMemo(
    () => getGuidedEarnings({ parsedData, today, ...options }),
    [parsedData, today, options],
  );
  const rhythm = useMemo(
    () =>
      getSuggestedNextSession(
        [...new Set((parsedData ?? []).map(({ date }) => date))],
        today,
      ),
    [parsedData, today],
  );
  // Planned from the day it is for, so today's sets count as last time's. At
  // least a day ahead: a new athlete's lifts want the rest.
  const next = useRulesLiftPlan({
    referenceDate: shiftYmd(today, Math.max(2, rhythm.days)),
    dashboardStage,
  });
  const nextDay = rhythm.days > 1 ? rhythm.label : "after a rest day";

  return (
    <div className="w-full space-y-5" data-copy-exclude>
      {earned.length > 0 && (
        <ul className="space-y-3">
          {earned.map((lift) => (
            <li key={lift.liftType} className="flex items-center gap-3">
              <LiftArtwork
                liftType={lift.liftType}
                size="sm"
                animate={false}
                className="shrink-0"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  {lift.liftType}{" "}
                  <span className="font-semibold tabular-nums">
                    {formatNextUpSet(lift.best, unit)}
                  </span>
                </span>
                <span className="text-muted-foreground block text-xs">
                  {describeEarning(lift, bioDataIsDefault)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {next?.mode === "novice" && (
        <div className="space-y-1.5 border-t pt-4">
          <p className="text-sm font-semibold">Next Session, {nextDay}</p>
          <p className="text-muted-foreground text-sm">
            {next.newLift
              ? `The ${liftInSentence(next.newLift)} joins in.`
              : "All four are yours now. Each one climbs from here."}
          </p>
          <ul className="space-y-1 text-sm">
            {next.lifts.map((lift) => (
              <li key={lift.liftType}>
                <span className="font-medium">{lift.liftType}</span>{" "}
                <span className="text-muted-foreground tabular-nums">
                  {formatTarget(lift)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function describeEarning({ isFirst, rankedUp, rating }, bioDataIsDefault) {
  if (rankedUp && !bioDataIsDefault) {
    return isFirst ? `First rank: ${rating}` : `New rank: ${rating}`;
  }
  return isFirst ? "First session logged" : "Another session logged";
}

function formatTarget(lift) {
  const set = lift.nextTopSet ?? lift.firstTimeTarget;
  if (set?.weight) return `up to ${formatNextUpSet(set, lift.unit)}`;
  return set ? "from the empty bar" : "at a weight that moves well";
}

/** The big four and their ranks, filling in as each lift is trained. */
export function BigFourRanksCard({ dataSource }) {
  const { parsedData } = useUserLiftingData();
  const options = useRankOptions();
  const { ageIsDefault, bodyWeightIsDefault, isMetric } = useAthleteBio();
  // A rank from a stand-in age or bodyweight would not be theirs.
  const needsProfile = ageIsDefault || bodyWeightIsDefault;
  const unit = isMetric ? "kg" : "lb";
  const ranks = useMemo(
    () => getBigFourRanks({ parsedData, ...options }),
    [parsedData, options],
  );
  const filled = ranks.filter(({ best }) => best).length;
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  return (
    <Card className="flex h-full flex-1 flex-col rounded-2xl">
      <CardHeader className="from-chart-1/10 rounded-t-[inherit] bg-linear-to-b to-transparent px-4 py-5 2xl:px-6">
        <CardTitle className="flex flex-wrap items-center gap-2 text-xl leading-tight min-[1650px]:text-2xl">
          {dataSource === "demo" && <DemoModeBadge />}
          Your Big Four
        </CardTitle>
        <CardDescription>
          {filled === ranks.length
            ? "All four lifts ranked. Now each one climbs."
            : filled
              ? `${filled} of 4 lifts ranked. The rest fill in as you train them.`
              : "Four lifts, four ranks. Each fills in with its first session."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4 px-4 2xl:px-6">
        <ul className="divide-border/60 divide-y rounded-xl border">
          {ranks.map((rank) => (
            <li key={rank.liftType}>
              <Link
                href={getLiftDetailUrl(rank.liftType)}
                className="group hover:bg-muted/40 flex items-center gap-3 px-3 py-3 transition-colors"
              >
                <LiftArtwork
                  liftType={rank.liftType}
                  size="sm"
                  animate={false}
                  className={`shrink-0 ${rank.best ? "" : "opacity-50"}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-medium">{rank.liftType}</span>
                    {rank.rating && !needsProfile && (
                      <Badge variant={getRatingBadgeVariant(rank.rating)}>
                        {STRENGTH_LEVEL_EMOJI[rank.rating]} {rank.rating}
                      </Badge>
                    )}
                  </span>
                  <span className="text-muted-foreground mt-0.5 block text-xs leading-snug tabular-nums">
                    {describeRank(rank, unit, needsProfile)}
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors"
                />
              </Link>
            </li>
          ))}
        </ul>
        {needsProfile && (
          <Button
            variant="outline"
            className="w-full"
            onClick={() => setIsProfileOpen(true)}
          >
            Add your details to see your ranks
          </Button>
        )}
        <p className="text-muted-foreground text-sm leading-relaxed">
          Finish each work set knowing you had two or three good reps left. The
          weight goes up a little at a time, and so do the ranks.
        </p>
      </CardContent>
      <Dialog open={isProfileOpen} onOpenChange={setIsProfileOpen}>
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-md rounded-lg">
          <DialogHeader className="text-left">
            <DialogTitle>Your Details</DialogTitle>
            <DialogDescription>
              They set your starting weights and strength ranks.
            </DialogDescription>
          </DialogHeader>
          <ProfileSetupForm onDone={() => setIsProfileOpen(false)}>
            <Button type="submit" size="lg" className="w-full">
              Done
            </Button>
          </ProfileSetupForm>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function describeRank(rank, unit, needsProfile) {
  if (!rank.best) return "Ready for its first session";
  const best = `${rank.isRemembered ? "Your best" : "Best"} ${formatNextUpSet(rank.best, unit)}`;
  return rank.toNext && !needsProfile
    ? `${best}. ${rank.toNext}${unit} on your max to ${rank.nextRating}`
    : best;
}
