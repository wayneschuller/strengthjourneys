import { useState } from "react";
import { CheckCircle2, Timer } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { formatAlarmLabel, useTimer, REST_DURATIONS } from "@/hooks/use-timer";
import { cn } from "@/lib/utils";

export function LogRestTimer({
  seconds,
  active,
  choose,
  restart,
  stop,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={seconds ? undefined : "Rest timer settings"}
          title="Rest timer settings"
          className={cn(
            "text-muted-foreground hover:bg-muted focus-visible:ring-ring inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full text-xs font-medium focus-visible:ring-2",
            compact
              ? "min-h-11 w-[4.25rem] rounded-lg rounded-l-none border-l sm:w-20"
              : seconds
                ? "col-span-full mx-auto min-h-8"
                : "ml-auto size-9 border",
          )}
        >
          {active ? (
            <RunningRest seconds={seconds} compact={compact} />
          ) : compact ? (
            <span className="flex flex-col items-center tabular-nums">
              <span className="text-[10px] font-semibold tracking-wider uppercase">
                Rest
              </span>
              <span className="text-base font-bold">
                {formatAlarmLabel(seconds)}
              </span>
              <span className="sr-only">Starts after next set</span>
            </span>
          ) : (
            <>
              <Timer className="size-4" aria-hidden />
              {seconds > 0 && (
                <span>
                  Rest {formatAlarmLabel(seconds)} · Starts after next set
                </span>
              )}
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Rest timer"
        className="w-80 max-w-[calc(100vw-2rem)] space-y-3"
      >
        <div>
          <h3 className="font-semibold">Rest timer</h3>
          <p className="text-muted-foreground text-sm">
            Starts after each set you log today. A green check shows when your
            rest is up. No sound.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[0, ...REST_DURATIONS].map((value) => (
            <Button
              type="button"
              key={value}
              aria-pressed={value === seconds}
              variant={value === seconds ? "default" : "outline"}
              className="h-10 tabular-nums"
              onClick={() => {
                choose(value);
                setOpen(false);
              }}
            >
              {value ? formatAlarmLabel(value) : "Off"}
            </Button>
          ))}
        </div>
        {seconds > 0 && (
          <div className="flex gap-2">
            {active && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  stop();
                  setOpen(false);
                }}
              >
                Stop
              </Button>
            )}
            <Button
              type="button"
              className="flex-1"
              variant="secondary"
              onClick={() => {
                restart();
                setOpen(false);
              }}
            >
              {active ? "Restart" : "Start now"}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function RunningRest({ seconds, compact }) {
  const { time: elapsed, isRunning, restReady: ready } = useTimer();
  return (
    <span
      className={cn(
        "flex items-center tabular-nums",
        compact
          ? "w-full flex-col rounded-lg py-0.5"
          : "gap-2 rounded-full px-3 py-1.5",
        ready
          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
          : "bg-muted/60",
      )}
    >
      <span
        className={
          compact
            ? "flex items-center gap-1 text-[10px] font-semibold uppercase [&>svg]:size-3"
            : "contents"
        }
      >
        {ready ? (
          <CheckCircle2 className="size-4" aria-hidden />
        ) : (
          <svg
            viewBox="0 0 20 20"
            className="size-4 -rotate-90"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            aria-hidden
          >
            <circle cx="10" cy="10" r="8" opacity=".2" />
            <circle
              cx="10"
              cy="10"
              r="8"
              pathLength="1"
              strokeDasharray={`${elapsed / seconds} 1`}
            />
          </svg>
        )}
        <span role="status">
          {!isRunning ? "Paused" : ready ? "Ready" : "Rest"}
          {isRunning && ready && (
            <span className={compact ? "sr-only" : undefined}>
              {" "}
              for next set
            </span>
          )}
        </span>
      </span>
      <span className={compact ? "text-base font-bold" : undefined}>
        {formatAlarmLabel(elapsed)}
        {!ready && (
          <span
            className={compact ? "sr-only" : undefined}
          >{` / ${formatAlarmLabel(seconds)}`}</span>
        )}
      </span>
    </span>
  );
}
