/**
 * The coach shared by the landing card, log and chat. Keep the drawing separate
 * so the public home page doesn't load the chat composer or its provider.
 */
import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";

import { cn } from "@/lib/utils";

// The card has separate phone and desktop icons. Only mount the blinking
// face for the visible one, and let the whole link trigger a press.
export function LandingCoach({ size, className }) {
  const frame = useRef(null);
  const visible = useInView(frame, { amount: 0.5 });
  const [lifting, setLifting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const link = frame.current.closest("a");
    const press = () => {
      clearTimeout(timer);
      setLifting(true);
    };
    const timer = setTimeout(press, 1600);
    link?.addEventListener("pointerenter", press);
    link?.addEventListener("focus", press);
    return () => {
      clearTimeout(timer);
      link?.removeEventListener("pointerenter", press);
      link?.removeEventListener("focus", press);
    };
  }, [visible]);

  return (
    <span
      ref={frame}
      aria-hidden
      className={cn("block", className)}
      style={{ height: size, width: (size * 4) / 3 }}
    >
      {visible && (
        <LiftingRobot
          lifting={lifting}
          isHappy={lifting}
          onRest={() => setLifting(false)}
          className="size-full text-current"
        />
      )}
    </span>
  );
}

// The same bar moves from the rack position to lockout on each press.
// Keep the face independent so it can still glance at a suggested question.
export function LiftingRobot({ className, lifting, repeat, onRest, ...face }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 64 48"
      className={cn("text-foreground overflow-visible", className)}
      fill="currentColor"
    >
      <CoachRobot {...face} />
      <g
        className={cn(lifting && "coach-press", repeat && "coach-press-repeat")}
        onAnimationEnd={onRest}
      >
        <path
          d="M2 39H62"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {[0, 1].map((side) => (
          <g
            key={side}
            transform={side ? "translate(64 0) scale(-1 1)" : undefined}
          >
            <rect
              x="5"
              y="33"
              width="4"
              height="12"
              rx="1.5"
              className="text-chart-2"
            />
            <rect
              x="10"
              y="30"
              width="5"
              height="18"
              rx="2"
              className="text-chart-1"
            />
            <rect
              x="17"
              y="35.5"
              width="6"
              height="7"
              rx="2.5"
              stroke="currentColor"
              strokeWidth="1.5"
              fill="var(--background)"
            />
          </g>
        ))}
      </g>
    </svg>
  );
}

/**
 * The robot head, drawn to match the Lucide Bot icon so it can blink, glance
 * and smile. Blinks on its own every few seconds, sometimes twice.
 */
function CoachRobot({
  look = { x: 0, y: 0 },
  isHappy,
  isCelebrating,
  disableBlink = false,
  move = {},
}) {
  const [blink, setBlink] = useState({ name: null, count: 0 });

  useEffect(() => {
    if (disableBlink) return;
    let timer;
    const scheduleNext = () => {
      timer = setTimeout(
        () => {
          setBlink((previous) => ({
            name:
              Math.random() < 0.25
                ? "coach-bot-blink-double"
                : "coach-bot-blink",
            count: previous.count + 1,
          }));
          scheduleNext();
        },
        2000 + Math.random() * 4000,
      );
    };
    scheduleNext();
    return () => clearTimeout(timer);
  }, [disableBlink]);

  return (
    // The key restarts the move even when the same one repeats
    <svg
      key={move.count}
      x="18"
      y="10"
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn("overflow-visible", move.name)}
    >
      <path d="M12 8V5" />
      <circle
        cx="12"
        cy="3.5"
        r="1.25"
        fill="currentColor"
        className={isCelebrating ? "coach-bot-antenna-glow" : undefined}
      />
      <rect x="4" y="8" width="16" height="12" rx="3.5" />
      <path d="M2 13v2M22 13v2" />
      <g
        style={{
          transform: `translate(${look.x * 1.5}px, ${look.y * 1.1}px)`,
          transition: "transform 250ms ease-out",
        }}
      >
        <g key={blink.count} className={blink.name ?? undefined}>
          <rect
            x="8"
            y="11.75"
            width="2"
            height="3"
            rx="1"
            fill="currentColor"
            stroke="none"
          />
          <rect
            x="14"
            y="11.75"
            width="2"
            height="3"
            rx="1"
            fill="currentColor"
            stroke="none"
          />
        </g>
      </g>
      <path
        d={isHappy ? "M9.5 16.75q2.5 1.9 5 0" : "M10.5 17.25q1.5 0.7 3 0"}
      />
    </svg>
  );
}
