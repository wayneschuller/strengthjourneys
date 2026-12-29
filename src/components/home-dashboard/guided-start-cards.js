/**
 * The home dashboard's part of the guided start (see lib/guided-start.js): what
 * was logged today with the next session under it, how the weight goes up, and
 * the way to add the details that starting weights depend on.
 */
import { useMemo, useState } from "react";

import { LiftArtwork } from "@/components/lift-artwork";
import {
  NoviceLifts,
  useRulesLiftPlan,
} from "@/components/log/big-four-next-up";
import { ProfileSetupForm } from "@/components/onboarding/profile-setup-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { shiftYmd } from "@/lib/date-utils";
import { getBigFourRanks, liftInSentence } from "@/lib/guided-start";
import { getSuggestedNextSession } from "@/lib/next-session";

/** After today's session: what was logged, then the next one. */
export function GuidedSessionDone({ today, dashboardStage }) {
  const { parsedData } = useUserLiftingData();
  const { isMetric } = useAthleteBio();
  const unit = isMetric ? "kg" : "lb";
  const logged = useMemo(
    () =>
      getBigFourRanks({
        parsedData: (parsedData ?? []).filter(({ date }) => date === today),
        isMetric,
      }).filter(({ best }) => best),
    [parsedData, today, isMetric],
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
  const nextDay = rhythm.days > 1 ? rhythm.label : "After a Rest Day";

  return (
    <div className="w-full space-y-6" data-copy-exclude>
      {logged.length > 0 && (
        <ul className="flex flex-wrap gap-x-6 gap-y-3">
          {logged.map(({ liftType, best }) => (
            <li key={liftType} className="flex items-center gap-2">
              <LiftArtwork
                liftType={liftType}
                size="sm"
                animate={false}
                className="shrink-0"
              />
              <span className="text-sm">
                <span className="block font-medium">{liftType}</span>
                <span className="text-muted-foreground block text-xs tabular-nums">
                  {best.weight}
                  {unit} for {best.reps} {best.reps === 1 ? "rep" : "reps"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {next?.mode === "novice" && (
        <div className="space-y-3">
          <div>
            <h3 className="text-lg font-semibold">
              Your Next Session: {nextDay}
            </h3>
            {next.newLift && (
              <p className="text-muted-foreground text-sm">
                The {liftInSentence(next.newLift)} joins in.
              </p>
            )}
          </div>
          <NoviceLifts plan={next} isPreview />
        </div>
      )}
    </div>
  );
}

/** The one rule a new athlete needs, and their details if still missing. */
export function GuidedStartBasics() {
  const { bioDataIsDefault, isMetric } = useAthleteBio();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [step, deadliftStep] = isMetric ? ["2.5kg", "5kg"] : ["5lb", "10lb"];

  return (
    <div className="w-full space-y-4" data-copy-exclude>
      <div className="bg-muted/40 space-y-1 rounded-xl p-4 text-sm leading-relaxed">
        <h3 className="font-semibold">How the Weight Goes Up</h3>
        <p className="text-muted-foreground">
          Warm up from the empty bar, then do your sets of 5. Get every rep and
          you add {step} next time ({deadliftStep} on the deadlift). Miss a few
          and you try the same weight again.
        </p>
      </div>
      {bioDataIsDefault && (
        <Button
          variant="outline"
          className="h-auto w-full whitespace-normal"
          onClick={() => setIsProfileOpen(true)}
        >
          Get starting weights that fit you
        </Button>
      )}
      <Dialog open={isProfileOpen} onOpenChange={setIsProfileOpen}>
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-md rounded-lg">
          <DialogHeader className="text-left">
            <DialogTitle>Your Details</DialogTitle>
            <DialogDescription>
              They set your starting weights and strength levels.
            </DialogDescription>
          </DialogHeader>
          <ProfileSetupForm onDone={() => setIsProfileOpen(false)}>
            <Button type="submit" size="lg" className="w-full">
              Done
            </Button>
          </ProfileSetupForm>
        </DialogContent>
      </Dialog>
    </div>
  );
}
