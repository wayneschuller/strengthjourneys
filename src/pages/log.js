/**
 * Main lifting session log experience. Orchestrates date browsing, sheet sync,
 * optimistic writes, coaching suggestions, and session rendering.
 */

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { NextSeo } from "next-seo";
import { useSession } from "next-auth/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useIsClient, useIsomorphicLayoutEffect } from "usehooks-ts";
import dynamic from "next/dynamic";
import { LOG_COACH_PRIMARY_MODEL_ID } from "@/lib/ai/log-coach-models";
import { useCoachReady } from "@/hooks/use-coach-account";
import { useCoachReview } from "@/hooks/use-coach-review";
import { useLiveLiftCoach } from "@/hooks/use-live-lift-coach";
import { useTodaysCoachPlanByLift } from "@/hooks/use-coach-plan";
import { useCoachLiftingSummaryInputs } from "@/hooks/use-coach-lifting-summary";
import { buildCoachLiftingSummary } from "@/lib/ai/coach-lifting-summary";
import { CoachGoalLine, LiveCoachLine } from "@/components/log/live-coach-line";
import {
  buildLiftCoachContext,
  getLiftSetsSignature,
} from "@/lib/ai/lift-coach-context";
import { startReviewFollowUpChat } from "@/lib/ai/chat-session";
import { splitCoachReview, withCoachReview } from "@/lib/session-notes";

import { useUserLiftingData } from "@/hooks/use-userlift-data";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";
import { CELEBRATION_KEYFRAMES } from "@/lib/celebration";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import { getDashboardStage } from "@/lib/home-dashboard/dashboard-stage";
import { getDemoAnchorDate } from "@/lib/import/sample-parsed-data";
import {
  AI_ASSISTANT_PATH,
  buildAiAssistantPromptLink,
  buildLogSessionMeetSummary,
  buildLogSessionPromptSummaries,
  buildLogSessionReviewPrompt,
  buildLogSessionTonnagePromptSummaries,
} from "@/lib/ai/review-prompts";
import { formatDateToYmdLocal, getDaysBetweenYmd } from "@/lib/date-utils";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { InspirationCard } from "@/components/log/inspiration-card";
import { LogMusicCard, useLogMusic } from "@/components/log/log-music-card";
import { getAnyLiftExamples } from "@/lib/any-lift-examples";
import { AddLiftButton } from "@/components/log/add-controls";
import { LogSessionSkeleton } from "@/components/log/session-summary";
import { getLiftAnchorId } from "@/components/log/utils";
import { BIG_FOUR_LIFTS, COACHED_LIFTS } from "@/lib/lifts/lift-registry";
import {
  getLiftHistoryBeforeDate,
  getNextSessionDate,
  getPerLiftTonnageStats,
  getSessionRankings,
  getPrevSessionDate,
  getSessionDates,
  getUsedSessionUrls,
} from "@/lib/log-session-selectors";
import { useLogSheetSync } from "@/components/log/use-log-sheet-sync";
import { useSessionSwipe } from "@/components/log/use-session-swipe";
import { LiftBlock } from "@/components/log/lift-block";
import { SessionCommentary } from "@/components/session-commentary";
import { useLogHighlights } from "@/components/log/use-log-highlights";
import { SessionShareDialog } from "@/components/log/session-share-dialog";
import { SessionFooterActions } from "@/components/log/session-footer-actions";
import { buildSessionCopyText } from "@/components/log/session-copy-text";
import { EmptySessionState } from "@/components/log/empty-session-state";
import { useNextLiftPlan } from "@/components/log/big-four-next-up";
import {
  buildUpFact,
  goalFact,
  previousAdvice,
  reviewWithCoachContext,
  standingFact,
  targetReachedFact,
  withCoachContext,
} from "@/lib/ai/coach-session";
import {
  checkCoachGoal,
  checkCoachNextSet,
  getHeaviestByLift,
} from "@/lib/ai/coach-plan";
import {
  AppBanner,
  AppBannerContent,
  AppBannerMessage,
} from "@/components/ui/app-banner";
import { getSheetWriteColumns } from "@/lib/import/parsers/strength-journeys-parser";
import { useLogRestTimer } from "@/hooks/use-timer";
import { LogRestTimer } from "@/components/log/log-rest-timer";
import { LogDateNav } from "@/components/log/log-date-nav";
import { WeighInStrip } from "@/components/log/weigh-in-strip";
import { SessionNotes } from "@/components/log/session-notes";
import { LogCoachingCard } from "@/components/ai-assistant/coaching-notices";
import { MeetDayBanner } from "@/components/log/meet-day-banner";
import { PreviewLogCta } from "@/components/log/preview-log-cta";

import { DRAWN_LIFT_TYPES, getLiftArtwork } from "@/components/lift-artwork";
// Server only: getStaticProps is its sole user, so it stays out of the browser bundle.
import { fetchTopPlaylistPicks } from "@/lib/playlists/playlist-store";
const BIG_FOUR = BIG_FOUR_LIFTS.map(({ liftType, slug }) => ({
  name: liftType,
  icon: getLiftArtwork(liftType),
  slug: `progress-guide/${slug}`,
}));

// Loaded only when the SJ AI Coach is asked for a review.
const CoachReviewPanel = dynamic(
  () =>
    import("@/components/log/session-coach-review").then(
      (mod) => mod.CoachReviewPanel,
    ),
  { ssr: false },
);

// Coached lifts beyond the big four follow them into the add-lift chips.
const DEFAULT_ADD_LIFT_CHIPS = COACHED_LIFTS.filter(
  ({ bigFour }) => !bigFour,
).map(({ liftType }) => ({ name: liftType, icon: null }));

const LOG_PAGE_TITLE = "Workout Log and Session Tracker | Strength Journeys";
const LOG_PAGE_DESCRIPTION =
  "A free barbell workout log. Browse the live demo, log sets in seconds with warm-up and PR context, and keep every session in a Google Sheet you own.";
const LOG_PAGE_CANONICAL_URL = "https://www.strengthjourneys.xyz/log";
const LOG_PAGE_OG_IMAGE_URL = "https://www.strengthjourneys.xyz/og/log.png";
const LOG_PAGE_KEYWORDS =
  "workout log, strength training log, barbell log, lifting tracker, workout tracker, olympic lifting log, accessory lift tracker, Google Sheets workout log, PR tracker, warmup suggestions, strength journeys";
// Copy note: this block only renders for signed-out visitors, so it is read by
// someone standing in the demo log above wondering what they are looking at.
// It answers that first, then carries the same three promises as the landing
// hero in the same order — log it in seconds, watch the number climb, keep the
// history in a sheet you own. The Google Sheet is the guarantee, not the
// feature: say it as permanence, never as spreadsheet admin.
//
// Scope note: this is not a powerlifting app and the copy must not imply it.
// Anything with reps and a weight is logged, and PR tracking, e1RM and session
// history run across every lift type (see buildTopLiftsByTypeAndReps, which
// loops all types). Strength ratings are the single Big Four exclusive, because
// LiftingStandardsKG only carries those four. State the general case first and
// the Big Four as an addition on top — never the other way round.
const LOG_PAGE_STATIC_CONTENT = {
  heading: "A free barbell workout log you will never lose",
  intro:
    "The session above is a demo, loaded with somebody else's training so you can look around before you sign in. Browse the dates, open a lift, see what your own log would look like. Once it is yours, every set, rep, weight and note lives in a Google Sheet in your own Drive, so the history you build here outlasts any app, including this one.",
  highlights: [
    "Log today's session in seconds. Open a lift and your recent sets are already there to work from.",
    "Any lift that takes reps and a weight is tracked the same way: PR badges, estimated one rep max, and warm-up jumps beside the sets that earned them.",
    "Keep the whole history in a Google Sheet you own: readable, exportable, and still yours if you never come back.",
  ],
  lifts: BIG_FOUR.map(({ name, slug }) => ({
    name,
    href: `/${slug}`,
  })),
  faq: [
    {
      question: "Is the session above real training data?",
      answer:
        "No, it is a demo log you can browse freely. Sign in and link a Google Sheet and the same view fills with your own sessions instead.",
    },
    {
      question: "Can I log lifts other than the big four?",
      answer:
        "Yes. Anything that takes reps and a weight belongs in the log: Olympic lifts, hex bar, weighted chin-ups, curls, hip thrust, whatever your program calls for. Every lift you log gets PR tracking, estimated one rep max and full session history. Strength ratings against your age, bodyweight and sex are the one thing limited to the squat, bench press, deadlift and strict press.",
    },
    {
      question: "Do I have to start logging from scratch?",
      answer:
        "No. Bring an export from Hevy, Strong, Wodify or a spreadsheet and it merges into one continuous timeline. You can preview the import before signing in.",
    },
    {
      question: "What can I record for each set?",
      answer:
        "Reps, weight, unit, a note, and an optional video link. Each set shows its PR and strength-level context beside it, so you can see what the number meant at the time.",
    },
    {
      question: "What does it cost, and who owns the data?",
      answer:
        "It is free, and the sheet is yours. It lives in your own Google Drive, Strength Journeys simply reads and writes to it, and you can revoke access or take the file elsewhere whenever you like.",
    },
  ],
};
const LOG_PAGE_STRUCTURED_DATA = [
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Strength Journeys Workout Log",
    applicationCategory: "HealthApplication",
    operatingSystem: "Web",
    url: LOG_PAGE_CANONICAL_URL,
    description: LOG_PAGE_DESCRIPTION,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    featureList: LOG_PAGE_STATIC_CONTENT.highlights,
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: LOG_PAGE_STATIC_CONTENT.faq.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: {
        "@type": "Answer",
        text: answer,
      },
    })),
  },
];

export default function LogSessionPage({
  staticContent = LOG_PAGE_STATIC_CONTENT,
  demoAnchorDate,
  anyLiftExamples,
  musicPicks = [],
}) {
  // Route-level orchestration lives here: user data, URL date state, optimistic
  // sheet writes, and the static SEO block all meet in this page component.
  // Keep row mutation details in useLogSheetSync and rendering details in
  // src/components/log so this file remains a readable page surface.
  const { status: authStatus } = useSession();
  const router = useRouter();
  const isClient = useIsClient();
  const prefersReducedMotion = useReducedMotion();
  const {
    parsedData,
    sheetInfo,
    mutate,
    isLoading,
    isValidating,
    isError,
    fetchFailed,
    rawRows,
    liftTypes,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    sessionTonnageLookup,
    meetDays,
    bestSince,
    dataSource,
    parsedDataReadAt,
    sheetLayout,
  } = useUserLiftingData();
  const { isMetric, sex, toggleIsMetric, bodyweightSeries } = useAthleteBio();
  const { toast } = useToast();
  const persistedSheetInfo = useMemo(() => {
    if (!isClient) return null;
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEYS.SHEET_INFO);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, [isClient]);
  const hasLinkedSheet = dataSource === "sheet";

  // The server renders the demo as if its last session were today, and the
  // first client render has to agree. The lifter's own local date replaces it
  // before paint. Local, not toISOString(), which is UTC and a day off in
  // AU/Asia/Pacific.
  const [todayIso, setTodayIso] = useState(
    () => demoAnchorDate ?? formatDateToYmdLocal(new Date()),
  );
  useIsomorphicLayoutEffect(() => {
    setTodayIso(formatDateToYmdLocal(new Date()));
  }, []);

  // A date the lifter or the URL chose; null follows the default below.
  const [requestedDate, setRequestedDate] = useState(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [acceptedSessionUrls, setAcceptedSessionUrls] = useState(
    () => new Set(),
  );
  const [activeNewLiftType, setActiveNewLiftType] = useState(null);
  // Which way the last date change went: 1 forward in time, -1 back, 0 for
  // a date that changed by itself. The session slides in from that side.
  const [slideDirection, setSlideDirection] = useState(0);
  const autoStartedLiftRef = useRef("");

  // Sync date from URL param after hydration.
  // Heatmap/deep links make the router query the external date source of truth.
  useEffect(() => {
    if (router.query.date && typeof router.query.date === "string") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- URL state is the external source of truth after hydration
      setRequestedDate(router.query.date);
    }
  }, [router.query.date]);

  // All unique session dates from parsedData (ascending)
  const sessionDates = useMemo(() => getSessionDates(parsedData), [parsedData]);

  // A preview log (the demo or an import) opens on its latest session when
  // today has none, so a visitor lands on real training. A lifter's own log
  // opens on today, ready to log it.
  const latestSessionDate = sessionDates.at(-1) ?? null;
  const sessionDate =
    requestedDate ??
    (!hasLinkedSheet && latestSessionDate && !sessionDates.includes(todayIso)
      ? latestSessionDate
      : todayIso);

  // Where this sheet keeps each column, sent with every write.
  const sheetColumns = useMemo(
    () => getSheetWriteColumns(sheetLayout),
    [sheetLayout],
  );

  // Which sheet the sync queue belongs to: undefined until we know, null once
  // we know there is none. A queue is never carried from one sheet to another.
  const syncSsid =
    authStatus === "loading" ||
    dataSource === "loading" ||
    dataSource === "restoring"
      ? undefined
      : authStatus === "authenticated"
        ? (sheetInfo?.ssid ?? null)
        : null;

  const rest = useLogRestTimer();

  // The session as the lifter should see it: the sheet's rows with every
  // change still on its way there drawn on top.
  const {
    syncState,
    isDeletingSession,
    isDeleteCooldownActive,
    sessionLifts: sessionLiftsWithPending,
    weighIn,
    saveWeighIn,
    deleteWeighIn,
    sessionNotes,
    canWriteSessionNotes,
    saveSessionNote,
    updateSet,
    deleteSet,
    addSet,
    addLift,
    deleteSession,
  } = useLogSheetSync({
    onSetAdded: sessionDate === todayIso ? rest.restart : undefined,
    ssid: syncSsid,
    canWrite: hasLinkedSheet,
    parsedData,
    parsedDataReadAt,
    sheetColumns,
    sessionDate,
    isMetric,
    sex,
    mutate,
    toast,
  });

  const navigateToDate = useCallback(
    (date) => {
      setSlideDirection(Math.sign(date.localeCompare(sessionDate)));
      setRequestedDate(date);
      setShowDeleteConfirm(false);
      setActiveNewLiftType(null);
      router.replace(
        { pathname: "/log", query: date !== todayIso ? { date } : {} },
        undefined,
        { shallow: true },
      );
    },
    [router, sessionDate, todayIso],
  );

  const handleDatePickerSelect = useCallback(
    (date) => {
      if (!date) return;
      navigateToDate(formatDateToYmdLocal(date));
      setDatePickerOpen(false);
    },
    [navigateToDate],
  );

  // Session dates as Date objects for the calendar picker modifier highlights
  const sessionDateObjects = useMemo(
    () => sessionDates.map((d) => new Date(d + "T00:00:00")),
    [sessionDates],
  );

  // The currently viewed date as a Date object for the calendar picker
  const selectedDateObj = useMemo(
    () => new Date(sessionDate + "T00:00:00"),
    [sessionDate],
  );

  const hasSession = Object.keys(sessionLiftsWithPending).length > 0;
  const usedSessionUrls = useMemo(
    () =>
      new Set([
        ...getUsedSessionUrls(sessionLiftsWithPending),
        ...acceptedSessionUrls,
      ]),
    [sessionLiftsWithPending, acceptedSessionUrls],
  );
  const handleSessionUrlAccepted = useCallback((url) => {
    const trimmed = url?.trim();
    if (!trimmed) return;
    setAcceptedSessionUrls((prev) => {
      if (prev.has(trimmed)) return prev;
      const next = new Set(prev);
      next.add(trimmed);
      return next;
    });
  }, []);
  const handleSessionUrlReleased = useCallback((url) => {
    setAcceptedSessionUrls((prev) => {
      if (!prev.has(url)) return prev;
      const next = new Set(prev);
      next.delete(url);
      return next;
    });
  }, []);
  // Share the exact marks the log and coach use.
  const highlights = useLogHighlights(
    sessionLiftsWithPending,
    sessionDate,
    isMetric,
  );
  const rankings = useMemo(
    () =>
      getSessionRankings({
        lifts: sessionLiftsWithPending,
        isMetric,
        topLiftsByTypeAndReps,
        topLiftsByTypeAndRepsLast12Months,
      }),
    [
      sessionLiftsWithPending,
      isMetric,
      topLiftsByTypeAndReps,
      topLiftsByTypeAndRepsLast12Months,
    ],
  );
  const perLiftTonnageStats = useMemo(
    () =>
      getPerLiftTonnageStats({
        sessionDate,
        sessionLiftsWithPending,
        sessionTonnageLookup,
      }),
    [sessionDate, sessionLiftsWithPending, sessionTonnageLookup],
  );
  // Notes still on their way to the sheet are left out, as pending sets are.
  const savedSessionNoteTexts = useMemo(
    () =>
      sessionNotes.filter((note) => !note._pending).map((note) => note.notes),
    [sessionNotes],
  );
  const coachReady = useCoachReady();
  const coachSummaryInputs = useCoachLiftingSummaryInputs({ today: todayIso });
  const { sharing } = coachSummaryInputs;
  const hasLogCoach = coachReady === true && sharing.automatic;
  // Known to be without the coach: signed out, or AI switched off.
  const isWithoutCoach =
    coachReady === false || (coachReady === true && !sharing.automatic);
  const includeNotes = sharing.notes && sharing.options.sessionData;
  const buildCoachSummary = useCallback(
    (asOf = null) => buildCoachLiftingSummary(coachSummaryInputs, asOf),
    [coachSummaryInputs],
  );
  const sessionReviewPrompt = useMemo(() => {
    const sessionSummaries = buildLogSessionPromptSummaries({
      includeNotes,
      sessionLiftsWithPending,
      isMetric,
      highlights,
      rankings,
    });
    const meetSummary = buildLogSessionMeetSummary({
      meetDays,
      bestSince,
      sessionDate,
    });
    if (sessionSummaries.length === 0) return null;

    return buildLogSessionReviewPrompt({
      sessionDate,
      sessionSummaries,
      tonnageSummaries:
        buildLogSessionTonnagePromptSummaries(perLiftTonnageStats),
      sessionNotes: includeNotes ? savedSessionNoteTexts : [],
      meetSummary,
    });
  }, [
    isMetric,
    perLiftTonnageStats,
    sessionDate,
    sessionLiftsWithPending,
    includeNotes,
    savedSessionNoteTexts,
    highlights,
    rankings,
    meetDays,
    bestSince,
  ]);
  // Signed-in lifters use their sharing choices. Don't fall back to sending
  // the whole session as a chat message when sharing is off.
  const aiSessionReviewLink = useMemo(
    () =>
      coachReady === false && sessionReviewPrompt
        ? buildAiAssistantPromptLink(sessionReviewPrompt, { resetChat: true })
        : null,
    [coachReady, sessionReviewPrompt],
  );
  const isPastSession = sessionDate < todayIso;
  const buildCoachReviewRequest = useCallback(() => {
    if (!sessionReviewPrompt || !hasLogCoach) return null;
    // An old session is reviewed as it stood that day: no later training,
    // and the server is told it is in the past.
    return {
      liftingContext: buildCoachSummary(isPastSession ? sessionDate : null),
      request: sessionReviewPrompt,
      pastSessionDate: isPastSession ? sessionDate : null,
    };
  }, [
    buildCoachSummary,
    hasLogCoach,
    sessionReviewPrompt,
    isPastSession,
    sessionDate,
  ]);
  const savedNoteText = savedSessionNoteTexts
    .map((text) => String(text ?? "").trim())
    .filter(Boolean)
    .join("\n");
  const hasSavedCoachReview = Boolean(splitCoachReview(savedNoteText).coach);
  const saveCoachReviewToNote = useCallback(
    (review) => saveSessionNote(withCoachReview(savedNoteText, review)),
    [saveSessionNote, savedNoteText],
  );

  const sessionCopyText = useMemo(
    () =>
      buildSessionCopyText({
        sessionDate,
        sessionLiftsWithPending,
        isMetric,
        sessionNotes: savedSessionNoteTexts,
      }),
    [isMetric, sessionDate, sessionLiftsWithPending, savedSessionNoteTexts],
  );
  const isToday = sessionDate === todayIso;
  // We only know the training date. Give the lifter all of the following
  // day before commenting, and leave coached and saved reviews alone.
  const sessionAgeDays = getDaysBetweenYmd(sessionDate, todayIso);
  const commentaryEntries = useMemo(() => {
    if (!isWithoutCoach || hasSavedCoachReview || sessionAgeDays < 2)
      return null;
    const entries = Object.values(sessionLiftsWithPending).flat();
    if (entries.some((entry) => entry._pending || entry._saving)) return null;
    return entries;
  }, [
    isWithoutCoach,
    hasSavedCoachReview,
    sessionAgeDays,
    sessionLiftsWithPending,
  ]);

  const effectiveSsid = sheetInfo?.ssid ?? persistedSheetInfo?.ssid ?? null;
  const { dashboardStage, sessionCount } = useMemo(
    () =>
      getDashboardStage({
        parsedData,
        rawRows,
        sheetInfo: sheetInfo ?? persistedSheetInfo,
      }),
    [parsedData, rawRows, sheetInfo, persistedSheetInfo],
  );
  // Skeleton only while there is nothing to show. The demo is there from the
  // server render on, so strangers and crawlers get real sessions.
  const showSessionBootstrap =
    parsedData === null ||
    (authStatus === "authenticated" && !!effectiveSsid && isLoading);
  // The demo painted before auth resolves. A returning lifter's pre-paint
  // mark hides it and shows the skeleton in its place (see _document.js).
  const isPresumedDemo = dataSource === "demo" && authStatus === "loading";

  // A past day's notes lead the session, above its lifts: looking back, the
  // note is the story of the day. Today they stay at the bottom, where the
  // lifter is when they finish. The choice is fixed when the day opens, so a
  // note added at the bottom of a past day stays where it was written rather
  // than jumping out of view.
  const [notesPlacement, setNotesPlacement] = useState({
    date: null,
    top: false,
  });
  if (
    !showSessionBootstrap &&
    !isLoading &&
    notesPlacement.date !== sessionDate
  ) {
    setNotesPlacement({
      date: sessionDate,
      top: !isToday && sessionNotes.length > 0,
    });
  }
  const sessionNotesOnTop =
    notesPlacement.date === sessionDate &&
    notesPlacement.top &&
    sessionNotes.length > 0;
  // A save, a background refresh or a lost connection blocks nothing: the
  // sync queues whatever the lifter does next, saves it on the phone so a
  // closed tab loses nothing, and sends it once a read of the sheet says
  // where it goes. A log shown from the copy saved on the phone takes sets
  // the same way. What does block is having nothing to log against yet, or
  // the session being deleted.
  //
  // Deleting a whole session is the exception. It is not saved on the phone
  // (replaying it later, on a sheet that may have moved on, is not worth the
  // risk), so it waits for the sheet itself to be answering.
  //
  // Nor is anything written to a sheet with no header row to go by. Sets are
  // written into the lifter's own columns, in whatever order the sheet keeps
  // them, and row 1 is what each write is checked against. A sheet read
  // purely by inference still shows its sessions, but gives a write nothing
  // firm to stand on.
  const hasUnsupportedLayout =
    hasLinkedSheet && sheetLayout !== null && sheetColumns === null;
  const isWriteBlocked =
    showSessionBootstrap ||
    isDeletingSession ||
    hasUnsupportedLayout ||
    !Array.isArray(parsedData);
  const isSessionDeleteBlocked =
    isWriteBlocked || isError || fetchFailed || parsedDataReadAt === null;

  const prevSessionDate = useMemo(
    () => getPrevSessionDate(sessionDates, sessionDate),
    [sessionDates, sessionDate],
  );

  const firstSessionDate = sessionDates[0] ?? null;

  const nextSessionDate = useMemo(
    () => getNextSessionDate(sessionDates, sessionDate, todayIso),
    [sessionDates, sessionDate, todayIso],
  );
  const sessionSwipe = useSessionSwipe({
    onPrevious: prevSessionDate ? () => navigateToDate(prevSessionDate) : null,
    onNext: nextSessionDate ? () => navigateToDate(nextSessionDate) : null,
    sessionDate,
    slideDirection,
    reducedMotion: prefersReducedMotion,
  });
  const addLiftChips = useMemo(() => {
    const seen = new Set();
    const freq = {};
    // Recency and last-trained date, as of this session's date.
    const history = getLiftHistoryBeforeDate(parsedData, sessionDate);
    if (parsedData) {
      for (const entry of parsedData) {
        freq[entry.liftType] = (freq[entry.liftType] ?? 0) + 1;
      }
    }
    const frequentExtras = Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => ({ name, icon: null }));
    // Every drawn lift is on offer, so each new drawing reaches the picker.
    const drawnLifts = DRAWN_LIFT_TYPES.map((name) => ({
      name,
      icon: getLiftArtwork(name),
    }));
    return [
      ...BIG_FOUR,
      ...DEFAULT_ADD_LIFT_CHIPS,
      ...drawnLifts,
      ...frequentExtras,
    ]
      .filter(({ name }) => {
        if (seen.has(name)) return false;
        seen.add(name);
        return true;
      })
      .map((chip) => ({
        ...chip,
        frequency: freq[chip.name] ?? 0,
        recentSets: history[chip.name]?.recentSets ?? 0,
        lastDate: history[chip.name]?.lastDate ?? null,
      }));
  }, [parsedData, sessionDate]);

  const nextLiftPlan = useNextLiftPlan({
    referenceDate: todayIso,
    dashboardStage,
  });

  const sessionLiftTypes = useMemo(
    () => Object.keys(sessionLiftsWithPending),
    [sessionLiftsWithPending],
  );

  const handleAddLift = useCallback(
    (liftType) => {
      if (!sessionLiftsWithPending[liftType]?.length) {
        setActiveNewLiftType(liftType);
      }
      return addLift(liftType);
    },
    [addLift, sessionLiftsWithPending],
  );

  // --- Unit mismatch nudge ---
  // If 100% of the user's sheet data is in one unit but their SJ preference is
  // the opposite, show a one-time toast so they can switch back easily.
  const unitNudgeShown = useRef(false);
  // Detect the all-kg/all-lb sheet case after data loads and offer a one-time
  // preference correction before new rows are written in the other unit.
  // Only the lifter's own sheet counts: the demo is all lb and paints before
  // sign-in resolves, so judging it would tell every kg lifter their sheet
  // is in lb.
  useEffect(() => {
    if (!hasLinkedSheet) return;
    if (!parsedData?.length || unitNudgeShown.current) return;
    const realEntries = parsedData.filter((e) => e.unitType);
    if (!realEntries.length) return;
    const kgCount = realEntries.filter((e) => e.unitType === "kg").length;
    const allKg = kgCount === realEntries.length;
    const allLb = kgCount === 0;
    const sheetUnit = allKg ? "kg" : allLb ? "lb" : null;
    if (!sheetUnit) return; // mixed units — no nudge
    const prefUnit = isMetric ? "kg" : "lb";
    if (sheetUnit === prefUnit) return; // no mismatch
    unitNudgeShown.current = true;
    toast({
      title: `Your spreadsheet is 100% ${sheetUnit}`,
      description: `New sets will be logged in ${prefUnit}. Switch to ${sheetUnit}?`,
      duration: 10000,
      action: (
        <ToastAction
          altText={`Switch to ${sheetUnit}`}
          onClick={() => toggleIsMetric()}
        >
          Use {sheetUnit}
        </ToastAction>
      ),
    });
  }, [hasLinkedSheet, parsedData, isMetric, toast, toggleIsMetric]);

  // Handle /log?startLift=... links from other pages by creating or focusing
  // the requested lift block after auth, sheet, and parsed data are ready.
  useEffect(() => {
    if (!router.isReady) return;
    if (authStatus !== "authenticated") return;
    if (!sheetInfo?.ssid) return;
    if (!Array.isArray(parsedData)) return;
    if (isLoading || isValidating || isError || fetchFailed) return;
    if (showSessionBootstrap) return;

    const startLift =
      typeof router.query.startLift === "string"
        ? router.query.startLift.trim()
        : "";
    if (!startLift) return;

    // Arriving from another page, the first render still has the demo's
    // anchor date as today (yesterday in AU/Asia/Pacific) and has not read the
    // URL's date. Adding now and again once the real date lands would put the
    // lift on both days, so wait for the date the lifter is on.
    const settledDate =
      typeof router.query.date === "string"
        ? router.query.date
        : formatDateToYmdLocal(new Date());
    if (sessionDate !== settledDate) return;

    const requestKey = `${sessionDate}:${startLift}`;
    if (autoStartedLiftRef.current === requestKey) return;
    autoStartedLiftRef.current = requestKey;

    const liftHash = getLiftAnchorId(startLift);
    const nextUrl = {
      pathname: "/log",
      query: sessionDate !== todayIso ? { date: sessionDate } : {},
      hash: liftHash,
    };
    const hasLiftInSession = Boolean(
      sessionLiftsWithPending[startLift]?.length,
    );

    if (hasSession && hasLiftInSession) {
      router.replace(nextUrl, undefined, { shallow: true });
      return;
    }

    void addLift(startLift).finally(() => {
      router.replace(nextUrl, undefined, { shallow: true });
    });
  }, [
    addLift,
    authStatus,
    fetchFailed,
    hasSession,
    isError,
    isLoading,
    isValidating,
    parsedData,
    router,
    sessionDate,
    sheetInfo?.ssid,
    sessionLiftsWithPending,
    showSessionBootstrap,
    todayIso,
  ]);

  // Keep hash navigation working after async lift blocks render; the target
  // anchor may not exist on the first route paint. It scrolls once per
  // destination: this effect re-runs on every set added or edited, and
  // scrolling again then yanked the page out from under the lifter's thumb.
  const scrolledHashRef = useRef(null);
  useEffect(() => {
    if (typeof window === "undefined") return;

    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;

    const target = `${router.asPath}`;
    if (scrolledHashRef.current === target) return;

    const anchorEl = document.getElementById(hash);
    if (!anchorEl) return;

    scrolledHashRef.current = target;
    anchorEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [router.asPath, sessionLiftsWithPending]);

  const { stop: stopRest } = rest;
  const handleDeleteSession = useCallback(async () => {
    if (isToday) stopRest();
    await deleteSession();
    setShowDeleteConfirm(false);
  }, [deleteSession, isToday, stopRest]);

  // --- Render ---

  // Preview mode: imported data, demo data, or unauthenticated.
  // In preview mode the full session browser renders but all write UI is hidden.
  const previewMode = !hasLinkedSheet;

  const liftCardTransition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: "easeOut" };
  const liftCardInitial = prefersReducedMotion
    ? { opacity: 1, height: "auto" }
    : { opacity: 0, y: 12, scale: 0.985, height: 0 };
  const liftCardAnimate = prefersReducedMotion
    ? { opacity: 1, height: "auto" }
    : { opacity: 1, y: 0, scale: 1, height: "auto" };
  const liftCardExit = prefersReducedMotion
    ? { opacity: 0, height: 0 }
    : { opacity: 0, y: -8, scale: 0.985, height: 0 };
  const secondaryQuoteCard = (
    <InspirationCard
      key={sessionDate}
      seedKey={sessionDate}
      title={isToday ? "For today" : "Training note"}
      variant="rail"
      delayedReveal
      revealDelayMs={1500}
    />
  );

  // Music is for the session about to happen, so only today offers it. In the
  // rails it fades in with the quote opposite; the mobile line sits where the
  // lifter is already looking, so it never waits.
  const music = useLogMusic(musicPicks, todayIso, effectiveSsid);
  const renderMusicCard = (variant, className) =>
    isToday && music ? (
      <LogMusicCard
        key={sessionDate}
        music={music}
        variant={variant}
        delayedReveal={variant === "rail"}
        revealDelayMs={1500}
        className={className}
      />
    ) : null;

  // The same date can belong to different logs. A unit switch also
  // invalidates suggested loads, which the tiles display in the active unit.
  const coachKey =
    hasLogCoach && hasLinkedSheet && sheetInfo?.ssid
      ? JSON.stringify([
          sheetInfo.ssid,
          sessionDate,
          isMetric,
          LOG_COACH_PRIMARY_MODEL_ID,
        ])
      : null;
  const showCoach = Boolean(coachKey && sessionReviewPrompt);

  // Take a review and its session into the AI Coach chat, nothing sent yet.
  const openReviewFollowUp = (review) => {
    if (!startReviewFollowUpChat({ request: sessionReviewPrompt, review })) {
      toast({
        title: "The chat could not open",
        description: "This browser is blocking storage for the site.",
      });
      return;
    }
    router.push(AI_ASSISTANT_PATH);
  };
  const savedCoachReview = splitCoachReview(savedNoteText).coach;

  const canWriteNote = canWriteSessionNotes && !previewMode && !isWriteBlocked;
  // SessionNotes draws nothing without a note it could show or write.
  const hasVisibleNote =
    canWriteNote ||
    sessionNotes.some((note) => String(note.notes ?? "").trim());
  const renderSessionNotes = (asAction) => (
    <SessionNotes
      key={sessionDate}
      notes={sessionNotes}
      canWrite={canWriteNote}
      isToday={isToday}
      onSave={saveSessionNote}
      asAction={asAction}
      onFollowUp={
        showCoach && savedCoachReview
          ? () => openReviewFollowUp(savedCoachReview)
          : null
      }
    />
  );
  const sessionNotesBlock = renderSessionNotes(false);
  // A day with lifts keeps its note among the footer actions, under the
  // review; a past day's note leads the session instead (sessionNotesOnTop).
  const notesInFooter = hasSession && !sessionNotesOnTop;

  // The live line under each lift: today only, since it coaches a session in
  // progress.
  const liftSignatures = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(sessionLiftsWithPending).map(([liftType, sets]) => [
          liftType,
          getLiftSetsSignature(sets, includeNotes),
        ]),
      ),
    [sessionLiftsWithPending, includeNotes],
  );
  // Today's plan for each lift in it, kept on the lift once started.
  const {
    byLift: coachPlanByLift,
    compareByLift: comparePlanByLift,
    note: coachPlanNote,
  } = useTodaysCoachPlanByLift({
    rulesPlan: nextLiftPlan,
    enabled: hasLogCoach && hasLinkedSheet && isToday,
  });
  const heaviestByLift = useMemo(
    () => getHeaviestByLift(parsedData, isMetric),
    [parsedData, isMetric],
  );
  // What each lift had before today. Today's own first sets are no basis for a
  // target, and a lift with no earlier rows at all is brand new.
  const { heaviestBeforeToday, liftsBeforeToday } = useMemo(() => {
    const earlier = (parsedData ?? []).filter(({ date }) => date < sessionDate);
    return {
      heaviestBeforeToday: getHeaviestByLift(earlier, isMetric),
      liftsBeforeToday: new Set(earlier.map(({ liftType }) => liftType)),
    };
  }, [parsedData, sessionDate, isMetric]);
  const checkLiftGoal = useCallback(
    (liftType, goal) =>
      checkCoachGoal(liftType, goal, { heaviestByLift, isMetric }),
    [heaviestByLift, isMetric],
  );
  const checkLiftNextSet = useCallback(
    (liftType, set) =>
      checkCoachNextSet(liftType, set, {
        heaviestByLift,
        isMetric,
        isFirstDay: !heaviestBeforeToday[liftType],
      }),
    [heaviestByLift, heaviestBeforeToday, isMetric],
  );
  // One goal per lift today: the morning suggestion's when it chose the
  // lift, otherwise the one the first live line set. Without
  // either, the next line is asked to set one.
  const buildLiftCoachRequest = useCallback(
    (liftType, previous) => {
      const goal = coachPlanByLift.get(liftType) ?? previous?.goal;
      const sets = sessionLiftsWithPending[liftType] ?? [];
      const planned = nextLiftPlan?.lifts.find(
        (lift) => lift.liftType === liftType,
      );
      const findsWeight =
        !goal && planned?.firstTimeTarget && !planned.firstTimeTarget.weight;
      const { context: liftContext, hasSets } = buildLiftCoachContext({
        liftType,
        sessionDate,
        todaySets: sets,
        otherLiftsToday: Object.keys(sessionLiftsWithPending).filter(
          (other) => other !== liftType,
        ),
        includeNotes,
        sessionNote: savedNoteText,
        parsedData,
        topLiftsByTypeAndReps,
        topLiftsByTypeAndRepsLast12Months,
        isMetric,
      });
      const context = withCoachContext(
        liftContext,
        [
          goalFact(goal, sets),
          findsWeight &&
            "Their first day on this lift, with no target weight. They start with the empty bar and add a little each set of 5 until it slows down. That is their starting weight, and the remaining work sets are done there.",
          buildUpFact(goal, sets),
          targetReachedFact(goal, sets),
          standingFact(
            goal,
            sets,
            liftType,
            coachSummaryInputs.sharing.bio ? coachSummaryInputs : null,
          ),
          coachPlanNote && `Earlier AI session plan: ${coachPlanNote}`,
          previousAdvice(previous, isMetric, sets),
        ],
        5000,
      );
      // The summary leaves today out, so it reads the same for every set and
      // the server can serve it from the prompt cache; today's sets are in
      // the lift's own facts.
      return hasSets
        ? {
            context,
            liftingContext: buildCoachLiftingSummary(coachSummaryInputs, null, {
              beforeToday: true,
            }),
            // Only a lift with some history can be given a weight to aim for.
            wantGoal: !goal && Boolean(heaviestBeforeToday[liftType]),
            // For a compare model, which asks for its own goal.
            canHaveGoal: Boolean(heaviestBeforeToday[liftType]),
          }
        : null;
    },
    [
      coachSummaryInputs,
      coachPlanByLift,
      coachPlanNote,
      nextLiftPlan,
      heaviestBeforeToday,
      isMetric,
      parsedData,
      includeNotes,
      savedNoteText,
      sessionDate,
      sessionLiftsWithPending,
      topLiftsByTypeAndReps,
      topLiftsByTypeAndRepsLast12Months,
    ],
  );
  const liveCoach = useLiveLiftCoach({
    coachKey: isToday ? coachKey : null,
    scope: sharing.cacheKey,
    signatures: liftSignatures,
    buildContext: buildLiftCoachRequest,
    checkGoal: checkLiftGoal,
    checkNextSet: checkLiftNextSet,
  });
  const coachReview = useCoachReview({
    resetKey: coachKey && `${coachKey}:${sharing.cacheKey}`,
    buildRequest: () => {
      if (!showCoach) return null;
      const payload = buildCoachReviewRequest();
      if (!payload || !isToday) return payload;
      return {
        ...payload,
        request: reviewWithCoachContext(payload.request, {
          plan: coachPlanByLift,
          note: coachPlanNote,
          live: liveCoach,
          lifts: sessionLiftsWithPending,
        }),
      };
    },
  });
  const coachPanel =
    showCoach && coachReview.state !== "idle" ? (
      <CoachReviewPanel
        review={coachReview}
        canSave={canWriteSessionNotes && !isWriteBlocked}
        onSaveToNote={saveCoachReviewToNote}
        onFollowUp={openReviewFollowUp}
        hasSavedReview={hasSavedCoachReview}
      />
    ) : null;

  // Heads the read-only lift gallery that preview visitors browse.
  const previewLogCta = <PreviewLogCta dataSource={dataSource} />;

  const addLiftControl = previewMode ? (
    <AddLiftButton
      key={sessionDate}
      readOnly
      anyLiftExamples={anyLiftExamples}
      readOnlyCta={previewLogCta}
      chips={addLiftChips}
      sessionDate={sessionDate}
      isToday={isToday}
      startCollapsed={isPastSession}
    />
  ) : (
    <AddLiftButton
      key={sessionDate}
      onAddLift={handleAddLift}
      chips={addLiftChips}
      sessionLiftTypes={sessionLiftTypes}
      sessionDate={sessionDate}
      isToday={isToday}
      disabled={isWriteBlocked}
      startCollapsed={isPastSession}
    />
  );

  const shareButton = sessionCopyText ? (
    <SessionShareDialog
      key={sessionDate}
      sessionDate={sessionDate}
      details={sessionCopyText}
      surface={isToday ? "log-today" : "log-past"}
      rankings={rankings}
      highlights={highlights}
      sessionLiftsWithPending={sessionLiftsWithPending}
      isMetric={isMetric}
    />
  ) : null;

  const sessionFooter = (
    <SessionFooterActions
      aiReviewLink={aiSessionReviewLink}
      isDeleting={isDeletingSession}
      isBlocked={isSessionDeleteBlocked}
      onCancel={() => setShowDeleteConfirm(false)}
      onConfirm={handleDeleteSession}
      onRequestConfirm={() => setShowDeleteConfirm(true)}
      previewMode={previewMode}
      sessionDate={sessionDate}
      showConfirm={showDeleteConfirm}
      shareButton={shareButton}
      embedded={isPastSession}
      onCoachReview={showCoach ? coachReview.askPair : null}
      coachPanel={coachPanel}
      notes={notesInFooter && hasVisibleNote ? renderSessionNotes(true) : null}
    />
  );

  const showRestControl =
    isToday && !previewMode && !isWriteBlocked && !isLoading;
  const restControl = showRestControl ? <LogRestTimer {...rest} /> : null;

  return (
    <>
      <NextSeo
        title={LOG_PAGE_TITLE}
        description={LOG_PAGE_DESCRIPTION}
        canonical={LOG_PAGE_CANONICAL_URL}
        openGraph={{
          url: LOG_PAGE_CANONICAL_URL,
          title: "A free barbell workout log you own",
          description:
            "Log today's session in seconds, with warm ups, PRs and notes beside every set. Every set lands in a Google Sheet you own. Try the live demo.",
          type: "website",
          images: [
            {
              url: LOG_PAGE_OG_IMAGE_URL,
              alt: "Workout log showing a deadlift session building to a lifetime best single of 463 lb, with notes and personal record badges",
            },
          ],
          site_name: "Strength Journeys",
        }}
        twitter={{
          handle: "@wayneschuller",
          site: "@wayneschuller",
          cardType: "summary_large_image",
        }}
        additionalMetaTags={[
          {
            name: "keywords",
            content: LOG_PAGE_KEYWORDS,
          },
        ]}
      />
      {/* overflow-x-clip: a session dragged sideways must not widen the
          page. Clip, not hidden, so the sticky date header still sticks. */}
      <div className="mx-auto max-w-[116rem] overflow-x-clip px-2 pb-24 sm:px-4">
        <Head>
          <script type="application/ld+json">
            {JSON.stringify(LOG_PAGE_STRUCTURED_DATA)}
          </script>
        </Head>
        <style dangerouslySetInnerHTML={{ __html: CELEBRATION_KEYFRAMES }} />
        {/* The quote rail only earns its place once the grid can guarantee
            it 10rem. Below that it gets crushed to a word per line, so from
            lg to 2xl the quote goes under the session instead and the session
            runs centred and rail-free.

            From 2xl the rails take a 10rem floor and the session column takes
            everything left over, up to 76rem, so it grows with the window
            rather than in steps that miss whatever width you sit at. */}
        <div className="2xl:grid 2xl:grid-cols-[minmax(10rem,1fr)_minmax(0,76rem)_minmax(10rem,1fr)] 2xl:gap-20">
          <aside className="hidden 2xl:block">
            <div className="sticky top-20 mr-auto w-full max-w-[10rem] space-y-4 pt-3">
              {secondaryQuoteCard}
            </div>
          </aside>

          {/* touch-pan-y: the browser keeps vertical scrolling and pinch
              zoom, and a sideways drag comes to the swipe instead. */}
          <div
            className="min-w-0 touch-pan-y touch-pinch-zoom"
            {...sessionSwipe.handlers}
          >
            {/* mx-auto matters: below 2xl there is no grid, and from 2xl the
                column is wider than this cap, so without it the session sits
                left of centre in its own space. */}
            <div className="mx-auto w-full max-w-[56rem] xl:max-w-[62rem] 2xl:max-w-none">
              <LogDateNav
                datePickerOpen={datePickerOpen}
                firstSessionDate={firstSessionDate}
                isToday={isToday}
                nextSessionDate={nextSessionDate}
                onDatePickerOpenChange={setDatePickerOpen}
                onDatePickerSelect={handleDatePickerSelect}
                onNavigateToDate={navigateToDate}
                previewMode={previewMode}
                prevSessionDate={prevSessionDate}
                selectedDateObj={selectedDateObj}
                sessionDate={sessionDate}
                sessionDateObjects={sessionDateObjects}
                syncState={syncState}
                todayIso={todayIso}
              >
                {rest.seconds > 0 && restControl}
              </LogDateNav>

              {hasUnsupportedLayout && !showSessionBootstrap && (
                <AppBanner tint="amber" role="status" className="mt-3">
                  <AppBannerContent density="compact">
                    <AppBannerMessage>
                      <strong>Logging is paused for this sheet.</strong> Sets
                      are written under your column headings, and this
                      sheet&apos;s first row has none to go by. Label row 1 with
                      Date, Lift Type, Reps and Weight over their columns and
                      logging picks up again. Everything else keeps working.
                    </AppBannerMessage>
                  </AppBannerContent>
                </AppBanner>
              )}

              {isToday && !showSessionBootstrap && !isWriteBlocked && (
                <LogCoachingCard />
              )}

              {/* The session follows a sideways drag and slides between
                  dates (see useSessionSwipe). Inside, keyed by date, so a
                  new session arrives whole instead of its lift cards
                  collapsing and growing one by one. */}
              <motion.div style={sessionSwipe.style}>
                <div key={sessionDate} className="pt-2 sm:pt-4">
                  {showSessionBootstrap && <LogSessionSkeleton />}
                  {isPresumedDemo && (
                    <div data-returning-visit="">
                      <LogSessionSkeleton />
                    </div>
                  )}

                  {/* The day's weigh-in sits above its lifts, apart from
                      them (see WeighInStrip). */}
                  {!showSessionBootstrap && !isLoading && (
                    <div
                      className={
                        isPastSession && shareButton
                          ? "flex flex-wrap items-start gap-x-2 [&>form]:w-full [&>section]:min-w-[min(100%,12rem)] [&>section]:flex-1"
                          : undefined
                      }
                    >
                      <WeighInStrip
                        restControl={!rest.seconds && restControl}
                        weighIn={weighIn}
                        bodyweightSeries={bodyweightSeries}
                        sessionDate={sessionDate}
                        todayIso={todayIso}
                        isMetric={isMetric}
                        canWrite={!previewMode && !isWriteBlocked}
                        isMeetDay={meetDays?.has(sessionDate) ?? false}
                        onSave={saveWeighIn}
                        onDelete={deleteWeighIn}
                      />
                      {isPastSession && shareButton && (
                        <div className="mb-2 ml-auto sm:mb-4">
                          {shareButton}
                        </div>
                      )}
                    </div>
                  )}

                  {!showSessionBootstrap && !isLoading && !hasSession && (
                    <div data-first-visit={isPresumedDemo ? "" : undefined}>
                      <EmptySessionState
                        addLiftChips={addLiftChips}
                        nextLiftPlan={nextLiftPlan}
                        isAddBlocked={isWriteBlocked}
                        isToday={isToday}
                        onAddLift={handleAddLift}
                        previewMode={previewMode}
                        anyLiftExamples={anyLiftExamples}
                        previewCta={previewLogCta}
                        sessionDate={sessionDate}
                      />
                      {/* Music gets picked before the first set, so on
                          smaller screens it lives here and leaves once a
                          lift is logged. Wider screens show it in a rail. */}
                      {renderMusicCard(
                        "line",
                        "mx-auto mt-8 w-full max-w-sm lg:hidden",
                      )}
                    </div>
                  )}

                  {/* A past meet gets a look back above its lifts. Never on the
                  day itself: mid-meet, the log must stay the one they know. */}
                  {!showSessionBootstrap &&
                    hasSession &&
                    isPastSession &&
                    meetDays?.has(sessionDate) && (
                      <MeetDayBanner
                        meetDay={meetDays.get(sessionDate)}
                        meetDays={meetDays}
                        bestSince={bestSince}
                        sessionDate={sessionDate}
                        todayIso={todayIso}
                        isMetric={isMetric}
                      />
                    )}

                  {sessionNotesOnTop && (
                    <div className="mb-5">{sessionNotesBlock}</div>
                  )}

                  {!showSessionBootstrap && hasSession && (
                    <div
                      className="space-y-5"
                      data-first-visit={isPresumedDemo ? "" : undefined}
                    >
                      <AnimatePresence initial={false}>
                        {Object.entries(sessionLiftsWithPending).map(
                          ([liftType, sets]) => (
                            <motion.div
                              key={`${sessionDate}-${liftType}`}
                              id={getLiftAnchorId(liftType)}
                              layout
                              initial={liftCardInitial}
                              animate={liftCardAnimate}
                              exit={liftCardExit}
                              transition={liftCardTransition}
                              className={`${restControl && rest.seconds ? "scroll-mt-32" : "scroll-mt-24"} overflow-y-hidden md:mx-[-1rem] lg:mx-[-1.5rem]`}
                            >
                              <LiftBlock
                                liftType={liftType}
                                sets={sets}
                                rankings={rankings.get(liftType)}
                                highlights={highlights.get(liftType)}
                                aiNextSet={liveCoach.nextSets[liftType] ?? null}
                                coachGoal={
                                  <CoachGoalLine
                                    liftType={liftType}
                                    sets={sets}
                                    pending={Boolean(
                                      liveCoach.goalsPending[liftType] &&
                                      heaviestBeforeToday[liftType],
                                    )}
                                    firstTime={Boolean(
                                      isToday &&
                                      coachKey &&
                                      parsedData &&
                                      !liftsBeforeToday.has(liftType),
                                    )}
                                    goal={
                                      coachPlanByLift.get(liftType) ??
                                      liveCoach.goals[liftType]
                                    }
                                    compareGoal={
                                      comparePlanByLift.get(liftType) ??
                                      liveCoach.compareGoals[liftType]
                                    }
                                  />
                                }
                                coachLine={
                                  <LiveCoachLine
                                    liftType={liftType}
                                    line={liveCoach.lines[liftType]}
                                    onToggle={(hidden) =>
                                      liveCoach.setHidden(liftType, hidden)
                                    }
                                  />
                                }
                                parsedData={parsedData}
                                sessionDate={sessionDate}
                                isMetric={isMetric}
                                topLiftsByTypeAndReps={topLiftsByTypeAndReps}
                                topLiftsByTypeAndRepsLast12Months={
                                  topLiftsByTypeAndRepsLast12Months
                                }
                                tonnageStats={
                                  perLiftTonnageStats?.[liftType] ?? null
                                }
                                dashboardStage={dashboardStage}
                                sessionCount={sessionCount}
                                isPastSession={!isToday}
                                isWriteBlocked={isWriteBlocked}
                                isDeleteCooldownActive={isDeleteCooldownActive}
                                collapseSuggestions={
                                  activeNewLiftType !== null &&
                                  Boolean(
                                    sessionLiftsWithPending[activeNewLiftType]
                                      ?.length,
                                  ) &&
                                  activeNewLiftType !== liftType
                                }
                                previewMode={previewMode}
                                onUpdateSet={
                                  previewMode ? undefined : updateSet
                                }
                                onDeleteSet={
                                  previewMode ? undefined : deleteSet
                                }
                                onAddSet={
                                  previewMode
                                    ? undefined
                                    : (prevSet) => addSet(liftType, prevSet)
                                }
                                onNavigateToDate={navigateToDate}
                                usedSessionUrls={usedSessionUrls}
                                onSessionUrlAccepted={handleSessionUrlAccepted}
                                onSessionUrlReleased={handleSessionUrlReleased}
                              />
                            </motion.div>
                          ),
                        )}
                      </AnimatePresence>

                      {commentaryEntries && (
                        <SessionCommentary
                          compact
                          sessionDate={sessionDate}
                          entries={commentaryEntries}
                        />
                      )}

                      {isPastSession ? (
                        <div
                          className={
                            aiSessionReviewLink || showCoach
                              ? "grid grid-cols-1 gap-3 sm:grid-cols-3"
                              : "grid grid-cols-1 gap-3 sm:grid-cols-2"
                          }
                        >
                          {addLiftControl}
                          {sessionFooter}
                        </div>
                      ) : (
                        <>
                          {addLiftControl}
                          {sessionFooter}
                        </>
                      )}
                    </div>
                  )}

                  {/* A day with lifts keeps its note among the footer actions
                      (notesInFooter); a past day's note leads the session
                      (sessionNotesOnTop). A day with no lifts can still hold
                      one, and it sits here. */}
                  {!showSessionBootstrap &&
                    !isLoading &&
                    !sessionNotesOnTop &&
                    !notesInFooter && (
                      <div className="mt-5">{sessionNotesBlock}</div>
                    )}
                </div>
              </motion.div>

              <div className="mt-10 hidden items-start gap-4 lg:flex 2xl:hidden">
                <div className="w-[11rem]">{secondaryQuoteCard}</div>
                {renderMusicCard("rail", "w-[11rem]")}
              </div>
            </div>
          </div>

          <aside className="hidden 2xl:block">
            <div className="sticky top-20 ml-auto w-full max-w-[10rem] pt-3">
              {renderMusicCard("rail")}
            </div>
          </aside>
        </div>
        {authStatus !== "authenticated" && (
          <LogStaticContent content={staticContent} />
        )}
      </div>
    </>
  );
}

LogSessionPage.pageTitle = "Log";
LogSessionPage.pageDescription =
  "Log your lifting session and track your progress.";

// The demo log ends on the anchor date, so the HTML reads like a lifter who
// trained today. Regenerating hourly keeps it within a day of now.
export async function getStaticProps() {
  return {
    props: {
      staticContent: LOG_PAGE_STATIC_CONTENT,
      demoAnchorDate: getDemoAnchorDate(),
      // The cached HTML and its first client render must share the same hour.
      anyLiftExamples: getAnyLiftExamples(),
      // Read with the hourly rebuild, so the music card costs no request per
      // visit. An empty list (KV down) just hides the card.
      musicPicks: await fetchTopPlaylistPicks(),
    },
    revalidate: 3600,
  };
}

function LogStaticContent({ content }) {
  return (
    <section
      data-first-visit=""
      aria-labelledby="log-static-heading"
      className="border-border/50 mx-auto mt-14 max-w-[56rem] border-t pt-8"
    >
      <div className="space-y-3">
        <h1 id="log-static-heading" className="text-2xl font-semibold">
          {content.heading}
        </h1>
        <p className="text-muted-foreground max-w-3xl text-sm leading-6">
          {content.intro}
        </p>
      </div>
      <ul className="mt-5 grid gap-3 text-sm md:grid-cols-3">
        {content.highlights.map((highlight) => (
          <li
            key={highlight}
            className="border-border/60 bg-background/60 rounded-lg border p-4 leading-6"
          >
            {highlight}
          </li>
        ))}
      </ul>
      <dl className="mt-6 space-y-4">
        {content.faq.map(({ question, answer }) => (
          <div key={question}>
            <dt className="font-medium">{question}</dt>
            <dd className="text-muted-foreground mt-1 text-sm leading-6">
              {answer}
            </dd>
          </div>
        ))}
      </dl>
      <div className="border-border/50 mt-6 border-t pt-5">
        <h2 className="text-base font-semibold">
          Log any lift, not just the big four
        </h2>
        <p className="text-muted-foreground mt-2 max-w-3xl text-sm leading-6">
          If a movement takes reps and a weight it belongs here, and every lift
          you log is tracked the same way: personal records, estimated one rep
          max, and session history. The squat, bench press, deadlift and strict
          press add one thing on top: strength ratings for your age, bodyweight
          and sex, plus a progress guide of their own.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {content.lifts.map(({ name, href }) => (
            <li key={name}>
              <Link
                href={href}
                className="border-border bg-background hover:bg-muted inline-flex rounded-full border px-3 py-1.5 text-sm font-medium transition-colors"
              >
                {name} progress guide
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
