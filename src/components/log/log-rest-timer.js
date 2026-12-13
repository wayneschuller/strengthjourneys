import { useCallback, useState } from "react";
import { CheckCircle2, Timer } from "lucide-react";
import { useLocalStorage } from "usehooks-ts";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { formatAlarmLabel, useStopwatchTicks } from "@/hooks/use-timer";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { cn } from "@/lib/utils";

const DURATIONS = [60, 90, 120, 180, 300];

// Remember the preference, but never infer a rest from rows arriving from
// Sheets. A new workout starts with an idle clock, even after a reload.
export function useLogRestTimer(date, ssid) {
  const [duration, setDuration] = useLocalStorage(
    LOCAL_STORAGE_KEYS.LOG_REST_SECONDS,
    0,
    { initializeWithValue: false },
  );
  const seconds = DURATIONS.includes(duration) ? duration : 0;
  const [run, setRun] = useState(null);
  const stop = useCallback(() => setRun(null), []);
  const restart = useCallback(() => {
    if (seconds) setRun({ date, ssid, start: Date.now() });
  }, [date, ssid, seconds]);

  return {
    seconds,
    stop,
    restart,
    startedAt:
      seconds && run && run.date === date && run.ssid === ssid
        ? run.start
        : null,
    choose(value) {
      if (!value) stop();
      setDuration(value);
    },
  };
}

export function LogRestTimer({ seconds, startedAt, choose, restart, stop }) {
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
            seconds ? "col-span-full mx-auto min-h-8" : "ml-auto size-9 border",
          )}
        >
          {startedAt ? (
            <RunningRest
              key={startedAt}
              startedAt={startedAt}
              seconds={seconds}
            />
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
          {[0, ...DURATIONS].map((value) => (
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
            {startedAt && (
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
              {startedAt ? "Restart" : "Start now"}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function RunningRest({ startedAt, seconds }) {
  const readSeconds = useCallback(
    () => Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
    [startedAt],
  );
  const [elapsed, setElapsed] = useState(readSeconds);
  const refresh = useCallback(() => setElapsed(readSeconds()), [readSeconds]);
  useStopwatchTicks(true, refresh);
  const ready = elapsed >= seconds;
  return (
    <span
      className={cn(
        "flex items-center gap-2 rounded-full px-3 py-1.5 tabular-nums",
        ready
          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
          : "bg-muted/60",
      )}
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
      <span role="status">{ready ? "Ready for next set" : "Rest"}</span>
      <span aria-hidden>
        {formatAlarmLabel(elapsed)}
        {!ready && ` / ${formatAlarmLabel(seconds)}`}
      </span>
    </span>
  );
}
