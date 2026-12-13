import { motion, useReducedMotion } from "motion/react";
import { Check, CloudOff, Loader2, X } from "lucide-react";
import { CountUp, formatCountUpInteger } from "@/components/count-up";
import { Skeleton } from "@/components/ui/skeleton";

export function LogSessionSkeleton() {
  return (
    <div className="mt-2">
      <div className="border-border/50 bg-card/70 overflow-hidden rounded-xl border shadow-sm">
        <div className="border-border/40 space-y-3 border-b px-5 py-5">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-3 w-36" />
        </div>
        <div className="space-y-5 px-5 py-5">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-9 w-14" />
                <Skeleton className="h-4 w-3" />
                <Skeleton className="h-9 w-20" />
                <Skeleton className="h-4 w-6" />
              </div>
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-4 shrink-0 rounded-full" />
            </div>
          ))}
          <div className="border-border/40 border-t pt-5">
            <Skeleton className="h-12 w-full rounded-md" />
          </div>
        </div>
      </div>
    </div>
  );
}

const SYNC_STATE_LABELS = {
  saving: "Saving to your sheet",
  saved: "Saved to your sheet",
  waiting: "Waiting on the connection. Your changes are held here.",
  error: "A change did not reach your sheet",
};

// `waiting` is the one state that can last: changes are queued but the sheet
// is not answering, so the lifter should know to keep the tab open.
export function SyncIndicator({ state }) {
  const reducedMotion = useReducedMotion();
  if (state === "idle") return null;
  return (
    <span
      className="flex size-6 items-center justify-center"
      role="status"
      title={SYNC_STATE_LABELS[state]}
      aria-label={SYNC_STATE_LABELS[state]}
    >
      {state === "saving" && (
        <Loader2 className="text-muted-foreground h-4 w-4 animate-spin" />
      )}
      {state === "saved" && (
        <motion.span
          className="flex size-6 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          initial={reducedMotion ? false : { scale: 0.75, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 470, damping: 20 }}
        >
          <Check className="size-4" />
        </motion.span>
      )}
      {state === "waiting" && (
        <CloudOff className="text-muted-foreground h-4 w-4 animate-pulse" />
      )}
      {state === "error" && <X className="text-destructive h-4 w-4" />}
    </span>
  );
}

export function SessionTotals({ totals, restControl }) {
  const { setCount, reps, volume, records, unit } = totals;
  if (!setCount) return null;
  const hasRecords = records > 0;
  return (
    <div
      className={`bg-card/80 flex items-center rounded-xl border py-1.5 text-center shadow-sm ${restControl ? "" : "mb-2 sm:mb-3 sm:py-2.5"}`}
    >
      <dl
        aria-label="Session totals"
        className={`divide-border/70 grid min-w-0 flex-1 divide-x ${hasRecords ? "grid-cols-[1fr_1fr_1.8fr_1fr]" : "grid-cols-[1fr_1fr_1.8fr]"}`}
      >
        {[
          ["Sets", setCount],
          ["Reps", reps],
          [`Volume (${unit})`, volume],
          ...(hasRecords ? [["PRs", records]] : []),
        ].map(([label, value]) => (
          <div
            key={label}
            title={
              label === "PRs"
                ? "Sets ranked first for their reps, lifetime or last 12 months"
                : undefined
            }
          >
            <dt className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase sm:text-xs">
              {label}
            </dt>
            <dd
              className={`mt-0.5 text-lg leading-tight font-bold tracking-tight tabular-nums sm:text-2xl ${label === "PRs" ? "text-amber-700 dark:text-amber-300" : ""}`}
            >
              <CountUp
                value={value}
                format={formatCountUpInteger}
                duration={0.4}
              />
            </dd>
          </div>
        ))}
      </dl>
      {restControl}
    </div>
  );
}
