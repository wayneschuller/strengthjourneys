/**
 * The SJ AI Coach's live line under a lift's sets on /log (see
 * use-live-lift-coach.js): one sentence in small muted text, faded while a
 * fresh one is on its way, with a quiet close that silences this lift for
 * the day. It sits above the suggestion tiles and never marks one of them.
 */
import { Sparkles, X } from "lucide-react";

import { cn } from "@/lib/utils";

export function LiveCoachLine({ line, onDismiss }) {
  if (!line) return null;
  const { text, loading } = line;
  if (!text) {
    return (
      <p
        className="text-muted-foreground mx-4 mt-3 flex items-center gap-2 text-sm md:mx-5"
        aria-live="polite"
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0 animate-pulse" aria-hidden />
        <span className="sr-only">SJ AI Coach is reading your sets</span>
      </p>
    );
  }
  return (
    <div
      className="text-muted-foreground mx-4 mt-3 flex items-start gap-2 text-sm md:mx-5"
      aria-live="polite"
    >
      <Sparkles
        className={cn(
          "mt-0.5 h-3.5 w-3.5 shrink-0",
          loading && "animate-pulse",
        )}
        aria-hidden
      />
      <p className={cn("flex-1 transition-opacity", loading && "opacity-50")}>
        <span className="sr-only">SJ AI Coach: </span>
        {text}
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Quiet the coach for this lift today"
        className="hover:text-foreground -m-1 shrink-0 rounded p-1 opacity-60 transition-opacity hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}
