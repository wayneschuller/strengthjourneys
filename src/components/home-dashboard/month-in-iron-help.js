// Explain the monthly checks and show the same variation weights the card uses.
import Link from "next/link";
import { CircleHelp, ArrowRight } from "lucide-react";
import { LiftArtwork } from "@/components/lift-artwork";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  BIG_FOUR_LIFT_TYPES,
  CURATED_LIFTS,
  getBigFourParentLift,
} from "@/lib/lifts/lift-registry";

export function MonthInIronHelp({ liftType, children }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {children ?? (
          <button
            type="button"
            data-copy-exclude
            aria-label="How The Month in Iron works"
            className="text-muted-foreground hover:text-foreground hover:bg-muted -mx-1 inline-flex size-8 items-center justify-center rounded-full"
          >
            <CircleHelp className="size-4" />
          </button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-xl p-5 text-sm sm:p-6">
        <DialogHeader className="pr-5 text-left">
          <DialogTitle>How The Month in Iron works</DialogTitle>
          <DialogDescription>
            Can you match last month? Each green tick gives you one point.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <p>
            <strong>Sessions.</strong> Each training day counts once. We compare
            your total with the same date last month.
          </p>
          <p>
            <strong>Tonnage.</strong> Multiply weight by reps and add up the
            sets. We spread last month’s total across this month to show your
            pace.
          </p>
          <p>
            <strong>Strength.</strong> Match or beat last month’s best strength
            level on the named lift, where we have a rating.
          </p>
          <p className="text-muted-foreground text-xs">
            Within 10% of the sessions or tonnage target still earns a tick.
            Coming back after a break of 10 days or more? Pace restarts when you
            return.
          </p>
        </div>
        <div>
          <h3 className="font-semibold">Which lifts count?</h3>
          <p className="text-muted-foreground mt-1 mb-3">
            We look for the Big Four first, then fill spare rows with lifts you
            train often. Variations add to tonnage without changing the main
            lift’s strength rating. Tap a lift to see what counts.
          </p>
          <Accordion
            type="single"
            collapsible
            defaultValue={liftType}
            className="rounded-lg border"
          >
            {families.map(({ name, variations }) => (
              <AccordionItem
                key={name}
                value={name}
                className="last:border-none"
              >
                <AccordionTrigger className="gap-2 px-3 py-1.5">
                  <span aria-hidden="true">
                    <LiftArtwork liftType={name} size="sm" animate={false} />
                  </span>
                  <span className="flex-1 text-left">{name}</span>
                  <span className="text-muted-foreground text-xs font-normal">
                    {variations.length} variations
                  </span>
                </AccordionTrigger>
                <AccordionContent className="px-4">
                  <ul className="space-y-2 border-t pt-3">
                    {variations.map(({ liftType, percent, note }) => (
                      <li key={liftType}>
                        <div className="flex justify-between gap-2">
                          <span>{liftType}</span>
                          <span className="font-medium tabular-nums">
                            {percent}%
                          </span>
                        </div>
                        {note && (
                          <p className="text-muted-foreground text-xs">
                            {note}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
        <Link
          href="/articles/the-month-in-iron"
          className="inline-flex items-center gap-2 font-medium hover:underline"
        >
          Why we track the Big Four <ArrowRight className="size-4" />
        </Link>
      </DialogContent>
    </Dialog>
  );
}

// Include variations even when they don't have a published guide.
const families = BIG_FOUR_LIFT_TYPES.map((name) => ({
  name,
  variations: CURATED_LIFTS.flatMap(({ liftType, parentLift }) => {
    const parent = getBigFourParentLift(liftType);
    return parent?.liftType === name
      ? [
          {
            liftType,
            percent: Math.round(parent.tonnageRatio * 100),
            note: parentLift?.note,
          },
        ]
      : [];
  }),
}));
