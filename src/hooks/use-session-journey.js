import { useEffect } from "react";
import { useRouter } from "next/router";
import { visit, journey, flushJourney } from "@/lib/analytics/journey";

const selector =
  '[data-journey], a[href="/import"], a[href^="/import/"], a[href^="/import?"]';
function cta(node) {
  const guide = node.getAttribute("href")?.match(/^\/import\/([a-z-]+)/)?.[1];
  return [
    node.dataset.journey || "import",
    node.dataset.placement ||
      guide ||
      (node.closest("nav,header") ? "navigation" : "link"),
  ];
}

// Results are visibility milestones only. Clicking a ring within a chart
// must still record the ring choice, not another CTA.
const visibleSelector = selector + ", [data-journey-result]";

// Only count an invitation or result after half of it has stayed visible for a second.
// Dialogs, mobile variants and the preview banner can mount after page load.
function observeInvitations() {
  if (!window.IntersectionObserver) return;
  const timers = new Map();
  function stop(node) {
    clearTimeout(timers.get(node));
    timers.delete(node);
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const node = entry.target;
        stop(node);
        if (
          entry.intersectionRatio >= 0.5 &&
          !document.hidden &&
          entry.boundingClientRect.width
        ) {
          timers.set(
            node,
            setTimeout(() => {
              if (node.isConnected && !document.hidden) {
                if (node.dataset.journeyResult)
                  journey(node.dataset.journeyResult);
                else if (node.matches(selector)) {
                  const [kind, placement] = cta(node);
                  journey(kind + "_seen", placement);
                }
              }
              observer.unobserve(node);
              timers.delete(node);
            }, 1000),
          );
        }
      }
    },
    { threshold: 0.5 },
  );
  function watch(root) {
    if (root.matches?.(visibleSelector)) observer.observe(root);
    root
      .querySelectorAll?.(visibleSelector)
      .forEach((node) => observer.observe(node));
  }
  watch(document);
  const mutations = new MutationObserver((records) => {
    for (const record of records) {
      // The chart can already be visible when the first slider changes.
      if (record.type === "attributes") {
        stop(record.target);
        observer.unobserve(record.target);
        if (record.target.matches(visibleSelector))
          observer.observe(record.target);
      }
      for (const node of record.addedNodes)
        if (node.nodeType === 1) watch(node);
    }
  });
  mutations.observe(document.body, {
    childList: true,
    subtree: true,
    attributeFilter: ["data-journey-result"],
  });
  return () => {
    observer.disconnect();
    mutations.disconnect();
    timers.forEach(clearTimeout);
  };
}

export function useSessionJourney(status, dataSource, linked, read) {
  const router = useRouter();
  const route = router.pathname;
  const slug = route.includes("[lift]") ? router.query.lift : router.query.slug;
  useEffect(() => {
    if (!router.isReady) return;
    const page = route.includes("[")
      ? route.replace(/\[[^\]]+\]/, String(slug ?? "other"))
      : route;
    if (!visit(status, page, dataSource === "demo")) return;
    if (status === "authenticated") {
      if (linked) journey("linked");
      if (read) journey("read");
      return;
    }
    if (status !== "unauthenticated") return;
    if (route === "/import/[slug]") journey("import_source", slug);
    const params = new URLSearchParams(location.search);
    const shared = params.get("utm_source") === "sj-share";
    if (route === "/share/how-strong" || shared) journey("shared_arrival");
    if (
      route === "/how-strong-am-i" &&
      shared &&
      params.get("utm_medium") === "challenge"
    )
      journey("challenge_open");
    function click(event) {
      const node = event.target.closest?.(selector);
      if (node) {
        const [kind, placement] = cta(node);
        journey(kind + "_click", placement);
      }
      if (
        event.target.closest?.(
          'button[aria-label^="Increase "],button[aria-label^="Decrease "]',
        )
      )
        journey("stepper");
    }
    function change(event) {
      if (route.startsWith("/calculator") && event.target.matches?.("input"))
        journey("calculator");
    }
    let disconnect;
    function visibility() {
      disconnect?.();
      if (document.hidden) flushJourney();
      else disconnect = observeInvitations();
    }
    visibility();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", flushJourney);
    document.addEventListener("click", click, true);
    document.addEventListener("input", change, true);
    return () => {
      disconnect?.();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", flushJourney);
      document.removeEventListener("click", click, true);
      document.removeEventListener("input", change, true);
    };
  }, [router.isReady, route, slug, status, dataSource, linked, read]);
}
