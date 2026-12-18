// Explain the monthly checks and show the same variation weights the card uses.
import Image from "next/image";
import Link from "next/link";
import { CircleHelp, ArrowRight } from "lucide-react";
import { LiftArtwork } from "@/components/lift-artwork";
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

export function MonthInIronHelp({ liftType, children, hasRedRow }) {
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
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] gap-2 overflow-y-auto rounded-xl p-3.5 text-sm sm:gap-4 sm:p-6">
        <DialogHeader className="pr-5 text-left">
          <DialogTitle>How The Month in Iron works</DialogTitle>
          <DialogDescription>
            Can you match last month? Each green tick gives you one point.
          </DialogDescription>
        </DialogHeader>
        <section>
          <h3 className="font-semibold">Which variations count?</h3>
          <p className="text-muted-foreground mt-1 mb-2">
            These lifts add 100% of their tonnage unless a percentage is shown.
            Only the main lift sets its strength rating.
          </p>
          <ul className="divide-y overflow-hidden rounded-lg border">
            {families.map(({ name, variations }) => (
              <li
                key={name}
                className={`flex items-center gap-3 px-3 py-2 ${name === liftType ? "bg-muted" : ""}`}
              >
                <span aria-hidden="true" className="shrink-0">
                  <LiftArtwork liftType={name} size="sm" animate={false} />
                </span>
                <div>
                  <strong className="font-semibold">{name}</strong>
                  <p className="text-muted-foreground text-[13px] leading-snug">
                    {variations}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <div className="space-y-1.5">
          <p>
            <strong>Sessions.</strong> Compare training days up to the same date
            last month.
          </p>
          <p>
            <strong>Tonnage.</strong> Stay on pace for last month’s total weight
            lifted (weight × reps across all sets).
          </p>
          <p>
            <strong>Strength.</strong> Match or beat last month’s best strength
            level where we have a rating.
          </p>
          <p className="text-muted-foreground text-xs">
            Sessions and tonnage allow 10% leeway. After a gap of 10 days or
            more, pace restarts when you return.
          </p>
        </div>
        <Link
          href="/articles/the-month-in-iron"
          className="group bg-muted/50 hover:bg-muted flex items-center gap-3 rounded-lg p-2"
        >
          <Image
            src="/articles/the-month-in-iron/cover.jpg"
            width={80}
            height={54}
            alt=""
            className="h-12 w-16 shrink-0 rounded-md object-cover sm:w-20"
          />
          <span>
            <span className="block leading-snug font-semibold">
              {hasRedRow
                ? "Why a red tick can be part of your best month"
                : "How the Big Four build strength month after month"}
            </span>
            <span className="mt-1 flex items-center gap-1 text-xs group-hover:underline">
              Read The Month in Iron <ArrowRight className="size-3.5" />
            </span>
          </span>
        </Link>
      </DialogContent>
    </Dialog>
  );
}

// Include variations even when they don't have a published guide.
const families = BIG_FOUR_LIFT_TYPES.map((name) => ({
  name,
  variations: CURATED_LIFTS.flatMap(({ liftType }) => {
    const parent = getBigFourParentLift(liftType);
    if (parent?.liftType !== name) return [];
    return parent.tonnageRatio === 1
      ? [liftType]
      : [`${liftType} (${Math.round(parent.tonnageRatio * 100)}%)`];
  }).join(", "),
}));
