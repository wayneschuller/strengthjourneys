import { useEffect, useRef } from "react";
import {
  useEventCallback,
  useIntersectionObserver,
  useIsClient,
} from "usehooks-ts";

import { useCoachSharing } from "@/hooks/use-coach-lifting-summary";

// Long enough on screen to have been read, not just scrolled past.
const SEEN_AFTER_MS = 1000;

/**
 * The rule behind every notice that the app uses AI. AI is on by default: when
 * an athlete has seen the notice and moves on without changing anything, the
 * default is saved, for every device. Until then it stays off and nothing is
 * sent.
 *
 * @returns {Object} `ref` for the notice's own element, `isDue` while there is
 *   an athlete to tell, and `start` to save the default straight away.
 */
export function useCoachingNotice() {
  // The saved choice is read after mount. Wait for it, so an athlete who is
  // already set up never sees the notice flash past.
  const isClient = useIsClient();
  const { sheetId, saveSharing, startChoices } = useCoachSharing();
  const { ref, isIntersecting } = useIntersectionObserver({ threshold: 1 });

  const seenSheet = useRef(null);
  useEffect(() => {
    if (!isIntersecting) return;
    const timer = setTimeout(() => {
      seenSheet.current = sheetId;
    }, SEEN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [isIntersecting, sheetId]);

  const start = useEventCallback(() => {
    if (startChoices) saveSharing(startChoices);
  });
  const startIfSeen = useEventCallback(() => {
    // Null once they have saved choices of their own, so those always stand.
    if (startChoices && seenSheet.current === sheetId) {
      saveSharing(startChoices);
    }
  });
  useEffect(() => startIfSeen, [startIfSeen]);

  return { ref, isDue: isClient && Boolean(startChoices), start };
}
