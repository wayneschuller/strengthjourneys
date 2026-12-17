import { useRef } from "react";
import { useInView, useReducedMotion } from "motion/react";

import { LiftingRobot } from "@/components/ai-assistant/lifting-robot";
import { cn } from "@/lib/utils";

export function LogCoachAvatar({ busy, celebrate, className }) {
  const frame = useRef(null);
  const visible = useInView(frame, { amount: 0.5 });
  const reducedMotion = useReducedMotion();
  const animate = visible && !reducedMotion;

  return (
    <span
      ref={frame}
      aria-hidden
      className={cn("inline-block h-6 w-8 shrink-0", className)}
    >
      {/* Preserve the outer drawing and inner face sizes inside shadcn buttons. */}
      <LiftingRobot
        className="size-full! text-current [&_svg]:size-[28px]!"
        disableBlink={!animate}
        lifting={animate && (busy || celebrate)}
        repeat={animate && busy}
        isHappy={!busy}
        move={animate && celebrate ? { name: "coach-bot-cheer" } : undefined}
      />
    </span>
  );
}
