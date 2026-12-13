import {
  idle,
  maxEvents,
  journeyEvents,
  detailPattern,
  pagePattern,
} from "@/lib/analytics/journey-schema";

// Only a pending Google trip can continue an anonymous visit after login.
// Snapshots replace shorter copies, so a later flush also repairs a lost batch.
const key = "sj:journey:v1";
let current,
  enabled = false,
  timer;
let page = "/",
  demo = false;
function referral() {
  const query = new URLSearchParams(location.search);
  if (
    query.has("gclid") ||
    /^(cpc|paid|ppc|paid_social)$/i.test(query.get("utm_medium"))
  )
    return "paid";
  if (
    location.pathname === "/share/how-strong" ||
    query.get("utm_source") === "sj-share"
  )
    return "shared";
  if (!document.referrer) return "direct";
  const host = new URL(document.referrer).hostname;
  if (host === location.hostname) return "internal";
  if (host === "com.google.android.googlequicksearchbox") return "google";
  if (/(^|\.)google\.(?:com?|[a-z]{2})(?:\.[a-z]{2})?$/.test(host))
    return "google";
  if (/(^|\.)(bing|duckduckgo|yahoo|ecosia)\./.test(host)) return "search";
  if (/(^|\.)(reddit|instagram|facebook|tiktok|x|youtube)\.com$/.test(host))
    return "social";
  return "referral";
}

function flush() {
  clearTimeout(timer);
  timer = null;
  if (!current) return;
  try {
    fetch("/api/journey", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(current),
      keepalive: true,
      referrerPolicy: "no-referrer",
    }).catch(() => {});
  } catch {
    /* Analytics must never block navigation. */
  }
}

// The wall clock can jump during a visit. Keep elapsed time monotonic
// within each document and comparable across same-tab navigations.
function journeyNow() {
  return Math.round(performance.timeOrigin + performance.now());
}
function begin(now) {
  const source = current ? "internal" : referral();
  current = {
    id: crypto.randomUUID(),
    start: now,
    source,
    device:
      innerWidth < 640 ? "mobile" : innerWidth < 1024 ? "tablet" : "desktop",
    events: [],
  };
}
const has = (name) => current.events.some((e) => e.name === name);
const expired = (now) =>
  !current ||
  now - current.start - current.events.at(-1).ms >= idle ||
  now - current.start > 86400000;

function append(name, detail, now) {
  const events = current.events;
  if (events.length >= maxEvents) return;
  // Repeated moves on the same slider count once per page. Keep retries.
  if (name === "page") {
    if (events.findLast((e) => e.name === "page")?.page === page) return;
  } else if (
    ![
      "file",
      "picker",
      "invalid_file",
      "import_error",
      "imported",
      "google",
      "import_click",
      "signin_click",
      "primer",
      "primer_dismissed",
      "save_click",
      "rank_click",
      "rank_invalid",
      "story_native",
      "story_shared",
      "story_cancel",
      "story_failed",
    ].includes(name) &&
    events.some(
      (e) => e.name === name && e.page === page && e.detail === detail,
    )
  )
    return;
  if (
    events.length >= maxEvents - 12 &&
    ![
      "google",
      "imported",
      "signed_in",
      "linked",
      "read",
      "typed_preview",
    ].includes(name)
  )
    return;
  events.push({
    name,
    page,
    detail,
    ms: Math.max(events.at(-1)?.ms ?? 0, now - current.start),
  });
}
export function journey(name, detail = "") {
  try {
    if (!enabled || !journeyEvents.has(name)) return;
    const now = journeyNow();
    if (expired(now)) {
      if (current && has("signed_in")) return;
      flushJourney();
      begin(now);
    }
    if (has("signed_in") && (!["linked", "read"].includes(name) || has(name)))
      return;
    const before = current.events.length;
    if (!before) append("page", "", now);
    append(
      name,
      typeof detail === "string" && detailPattern.test(detail) ? detail : "",
      now,
    );
    const events = current.events;
    if (events.length === before) return;
    if (name === "page") {
      const pages = new Set(
        events.filter((e) => e.name === "page").map((e) => e.page),
      );
      if (pages.size === 2 && !has("second_page"))
        append("second_page", "", now);
      const tools = [...pages].filter((p) =>
        /^\/(calculator|strength-levels|how-strong-am-i|plate-milestones|1000lb-|200-300-|warm-up-sets)/.test(
          p,
        ),
      );
      if (tools.length === 2 && !has("second_tool"))
        append("second_tool", "", now);
      if (tools.length === 3 && !has("third_tool"))
        append("third_tool", "", now);
    }
    if (["bench", "deadlift", "squat", "press"].includes(name)) {
      const lifts = ["bench", "deadlift", "squat", "press"].filter(has);
      if (lifts.length === 2 && !has("second_lift"))
        append("second_lift", "", now);
      if (lifts.length === 3 && !has("three_lifts"))
        append("three_lifts", "", now);
    }
    if (
      demo &&
      ["/", "/log", "/lift-explorer", "/visualizer", "/tonnage"].includes(
        page,
      ) &&
      !has("signed_in")
    )
      append("demo", "", now);
    try {
      sessionStorage.setItem(key, JSON.stringify(current));
    } catch {
      /* In-memory only. */
    }
    if (["google", "signed_in", "imported", "read"].includes(name)) flush();
    else if (!timer) timer = setTimeout(flush, 650);
  } catch {
    /* Storage and browser features are optional. */
  }
}

export function visit(status, path, isDemo) {
  enabled = false;
  try {
    if (
      status === "loading" ||
      navigator.globalPrivacyControl ||
      navigator.doNotTrack === "1" ||
      navigator.webdriver
    )
      return;
    page = pagePattern.test(path) ? path : "/other";
    demo = isDemo;
    if (!current) {
      try {
        current = JSON.parse(sessionStorage.getItem(key));
      } catch {
        /* Storage unavailable. */
      }
      if (!current?.events?.length || expired(journeyNow())) current = null;
    }
    if (status === "authenticated") {
      if (!current || !has("google") || expired(journeyNow())) return;
      enabled = true;
      journey("signed_in");
      return true;
    }
    if (current && has("signed_in")) {
      flushJourney();
      current = null;
    }
    enabled = true;
    journey("page");
    return true;
  } catch {
    enabled = false;
  }
}

export function pendingJourneyId() {
  return (enabled && current?.id) || null;
}
export function flushJourney() {
  if (timer) flush();
}
