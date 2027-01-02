// The Strength Unwrapped deck, in running order.
//
// Kept out of the carousel so the deck can be described in one place — the
// running order is content, not carousel plumbing, and the share code needs the
// card ids to name exported files.
//
// `label` is not rendered on the card itself; it is there for accessible names
// wherever a card has to be referred to outside its own slide. `accent` picks
// the two theme chart colours that glow behind the card, so the deck changes
// colour as it plays, the way a Wrapped story does, in every theme.
//
// `isAvailable` leaves a card out of a deck it has nothing to say in. Always
// read the deck through useRecapCards, so counts, share actions and saved
// images agree on which cards it holds.

import { useMemo } from "react";

import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useRecapBestLifts } from "@/components/year-recap/use-recap-best-lifts";
import { useRecapMilestones } from "@/components/year-recap/use-recap-milestones";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import {
  computeBiggestDayForYear,
  computeThenAndNow,
  computeTrainingYears,
  findHeaviestLiftForYear,
} from "@/lib/year-recap-stats";
import { unitTypeFor } from "@/lib/weight-units";
import { TitleCard } from "@/components/year-recap/cards/title-card";
import { SessionsCard } from "@/components/year-recap/cards/sessions-card";
import { TrainingCalendarCard } from "@/components/year-recap/cards/training-calendar-card";
import { TonnageCard } from "@/components/year-recap/cards/tonnage-card";
import { MostTrainedLiftCard } from "@/components/year-recap/cards/most-trained-lift-card";
import { StrengthGainsCard } from "@/components/year-recap/cards/strength-gains-card";
import { MilestonesCard } from "@/components/year-recap/cards/milestones-card";
import { HowStrongCard } from "@/components/year-recap/cards/how-strong-card";
import { BiggestDayCard } from "@/components/year-recap/cards/biggest-day-card";
import { ThenAndNowCard } from "@/components/year-recap/cards/then-and-now-card";
import { BestLiftsCard } from "@/components/year-recap/cards/best-lifts-card";
import { TrainingYearsCard } from "@/components/year-recap/cards/training-years-card";
import { LifterTypeCard } from "@/components/year-recap/cards/lifter-type-card";
import { SummaryCard } from "@/components/year-recap/cards/summary-card";
import { ClosingCard } from "@/components/year-recap/cards/closing-card";

// The long view needs a few years behind it before it says anything.
const MIN_TRAINING_YEARS = 3;

/**
 * The cards in one year's deck, in running order.
 * @param {number|string} year - The recap year.
 * @returns {Array<{id: string, label: string, accent: number[], Component: Function}>}
 */
export function useRecapCards(year) {
  const { parsedData } = useUserLiftingData();
  const milestoneCount = useRecapMilestones(year).length;
  const bestLiftCount = useRecapBestLifts(year).length;
  const { isMetric } = useAthleteBio();
  const facts = useMemo(
    () => ({
      trainingYears: computeTrainingYears(parsedData, year).yearCount,
      hasHeaviestLift: Boolean(findHeaviestLiftForYear(parsedData, year)),
      hasBiggestDay: Boolean(
        computeBiggestDayForYear(parsedData, year, unitTypeFor(isMetric)),
      ),
      hasClimb: Boolean(computeThenAndNow(parsedData, year)),
    }),
    [parsedData, year, isMetric],
  );

  return useMemo(
    () =>
      RECAP_CARDS.filter(
        ({ isAvailable }) =>
          !isAvailable ||
          isAvailable({ milestoneCount, bestLiftCount, ...facts }),
      ),
    [milestoneCount, bestLiftCount, facts],
  );
}

const RECAP_CARDS = [
  { id: "title", label: "Title", accent: [4, 1], Component: TitleCard },
  {
    id: "sessions",
    label: "Sessions",
    accent: [1, 2],
    Component: SessionsCard,
  },
  {
    id: "calendar",
    label: "Training calendar",
    accent: [3, 5],
    Component: TrainingCalendarCard,
  },
  { id: "tonnage", label: "Tonnage", accent: [3, 4], Component: TonnageCard },
  {
    id: "biggest-day",
    label: "Biggest day",
    accent: [1, 4],
    Component: BiggestDayCard,
    isAvailable: ({ hasBiggestDay }) => hasBiggestDay,
  },
  {
    id: "most-trained",
    label: "Most trained lift",
    accent: [1, 5],
    Component: MostTrainedLiftCard,
  },
  {
    id: "how-strong",
    label: "How strong is that",
    accent: [4, 1],
    Component: HowStrongCard,
    isAvailable: ({ hasHeaviestLift }) => hasHeaviestLift,
  },
  {
    id: "strength-gains",
    label: "Strength gains",
    accent: [2, 3],
    Component: StrengthGainsCard,
  },
  {
    id: "milestones",
    label: "Milestones",
    accent: [4, 3],
    Component: MilestonesCard,
    isAvailable: ({ milestoneCount }) => milestoneCount > 0,
  },
  {
    id: "best-lifts",
    label: "Best lifts",
    accent: [5, 2],
    Component: BestLiftsCard,
    isAvailable: ({ bestLiftCount }) => bestLiftCount > 0,
  },
  {
    id: "training-years",
    label: "Training years",
    accent: [5, 4],
    Component: TrainingYearsCard,
    isAvailable: ({ trainingYears }) => trainingYears >= MIN_TRAINING_YEARS,
  },
  {
    id: "then-and-now",
    label: "Then and now",
    accent: [2, 3],
    Component: ThenAndNowCard,
    isAvailable: ({ hasClimb }) => hasClimb,
  },
  {
    id: "lifter-type",
    label: "Lifter type",
    accent: [1, 3],
    Component: LifterTypeCard,
  },
  { id: "summary", label: "Your year", accent: [4, 2], Component: SummaryCard },
  { id: "closing", label: "Closing", accent: [2, 5], Component: ClosingCard },
];
