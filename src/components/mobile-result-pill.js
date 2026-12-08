/**
 * A slim result bar for phones. Calculator pages put their sliders and their
 * answer in different places, so on a small screen dragging a slider can
 * hide the answer. While the watched element is off screen this pill keeps
 * the result in sight and updates live; a tap scrolls back to it.
 *
 * It stops short of the right edge so the floating feedback button in the
 * bottom-right corner stays clear.
 */

import { useEffect, useState } from "react";

export function MobileResultPill({
  watchRef,
  show = true,
  ariaLabel,
  children,
}) {
  const [watchedVisible, setWatchedVisible] = useState(true);

  useEffect(() => {
    const element = watchRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setWatchedVisible(entry.isIntersecting),
      { threshold: 0.15 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [watchRef]);

  if (!show || watchedVisible) return null;

  return (
    <button
      type="button"
      onClick={() =>
        watchRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        })
      }
      className="bg-background/95 fixed right-24 left-3 z-40 flex min-h-11 items-center justify-between gap-3 rounded-full border px-4 py-2 text-sm shadow-lg backdrop-blur lg:hidden"
      style={{ bottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
      aria-label={ariaLabel}
    >
      {children}
    </button>
  );
}
