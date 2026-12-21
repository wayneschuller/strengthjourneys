/**
 * Shared gym timer context.
 *
 * The clock only ever runs forwards. A lifter should be reading their own
 * readiness rather than obeying a countdown, so instead of enforcing a rest
 * period we offer a repeating ping: a sound and a visual alert every few
 * minutes, while the clock keeps counting. Repeating rather than one-shot means
 * a missed ping is never the end of it, another one is always on the way.
 *
 * Two design constraints drive the rest of this file:
 *
 * 1. The clock is derived from wall-clock timestamps, never from counting
 *    interval ticks. Mobile browsers throttle background timers to roughly one
 *    tick per minute, so a counter that adds one second per tick silently loses
 *    minutes the moment a lifter pockets their phone. We store when the current
 *    running leg began and subtract, so the interval only decides how smoothly
 *    the display refreshes, not how much time has passed.
 *
 * 2. A gym timer is useless if the screen sleeps mid-set, so we hold a Screen
 *    Wake Lock while the timer runs. The lock is only ever held while the tab is
 *    visible (the browser enforces that), so it releases itself as soon as the
 *    lifter switches apps or locks the phone.
 *
 * The context is mounted app-wide in _app.js, which lets the nav bar MiniTimer
 * keep counting while the lifter moves around the site mid-workout.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useLocalStorage } from "usehooks-ts";

import { gaEvent, GA_EVENT_TAGS } from "@/lib/analytics/analytics";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { devLog } from "@/lib/processing-utils";

const TimerContext = createContext();
// Keep the log page off the once-per-second render path. Only its clock face
// needs the ticking context.
const LogRestContext = createContext();
export const useLogRestTimer = () => useContext(LogRestContext);
export const REST_DURATIONS = [180, 300, 420, 600, 900];

// Keep existing timers enabled when their old short preset is retired.
function timerPreset(seconds) {
  if ([60, 90, 120].includes(seconds)) return REST_DURATIONS[0];
  return REST_DURATIONS.includes(seconds) ? seconds : 0;
}

export const useTimer = () => useContext(TimerContext);

// Fast enough that the seconds digit turns over promptly, slow enough to stay
// cheap. The display only reads a timestamp, so this is purely refresh rate.
const TICK_INTERVAL_MS = 250;

// One workout per tab. Save on controls, never on ticks or unload (mobile
// browsers can discard a tab without giving it a chance to run cleanup).
const CLOCK_KEY = "SJ_workoutClock";
// A clock started or paused longer ago than this belongs to a finished workout,
// so a reload begins fresh instead of restoring it.
const MAX_CLOCK_AGE_MS = 2 * 60 * 60 * 1000;

function saveClock(startedAt, bankedMs, restActive) {
  try {
    if (startedAt === null && !bankedMs && !restActive) {
      sessionStorage.removeItem(CLOCK_KEY);
      return;
    }
    sessionStorage.setItem(
      CLOCK_KEY,
      JSON.stringify({
        running: startedAt !== null,
        bankedMs,
        restActive,
        savedAt: startedAt ?? Date.now(),
      }),
    );
  } catch {
    // The in-memory clock still works when storage is blocked.
  }
}

function loadClock() {
  try {
    const clock = JSON.parse(sessionStorage.getItem(CLOCK_KEY));
    if (!clock) return null;
    const { running, bankedMs, restActive, savedAt } = clock;
    const age = Date.now() - savedAt;
    if (
      Number.isSafeInteger(savedAt) &&
      age >= 0 &&
      age < MAX_CLOCK_AGE_MS &&
      typeof running === "boolean" &&
      Number.isSafeInteger(bankedMs) &&
      bankedMs >= 0 &&
      typeof restActive === "boolean"
    )
      return clock;
  } catch {
    // Ignore unavailable or malformed storage.
  }
  return null;
}

// How long a ping stays visually lit after it comes due. Long enough to catch
// from across a gym floor, short enough that the clock returns to normal before
// the next set.
const PING_ALERT_SECONDS = 8;

// Both the gym timer and the silent log stopwatch read wall time on each
// refresh, including the instant the lifter returns from a locked screen.
function useStopwatchTicks(running, refresh) {
  useEffect(() => {
    if (!running) return;
    const resync = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    const interval = setInterval(refresh, TICK_INTERVAL_MS);
    document.addEventListener("visibilitychange", resync);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", resync);
    };
  }, [running, refresh]);
}

export const TimerProvider = ({ children }) => {
  const [clockReady, setClockReady] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isRunning, setIsRunning] = useState(false);

  // Wall-clock bookkeeping. startedAt is the epoch ms of the leg currently
  // running (null while paused); bankedMs holds everything from earlier legs.
  const startedAtRef = useRef(null);
  const bankedMsRef = useRef(0);

  // How many pings have already sounded on this run, so each one lands once.
  const soundedPingsRef = useRef(0);

  const [duration, setDuration] = useLocalStorage(
    LOCAL_STORAGE_KEYS.LOG_REST_SECONDS,
    300,
    { initializeWithValue: false },
  );
  const restSeconds = timerPreset(duration);
  const [restActive, setRestActive] = useState(false);
  const [savedPingInterval, setPingIntervalSeconds] = useLocalStorage(
    LOCAL_STORAGE_KEYS.TIMER_PING_INTERVAL,
    0,
    { initializeWithValue: false },
  );

  // A log rest is visual only. Keep the regular timer's sound and interval
  // preferences intact for when the user resets the clock.
  const pingIntervalSeconds = restActive ? 0 : timerPreset(savedPingInterval);

  // Seeds the rotating nudge phrases. Lazily initialised once per session so the
  // wording varies between workouts while staying stable across every render of
  // this one.
  const [nudgeSeed] = useState(() => Date.now());

  const [isMuted, setIsMuted] = useLocalStorage(
    LOCAL_STORAGE_KEYS.TIMER_MUTED,
    false,
    { initializeWithValue: false },
  );

  const readElapsedMs = useCallback(() => {
    const runningLegMs =
      startedAtRef.current === null ? 0 : Date.now() - startedAtRef.current;

    return bankedMsRef.current + runningLegMs;
  }, []);

  const resetClock = useCallback((run, rest) => {
    bankedMsRef.current = 0;
    startedAtRef.current = run ? Date.now() : null;
    soundedPingsRef.current = 0;
    setElapsedMs(0);
    setRestActive(rest);
    setIsRunning(run);
    saveClock(startedAtRef.current, 0, rest);
  }, []);

  // Restore after hydration, before /timer can auto-start a fresh clock.
  useEffect(() => {
    const clock = loadClock();
    if (clock) {
      startedAtRef.current = clock.running ? clock.savedAt : null;
      bankedMsRef.current = clock.bankedMs;
      soundedPingsRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is only available after hydration.
      setElapsedMs(readElapsedMs());
      setRestActive(clock.restActive);
      setIsRunning(clock.running);
    }
    setClockReady(true);
  }, [readElapsedMs]);

  const refreshClock = useCallback(
    () => setElapsedMs(readElapsedMs()),
    [readElapsedMs],
  );
  useStopwatchTicks(isRunning, refreshClock);

  // Keep the screen alive while the clock runs. Re-request on every return to
  // visibility because the browser drops the lock whenever the tab is hidden.
  useEffect(() => {
    if (!isRunning) return;
    if (typeof navigator === "undefined" || !navigator.wakeLock) return;

    let sentinel = null;
    let isCancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible") return;

      try {
        const nextSentinel = await navigator.wakeLock.request("screen");
        if (isCancelled) {
          nextSentinel.release().catch(() => {});
          return;
        }
        sentinel = nextSentinel;
      } catch (error) {
        devLog(`Screen wake lock unavailable: ${error?.message}`);
      }
    };

    const reacquire = () => {
      if (document.visibilityState === "visible") acquire();
    };

    acquire();
    document.addEventListener("visibilitychange", reacquire);

    return () => {
      isCancelled = true;
      document.removeEventListener("visibilitychange", reacquire);
      sentinel?.release().catch(() => {});
    };
  }, [isRunning]);

  const elapsedSeconds = Math.floor(elapsedMs / 1000);

  // How many pings the clock has passed, and when the most recent one landed.
  const pingCount =
    pingIntervalSeconds > 0
      ? Math.floor(elapsedSeconds / pingIntervalSeconds)
      : 0;
  const lastPingSeconds = pingCount * pingIntervalSeconds;

  // The lit ping is derived from the clock rather than stored in state, so it
  // clears itself as the seconds move on. No timeouts to cancel, and a paused
  // clock holds its alert until the lifter starts moving again.
  const activePingSeconds =
    pingCount > 0 && elapsedSeconds - lastPingSeconds < PING_ALERT_SECONDS
      ? lastPingSeconds
      : null;

  // Sound each ping once as it comes due.
  useEffect(() => {
    // Seed from the restored preferences without replaying missed alarms.
    if (clockReady && soundedPingsRef.current === null) {
      soundedPingsRef.current = pingCount;
      return;
    }
    if (!isRunning) return;
    if (pingCount <= soundedPingsRef.current) return;

    soundedPingsRef.current = pingCount;

    if (!isMuted) playAlarmPing();
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([120, 60, 120, 60, 200]);
    }

    gaEvent(GA_EVENT_TAGS.TIMER_ALARM_FIRED, {
      ping_interval_seconds: pingIntervalSeconds,
      ping_number: pingCount,
    });
  }, [clockReady, pingCount, pingIntervalSeconds, isMuted, isRunning]);

  const handleStartStop = useCallback(() => {
    primeAudio();

    if (isRunning) {
      // Bank the leg that just ended so a later resume picks up where we left off.
      bankedMsRef.current = readElapsedMs();
      startedAtRef.current = null;
      setElapsedMs(bankedMsRef.current);
      setIsRunning(false);
    } else {
      startedAtRef.current = Date.now();
      setIsRunning(true);
    }

    saveClock(startedAtRef.current, bankedMsRef.current, restActive);
    gaEvent(GA_EVENT_TAGS.TIMER_START_STOP_TOGGLE);
  }, [isRunning, readElapsedMs, restActive]);

  const handleReset = useCallback(() => {
    resetClock(false, false);

    gaEvent(GA_EVENT_TAGS.TIMER_RESET);
  }, [resetClock]);

  const handleRestart = useCallback(() => {
    primeAudio();
    resetClock(true, restActive);

    gaEvent(GA_EVENT_TAGS.TIMER_RESTARTED);
  }, [resetClock, restActive]);

  const startIfIdle = useCallback(() => {
    if (startedAtRef.current !== null || bankedMsRef.current > 0) return;
    resetClock(true, false);
  }, [resetClock]);

  const setPingInterval = useCallback(
    (seconds) => {
      primeAudio();

      // Count the pings the clock has already run past as sounded, so choosing
      // an interval mid-set never fires a burst of catch-up pings.
      soundedPingsRef.current =
        seconds > 0 ? Math.floor(readElapsedMs() / 1000 / seconds) : 0;

      setPingIntervalSeconds(seconds);

      gaEvent(GA_EVENT_TAGS.TIMER_PING_INTERVAL_SET, {
        ping_interval_seconds: seconds,
      });
    },
    [readElapsedMs, setPingIntervalSeconds],
  );

  // Only an explicit add on /log or a manual restart starts a rest.
  // Sheet row counts can change during edits and sync retries.
  const restartRest = useCallback(() => {
    if (!restSeconds) return;
    resetClock(true, true);
  }, [restSeconds, resetClock]);

  const stopRest = useCallback(() => {
    if (restActive) handleReset();
  }, [restActive, handleReset]);

  const chooseRest = useCallback(
    (seconds) => {
      if (!seconds) stopRest();
      setDuration(seconds);
    },
    [stopRest, setDuration],
  );

  // useLocalStorage also follows preference changes from other tabs.
  useEffect(() => {
    if (!restActive) return;
    if (!restSeconds) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- rest was disabled in another tab while this one was unloaded.
      stopRest();
      return;
    }
    const onStorage = (event) => {
      if (
        event.key === null ||
        (event.key === LOCAL_STORAGE_KEYS.LOG_REST_SECONDS &&
          !Number(event.newValue))
      )
        stopRest();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [restActive, restSeconds, stopRest]);

  const restControls = useMemo(
    () => ({
      seconds: restSeconds,
      active: restActive,
      restart: restartRest,
      stop: stopRest,
      choose: chooseRest,
    }),
    [restSeconds, restActive, restartRest, stopRest, chooseRest],
  );

  const activeRestSeconds = restActive ? restSeconds : 0;
  const value = useMemo(
    () => ({
      time: elapsedSeconds,
      activeRestSeconds,
      restReady: activeRestSeconds > 0 && elapsedSeconds >= activeRestSeconds,
      isRunning,
      pingIntervalSeconds,
      pingCount,
      activePingSeconds,
      nudgeSeed,
      isMuted,
      setIsMuted,
      setPingInterval,
      clockReady,
      startIfIdle,
      handleStartStop,
      handleReset,
      handleRestart,
    }),
    [
      elapsedSeconds,
      activeRestSeconds,
      isRunning,
      pingIntervalSeconds,
      pingCount,
      activePingSeconds,
      nudgeSeed,
      isMuted,
      setIsMuted,
      setPingInterval,
      clockReady,
      startIfIdle,
      handleStartStop,
      handleReset,
      handleRestart,
    ],
  );

  return (
    <LogRestContext.Provider value={restControls}>
      <TimerContext.Provider value={value}>{children}</TimerContext.Provider>
    </LogRestContext.Provider>
  );
};

/**
 * Formats a second count as MM:SS, growing to H:MM:SS for the long sessions.
 * Guards against NaN and negatives so a display never renders "NaN:NaN".
 *
 * @param {number} totalSeconds
 * @returns {string}
 */
export const formatTime = (totalSeconds) => {
  const safeSeconds = Number.isFinite(totalSeconds)
    ? Math.max(0, Math.floor(totalSeconds))
    : 0;

  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  const paddedSeconds = String(seconds).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
  }

  return `${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
};

/**
 * Short label for an alarm point, e.g. 90 becomes "1:30".
 *
 * @param {number} seconds
 * @returns {string}
 */
export const formatAlarmLabel = (seconds) =>
  formatTime(seconds).replace(/^0(?=\d:)/, "");

// A synthesised ping beats shipping an audio file: nothing to download, works
// offline, and no bundle cost. Created lazily because Safari counts an unused
// AudioContext against the page.
let sharedAudioContext = null;

const getAudioContext = () => {
  if (typeof window === "undefined") return null;

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  if (!sharedAudioContext) {
    try {
      sharedAudioContext = new AudioContextClass();
    } catch (error) {
      devLog(`Audio unavailable for timer ping: ${error?.message}`);
      return null;
    }
  }

  return sharedAudioContext;
};

/**
 * iOS keeps an AudioContext suspended until a user gesture touches it, so every
 * timer control runs this on the way through. By the time an alarm point arrives
 * the context is already awake and the ping can play.
 */
const primeAudio = () => {
  const context = getAudioContext();
  if (context?.state === "suspended") context.resume().catch(() => {});
};

const playAlarmPing = () => {
  const context = getAudioContext();
  if (!context) return;

  if (context.state === "suspended") context.resume().catch(() => {});

  try {
    const startTime = context.currentTime;

    // Three rising notes, short enough to cut through gym noise without
    // becoming the thing everyone in the room turns around to look at.
    [660, 880, 1170].forEach((frequency, index) => {
      const noteStart = startTime + index * 0.18;
      const oscillator = context.createOscillator();
      const gain = context.createGain();

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, noteStart);

      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(0.28, noteStart + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.16);

      oscillator.connect(gain);
      gain.connect(context.destination);

      oscillator.start(noteStart);
      oscillator.stop(noteStart + 0.18);
    });
  } catch (error) {
    devLog(`Timer ping failed: ${error?.message}`);
  }
};
