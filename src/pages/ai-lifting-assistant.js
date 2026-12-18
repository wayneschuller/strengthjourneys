/**
 * AI Lifting Assistant page. Builds an opt-in, compact lifting-context prompt
 * from local user data and streams model responses through the chat API.
 */
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useRouter } from "next/router";
import { NextSeo } from "next-seo";
import { useSession } from "next-auth/react";
import { useChat } from "@ai-sdk/react";
import { defaultRemarkPlugins } from "streamdown";
import {
  remarkLiftGuideLinks,
  linkifyLiftGuideMarkdown,
} from "@/lib/lift-guide-links";
import {
  chatRehypePlugins,
  remarkHighlights,
  remarkItalicQuotes,
  remarkSessionDateLinks,
  remarkSetChips,
  remarkTakeawayLabels,
} from "@/lib/remark-chat-formatting";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import {
  clearAiAssistantPrompt,
  readAiAssistantPrompt,
} from "@/lib/ai/review-prompts";
import {
  AI_CHAT_ANON_WARN_AT_REMAINING,
  AI_CHAT_AUTH_WARN_AT_REMAINING,
  parseAiChatQuotaFromHeaders,
} from "@/lib/ai/chat-quota-limits";
import { devLog } from "@/lib/processing-utils";
import { RelatedArticles } from "@/components/articles/article-cards";
import { AiReplyFeedback } from "@/components/feedback/ai-reply-feedback";
import { ModelSwitcher } from "@/components/ai-assistant/model-switcher";
import {
  DEFAULT_CHAT_MODEL_ID,
  canUseChatModel,
  findChatModel,
  resolveChatModelId,
} from "@/lib/ai/chat-model-catalog";
import { buildLiftingContext } from "@/lib/ai/lifting-context";
import {
  getOpeningAudience,
  getOpeningSuggestions,
} from "@/lib/ai/opening-suggestions";
import { readOpeningSuggestionScores } from "@/lib/ai/opening-suggestion-stats";
import {
  readRecentOpeningKeys,
  useOpeningSuggestionTracking,
} from "@/hooks/use-opening-suggestion-tracking";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
  MessageAction,
  MessageActions,
  MessageLink,
} from "@/components/ai-elements/message";
import { GoogleSignInButton } from "@/components/onboarding/google-sign-in";
import {
  Source,
  Sources,
  SourcesContent,
  SourcesTrigger,
} from "@/components/ai-elements/sources";

import {
  PromptInput,
  PromptInputBody,
  PromptInputProvider,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";

import { PageContainer } from "@/components/page-header";

import { Button } from "@/components/ui/button";
import { useLocalStorage, useReadLocalStorage } from "usehooks-ts";
import { useUserLiftingData, isOwnData } from "@/hooks/use-userlift-data";
import { cn } from "@/lib/utils";
import {
  ArrowUp,
  LockKeyhole,
  DownloadIcon,
  SquarePen,
  CheckIcon,
  CopyIcon,
  Dumbbell,
  HeartPulse,
  PartyPopper,
  TrendingUp,
} from "lucide-react";
import { BioDetailsCard } from "@/components/ai-assistant/bio-details-card";
import { LiftingDataCard } from "@/components/ai-assistant/lifting-data-card";
import { PersonalizationDialog } from "@/components/ai-assistant/personalization-dialog";
import {
  CoachWelcome,
  CoachReplyMark,
  FollowUpSuggestions,
} from "@/components/ai-assistant/coach-welcome";
import { toKg } from "@/lib/weight-units";
import {
  describeStandout,
  findDayStandouts,
  getStandoutWeight,
} from "@/lib/best-since";
import { groupSessionNotesByDate } from "@/lib/session-notes";
import { getSheetSessionNotes } from "@/lib/import/parsers/strength-journeys-parser";
import {
  ChatQuotaLimitNotice,
  ChatQuotaMeter,
} from "@/components/ai-assistant/chat-quota-meter";
import { useAthleteBio } from "@/hooks/use-athlete-biodata";

import { getRelatedArticles } from "@/lib/articles";

export async function getStaticProps() {
  const RELATED_ARTICLES_CATEGORY = "AI Lifting Assistant";
  const relatedArticles = getRelatedArticles(RELATED_ARTICLES_CATEGORY);

  // How often each opening suggestion started a chat, for the page to favour
  // the ones that work. Refreshed hourly; with KV down every prompt is equal.
  let openingScores = null;
  try {
    openingScores = await readOpeningSuggestionScores();
  } catch (error) {
    console.error("Opening suggestion scores unavailable:", error);
  }

  return {
    props: {
      relatedArticles,
      openingScores,
    },
    revalidate: 3600,
  };
}

/**
 * AI Lifting Assistant page. Renders SEO metadata and delegates rendering to AILiftingAssistantMain.
 * @param {Object} props
 * @param {Array} props.relatedArticles - Articles related to the AI Lifting Assistant topic.
 * @param {Object|null} props.openingScores - [picked, shown] per audience and opening prompt.
 */
export default function AILiftingAssistantPage({
  relatedArticles,
  openingScores,
}) {
  // OG Meta Tags
  const canonicalURL = "https://www.strengthjourneys.xyz/ai-lifting-assistant";
  const description =
    "Free AI Lifting Assistant. Talk to your lifting Data. Receive tailored recommendations to boost your strength training.";
  const title = "AI Lifting Assistant | Strength Journeys";
  const keywords =
    "AI lifting assistant, personalized lifting advice, strength training, lifting progress tracker, weightlifting analysis, barbell lifting, strength goals, fitness AI";
  const ogImageURL =
    "https://www.strengthjourneys.xyz/og/ai-lifting-assistant.png";

  return (
    <>
      <NextSeo
        title={title}
        description={description}
        canonical={canonicalURL}
        openGraph={{
          url: canonicalURL,
          title: "AI Lifting Assistant: a coach who reads your training",
          description:
            "Ask anything about strength training, or share your lifting history for answers built on your own sets, PRs and progress. Free.",
          type: "website",
          images: [
            {
              url: ogImageURL,
              alt: "AI Lifting Assistant with a message box and suggested questions for the athlete",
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
            content: keywords,
          },
        ]}
      />
      {/* Keep the main component separate. I learned the hard way if it breaks server rendering you lose static metadata tags */}
      <AILiftingAssistantMain
        relatedArticles={relatedArticles}
        openingScores={openingScores}
      />
    </>
  );
}

/**
 * Inner client component for the AI Lifting Assistant page. Assembles the user profile and lifting data
 * context strings and renders the chat card alongside bio and lifting data configuration panels.
 * @param {Object} props
 * @param {Array} props.relatedArticles - Articles to display in the related articles section.
 * @param {Object|null} props.openingScores - [picked, shown] per audience and opening prompt.
 */
function AILiftingAssistantMain({ relatedArticles, openingScores }) {
  const {
    age,
    setAge,
    isMetric,
    sex,
    setSex,
    bodyWeight,
    bodyweightSeries,
    setBodyWeight,
    standards,
    toggleIsMetric,
  } = useAthleteBio();

  const [height, setHeight] = useLocalStorage(
    LOCAL_STORAGE_KEYS.ATHLETE_HEIGHT,
    170,
    {
      initializeWithValue: false,
    },
  ); // Default height in cm

  const [userLiftingMetadata, setUserLiftingMetaData] = useLocalStorage(
    LOCAL_STORAGE_KEYS.USER_LIFTING_METADATA,
    {
      all: false,
      records: false,
      trainingLoad: false,
      frequency: false,
      consistency: false,
      sessionData: false,
    },
    { initializeWithValue: false },
  );

  const {
    parsedData,
    dataSource,
    importedFormatName,
    liftTypes,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    sessionTonnageLookup,
    meetDays,
  } = useUserLiftingData();

  const [shareBioDetails, setShareBioDetails] = useLocalStorage(
    LOCAL_STORAGE_KEYS.SHARE_BIO_DETAILS_AI,
    false,
    { initializeWithValue: false },
  );
  const hasSharedTrainingData = hasAnySharedTrainingData(userLiftingMetadata);
  const hasSharedFullTrainingData =
    hasAllSharedTrainingData(userLiftingMetadata);
  const suggestionContext = useMemo(() => {
    const prioritizedLifts = hasSharedTrainingData
      ? getPrioritizedLiftTypes({
          liftTypes,
          parsedData,
          topLiftsByTypeAndReps,
          limit: 2,
        })
      : [];

    return {
      age: shareBioDetails ? age : null,
      primaryLift: prioritizedLifts[0] ?? null,
      secondaryLift: prioritizedLifts[1] ?? null,
      recentSessionDate: hasSharedTrainingData
        ? getMostRecentSessionDate(parsedData)
        : null,
      latestSessionPR:
        hasSharedTrainingData && isOwnData(dataSource)
          ? getLatestSessionPR(parsedData)
          : null,
    };
  }, [
    age,
    dataSource,
    hasSharedTrainingData,
    liftTypes,
    parsedData,
    shareBioDetails,
    topLiftsByTypeAndReps,
  ]);

  const e1rmFormula =
    useReadLocalStorage(LOCAL_STORAGE_KEYS.FORMULA, {
      initializeWithValue: false,
    }) ?? "Brzycki";

  // Built on demand (when a message is sent, or the preview is opened), never
  // on page load: nothing needs the text until then, and the lifter's
  // settings keep changing while the page settles.
  const buildCoachContext = useCallback(() => {
    if (dataSource === "demo") return "";
    return buildLiftingContext({
      parsedData,
      liftTypes,
      topLiftsByTypeAndReps,
      topLiftsByTypeAndRepsLast12Months,
      sessionTonnageLookup,
      meetDays,
      options: userLiftingMetadata,
      bio: shareBioDetails
        ? { age, sex, bodyWeight, heightCm: height, bodyweightSeries }
        : null,
      isMetric,
      standards,
      e1rmFormula,
      sessionNotesByDate: groupSessionNotesByDate(
        getSheetSessionNotes(parsedData),
      ),
      today: format(new Date(), "yyyy-MM-dd"),
    });
  }, [
    age,
    bodyWeight,
    bodyweightSeries,
    e1rmFormula,
    height,
    dataSource,
    isMetric,
    liftTypes,
    meetDays,
    parsedData,
    sessionTonnageLookup,
    sex,
    shareBioDetails,
    standards,
    topLiftsByTypeAndReps,
    topLiftsByTypeAndRepsLast12Months,
    userLiftingMetadata,
  ]);

  return (
    <PageContainer>
      <AILiftingAssistantCard
        hasSharedBioData={dataSource !== "demo" && shareBioDetails}
        hasSharedFullTrainingData={
          dataSource !== "demo" && hasSharedFullTrainingData
        }
        hasSharedTrainingData={dataSource !== "demo" && hasSharedTrainingData}
        hasLiftingLog={isOwnData(dataSource)}
        dataSource={dataSource}
        importedFrom={dataSource === "import" ? importedFormatName : null}
        loggedLiftTypes={dataSource === "demo" ? undefined : liftTypes}
        loggedSessionDates={
          dataSource === "demo"
            ? undefined
            : sessionTonnageLookup?.allSessionDates
        }
        personalizationControls={
          <PersonalizationDialog
            enabled={
              dataSource !== "demo" &&
              (shareBioDetails || hasSharedTrainingData)
            }
            buildSummary={buildCoachContext}
          >
            <BioDetailsCard
              age={age}
              setAge={setAge}
              bodyWeight={bodyWeight}
              setBodyWeight={setBodyWeight}
              isMetric={isMetric}
              toggleIsMetric={toggleIsMetric}
              sex={sex}
              setSex={setSex}
              height={height}
              setHeight={setHeight}
              shareBioDetails={shareBioDetails}
              setShareBioDetails={setShareBioDetails}
              embedded
            />
            <LiftingDataCard
              selectedOptions={userLiftingMetadata}
              setSelectedOptions={setUserLiftingMetaData}
              embedded
            />
          </PersonalizationDialog>
        }
        suggestionContext={suggestionContext}
        buildCoachContext={buildCoachContext}
        relatedArticles={relatedArticles}
        openingScores={openingScores}
      />
    </PageContainer>
  );
}

// Names the latest session by how long ago it was, in the lifter's local
// calendar, for the "Review {session}" prompt. The coach's context carries the
// exact date, so this stays clear.
function describeLatestSession(recentSessionDate, hasPR) {
  const session = hasPR ? "PR session" : "training session";
  if (!recentSessionDate) return `my latest ${session}`;
  const daysAgo = getDaysAgo(recentSessionDate);
  if (daysAgo <= 0) return `today's ${session}`;
  if (daysAgo === 1) return `yesterday's ${session}`;
  return `my ${session} from ${daysAgo} days ago`;
}

function getDaysAgo(date) {
  return differenceInCalendarDays(new Date(), parseISO(date));
}

function hasAnySharedTrainingData(userLiftingMetadata) {
  return Boolean(
    userLiftingMetadata?.all ||
    userLiftingMetadata?.records ||
    userLiftingMetadata?.trainingLoad ||
    userLiftingMetadata?.frequency ||
    userLiftingMetadata?.consistency ||
    userLiftingMetadata?.sessionData,
  );
}

function hasAllSharedTrainingData(userLiftingMetadata) {
  if (userLiftingMetadata?.all) return true;

  return Boolean(
    userLiftingMetadata?.records &&
    userLiftingMetadata?.trainingLoad &&
    userLiftingMetadata?.frequency &&
    userLiftingMetadata?.consistency &&
    userLiftingMetadata?.sessionData,
  );
}

// One per visit, and a new one for each new chat. Suggestions render only
// after hydration, so the server's draw never has to match.
function newSuggestionSeed() {
  return Math.random().toString(36).slice(2);
}

function getStablePromptOffset(value, modulo) {
  if (!value || modulo <= 0) return 0;

  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) % modulo;
  }

  return hash;
}

// Each opening prompt wears an icon for what it draws on: the lifter's log,
// their body, general lifting knowledge, or just fun.
const SUGGESTION_ICONS = {
  data: TrendingUp,
  health: HeartPulse,
  general: Dumbbell,
  playful: PartyPopper,
};

// A fresh PR is cheered for this many days after the session.
const PR_CELEBRATION_DAYS = 3;

/**
 * The welcome's greeting and line under it, plus the PR pill when the latest
 * session set a record in the last few days.
 */
function getWelcomeCopy({
  dateKey,
  displayName,
  greetingIndex,
  hasSharedTrainingData,
  latestSessionPR,
}) {
  const firstName = displayName?.trim().split(/\s+/)[0];
  const name = firstName && !firstName.includes("@") ? firstName : "athlete";
  const daysAgo = latestSessionPR ? getDaysAgo(latestSessionPR.date) : Infinity;
  if (latestSessionPR && daysAgo <= PR_CELEBRATION_DAYS) {
    const { kind, standout, liftType, reps, weight, unitType } =
      latestSessionPR;
    const lift = `${liftType} ${reps}@${weight}${unitType}`;
    const greeting =
      kind === "lifetime"
        ? daysAgo <= 0
          ? `A PR today, ${name}! Let's talk about it.`
          : daysAgo === 1
            ? `Yesterday's PR deserves a chat, ${name}.`
            : `That PR ${daysAgo} days ago deserves a chat, ${name}.`
        : daysAgo <= 0
          ? `Today's ${lift} was your ${standout}, ${name}! Let's talk about it.`
          : daysAgo === 1
            ? `Yesterday's ${lift} was your ${standout}, ${name}. Let's talk about it.`
            : `That ${lift} ${daysAgo} days ago was your ${standout}, ${name}. Let's talk about it.`;
    return {
      greeting,
      description: "Ask about your lifts, your program, or your next session.",
      celebration: getCelebrationChip({
        dateKey,
        daysAgo,
        lift,
        standout,
      }),
    };
  }
  return {
    greeting: EMPTY_STATE_GREETINGS[greetingIndex](name),
    description: hasSharedTrainingData
      ? "I can use your shared training data to help plan your next session."
      : "Ask about your lifts, your program, or your next session.",
    celebration: null,
  };
}

// Verbs for the PR chip, rotated by day so a repeat visit reads fresh. Each
// one reads as a request to the coach, both on the chip and as the question.
const CELEBRATION_VERBS = [
  "Celebrate",
  "Unpack",
  "Break down",
  "Talk through",
  "Relive",
  "Toast",
  "Analyze",
  "Explore",
  "Review",
  "Decode",
  "Dig into",
  "Build on",
  "Savor",
  "Applaud",
  "Reflect on",
  "Learn from",
  "Make sense of",
  "Plan beyond",
  "Show off",
  "Hype up",
];

/**
 * The PR chip: a verb-led label, and the fuller question it asks the coach.
 * @param {Object} args
 * @param {string} args.dateKey Today, for the daily verb.
 * @param {number} args.daysAgo
 * @param {string} args.lift e.g. "Back Squat 1@160kg"
 * @param {string|null} args.standout The badge's words, e.g. "2nd best in a
 *   year"; null for a lifetime PR.
 */
function getCelebrationChip({ dateKey, daysAgo, lift, standout }) {
  const verb =
    CELEBRATION_VERBS[
      getStablePromptOffset(`${dateKey}|${lift}`, CELEBRATION_VERBS.length)
    ];
  const when =
    daysAgo <= 0
      ? "today"
      : daysAgo === 1
        ? "yesterday"
        : `from ${daysAgo} days ago`;
  if (standout) {
    return {
      label: `${verb} my ${lift}, my ${standout}`,
      prompt: `${verb} my ${lift} ${when} with me, my ${standout}. What does it mean for my training?`,
    };
  }
  return {
    label: `${verb} my ${lift} PR`,
    prompt: `${verb} my ${lift} PR ${when} with me. What does it mean for my training?`,
  };
}

const EMPTY_STATE_GREETINGS = [
  (name) => `What are we lifting today, ${name}?`,
  (name) => `Ready when you are, ${name}.`,
  (name) => `How’s training going, ${name}?`,
  (name) => `Let’s talk training, ${name}.`,
  (name) => `What’s your next goal, ${name}?`,
  (name) => `Good to see you, ${name}.`,
  (name) => `Which lift’s on your mind, ${name}?`,
  (name) => `Let’s plan your next session, ${name}.`,
  (name) => `How did your last session feel, ${name}?`,
  (name) => `What are we working on, ${name}?`,
];

/**
 * One line appended to a copied reply, so a pasted answer says where it came
 * from and exactly what wrote it: the model and prompt version from the
 * reply's metadata. Older saved replies without metadata get the site alone.
 * @param {{ edition?: string|null, model?: string }|undefined} metadata
 */
function formatReplyAttribution(metadata) {
  const site =
    "From the Strength Journeys AI lifting coach, https://www.strengthjourneys.xyz/ai-lifting-assistant";
  if (!metadata?.model) return site;
  const model = findChatModel(metadata.model)?.label ?? metadata.model;
  return metadata.edition
    ? `${site} (${model}, prompt version ${metadata.edition})`
    : `${site} (${model})`;
}

/**
 * Icon button that copies the provided text to the clipboard and shows a checkmark tick for 2 seconds
 * as visual confirmation of the copy action.
 * @param {Object} props
 * @param {string} props.text - The text content to copy to the clipboard.
 */
function CopyButton({ text, ...props }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy text:", err);
    }
  };

  return (
    <MessageAction
      onClick={handleCopy}
      label="Copy"
      tooltip={copied ? "Copied!" : "Copy"}
      {...props}
    >
      {copied ? <CheckIcon className="text-green-600" /> : <CopyIcon />}
    </MessageAction>
  );
}

// The lifting summary sent with the latest message, saved beside the chat.
const CHAT_CONTEXT_STORAGE_KEY = "chat:/ai:context";

/**
 * Chat card that drives the AI lifting assistant conversation. Handles message streaming via the
 * Vercel AI SDK, persists the session to sessionStorage, and supports download and reset actions.
 * @param {Object} props
 * @param {boolean} props.hasSharedBioData - Whether the user has opted to share bio details.
 * @param {boolean} props.hasSharedFullTrainingData - Whether the user has opted to share every lifting metadata section.
 * @param {boolean} props.hasSharedTrainingData - Whether the user has opted to share any lifting metadata.
 * @param {boolean} props.hasLiftingLog - Whether the lifter's own log is loaded (not demo data), so
 *   the coach knows whether to point them at Personalize or at connecting a log.
 * @param {string} props.dataSource - "demo", "import", "none" or "sheet", so the coach can
 *   suggest the lifter's next step with Strength Journeys (import, sign in, set up a sheet).
 * @param {string|null} props.importedFrom - The app an imported preview came from, like "Hevy".
 * @param {React.ReactNode} props.personalizationControls - Compact dialog trigger rendered in the chat header.
 * @param {Object} props.suggestionContext - Small prompt-personalisation context derived from opted-in local data.
 * @param {() => string} props.buildCoachContext - Builds the opted-in lifting summary. Called
 *   only when a message is sent; the text sent is kept so shared feedback shows exactly what
 *   the coach saw.
 */
// The coach's answers read in their own face (Source Serif 4, loaded in
// _app.js) in every theme, a size up from the interface, with lining tabular
// figures so weights line up in tables.
// The coach writes a sign-in invitation as a link to this address, and the
// answer shows the app's real Google sign-in button in its place: sign-in is
// a client call (with the Drive primer for first-timers), not a page a plain
// link could open. Copied out of the chat, the address just opens the coach.
const COACH_SIGN_IN_PATH = "/ai-lifting-assistant#sign-in";
const SIGN_IN_MENTION = /\bsign(?:ing)?[ -]in\b/i;

function isCoachSignInHref(href) {
  if (typeof href !== "string") return false;
  return (
    href.replace(/^https?:\/\/(?:www\.)?strengthjourneys\.xyz/, "") ===
    COACH_SIGN_IN_PATH
  );
}

function hasCoachSignInLink(text) {
  return (
    typeof text === "string" &&
    /\]\((?:https?:\/\/(?:www\.)?strengthjourneys\.xyz)?\/ai-lifting-assistant#sign-in\)/.test(
      text,
    )
  );
}

function CoachSignInButton({ className }) {
  return (
    <GoogleSignInButton
      size="sm"
      cta="ai_chat_answer"
      callbackUrl="/ai-lifting-assistant"
      className={className}
    >
      Sign in with Google
    </GoogleSignInButton>
  );
}

// A signed-in lifter has nothing to sign in to, so the link reads as text.
function CoachAnswerLink({ href, children, ...props }) {
  const { status } = useSession();
  if (isCoachSignInHref(href)) {
    if (status === "authenticated") return <>{children}</>;
    return <CoachSignInButton className="mx-1 my-1 align-middle" />;
  }
  return (
    <MessageLink href={href} {...props}>
      {children}
    </MessageLink>
  );
}

// Stable across renders: MessageResponse only re-renders on new text.
const COACH_ANSWER_COMPONENTS = { a: CoachAnswerLink };

const COACH_ANSWER_CLASS =
  "font-coach text-base leading-relaxed lining-nums tabular-nums";

function AILiftingAssistantCard({
  hasSharedBioData,
  hasSharedFullTrainingData,
  hasSharedTrainingData,
  hasLiftingLog,
  dataSource,
  importedFrom,
  personalizationControls,
  suggestionContext,
  buildCoachContext,
  loggedLiftTypes,
  loggedSessionDates,
  relatedArticles,
  openingScores,
}) {
  const router = useRouter();
  // Passing remarkPlugins to Streamdown replaces its defaults, so GFM (tables,
  // strikethrough) has to be kept explicitly alongside our own plugins.
  // Highlights go first so their == markers never split a quote or a set.
  const assistantRemarkPlugins = useMemo(
    () => [
      ...Object.values(defaultRemarkPlugins),
      remarkHighlights,
      remarkItalicQuotes,
      remarkSetChips,
      remarkTakeawayLabels,
      [
        remarkSessionDateLinks,
        {
          sessionDates: loggedSessionDates,
          today: format(new Date(), "yyyy-MM-dd"),
        },
      ],
      [remarkLiftGuideLinks, { liftTypes: loggedLiftTypes }],
    ],
    [loggedLiftTypes, loggedSessionDates],
  );
  const { data: session, status: authStatus } = useSession();
  const [chatQuota, setChatQuota] = useState(null);
  const [isChatQuotaReady, setIsChatQuotaReady] = useState(false);
  const [isChatHydrated, setIsChatHydrated] = useState(false);
  const [suggestionDateKey] = useState(() => format(new Date(), "yyyy-MM-dd"));
  // Start with today's welcome. Only New chat rotates it, so shuffling
  // questions never changes the greeting above a draft.
  const [greetingIndex, setGreetingIndex] = useState(() =>
    getStablePromptOffset(suggestionDateKey, EMPTY_STATE_GREETINGS.length),
  );
  const [suggestionSeed, setSuggestionSeed] = useState(newSuggestionSeed);
  // Adaptive chips that sit out the next draw: this browser's last visits,
  // then whatever this visit has shown. Chips render only after hydration,
  // so reading storage here never has to match the server.
  const [seenOpeningKeys, setSeenOpeningKeys] = useState(readRecentOpeningKeys);
  // More ideas swaps every chip; a fresh page or New chat brings the fixed
  // prompts back.
  const [showFixedOpeners, setShowFixedOpeners] = useState(true);
  const pendingAiPromptRef = useRef(null);
  const pendingAiPromptKeyRef = useRef(null);
  const consumedAiPromptRef = useRef(null);
  const openingAudience = getOpeningAudience({
    hasSharedBioData,
    hasSharedTrainingData,
    hasSharedFullTrainingData,
  });
  const suggestedMessages = useMemo(() => {
    const age = Number(suggestionContext?.age);
    return getOpeningSuggestions({
      audience: openingAudience,
      hasSharedBioData,
      context: {
        lift: suggestionContext?.primaryLift,
        lift2: suggestionContext?.secondaryLift,
        age: Number.isFinite(age) && age > 0 ? age : null,
        session: describeLatestSession(
          suggestionContext?.recentSessionDate,
          Boolean(suggestionContext?.latestSessionPR),
        ),
      },
      scores: openingScores?.[openingAudience],
      seed: suggestionSeed,
      exclude: seenOpeningKeys,
      withFixed: showFixedOpeners,
    });
  }, [
    hasSharedBioData,
    openingAudience,
    openingScores,
    seenOpeningKeys,
    showFixedOpeners,
    suggestionSeed,
    suggestionContext,
  ]);
  // A new draw that leaves out every adaptive chip shown so far, with or
  // without the fixed prompts.
  const drawFreshSuggestions = useCallback(
    (withFixed) => {
      const shown = suggestedMessages
        .filter((suggestion) => !suggestion.fixed)
        .map((suggestion) => suggestion.key);
      setSeenOpeningKeys((previous) => [...previous, ...shown]);
      setShowFixedOpeners(withFixed);
      setSuggestionSeed(newSuggestionSeed());
    },
    [suggestedMessages],
  );

  const applyQuotaSnapshot = useCallback((nextQuota, options = {}) => {
    if (!nextQuota) return;

    setChatQuota((previousQuota) => {
      if (
        !options.allowRollback &&
        previousQuota?.tier === nextQuota.tier &&
        Number(nextQuota.used) < Number(previousQuota.used)
      ) {
        return previousQuota;
      }

      return nextQuota;
    });
    setIsChatQuotaReady(true);
  }, []);

  const reserveQuotaLocally = useCallback(() => {
    setChatQuota((previousQuota) => {
      if (!previousQuota || previousQuota.blocked) return previousQuota;

      const used = Math.min(previousQuota.limit, previousQuota.used + 1);
      const remaining = Math.max(0, previousQuota.limit - used);
      const warnAtRemaining =
        previousQuota.tier === "anonymous"
          ? AI_CHAT_ANON_WARN_AT_REMAINING
          : AI_CHAT_AUTH_WARN_AT_REMAINING;

      return {
        ...previousQuota,
        used,
        remaining,
        warn: previousQuota.warn || remaining <= warnAtRemaining,
        blocked: remaining <= 0,
        code:
          remaining <= 0
            ? previousQuota.tier === "anonymous"
              ? "SIGN_IN_REQUIRED"
              : "DAILY_LIMIT_REACHED"
            : previousQuota.code,
      };
    });
  }, []);

  const loadChatQuota = useCallback(
    async (options = {}) => {
      try {
        const response = await fetch("/api/chat/quota");
        if (!response.ok) return;
        const data = await response.json();
        applyQuotaSnapshot(data, options);
      } catch (error) {
        devLog("Failed to load AI chat quota", error);
      }
    },
    [applyQuotaSnapshot],
  );

  const chatFetch = useCallback(
    async (input, init) => {
      const response = await fetch(input, init);
      const headerQuota = parseAiChatQuotaFromHeaders(response.headers);

      if (headerQuota) {
        applyQuotaSnapshot(headerQuota);
      } else if (!response.ok && response.status === 403) {
        try {
          const data = await response.clone().json();
          if (data?.tier) {
            applyQuotaSnapshot(data);
          }
        } catch {
          // Ignore malformed quota error payloads.
        }
      }

      return response;
    },
    [applyQuotaSnapshot],
  );

  useEffect(() => {
    if (authStatus === "loading") return undefined;

    let cancelled = false;
    setIsChatQuotaReady(false);

    (async () => {
      try {
        const response = await fetch("/api/chat/quota");
        if (!response.ok || cancelled) return;
        const data = await response.json();
        if (!cancelled) {
          applyQuotaSnapshot(data);
          setCoach(data.coach ?? null);
        }
      } catch (error) {
        devLog("Failed to load AI chat quota", error);
      } finally {
        if (!cancelled) {
          setIsChatQuotaReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authStatus, applyQuotaSnapshot]);

  // What the coach runs right now, for the header's details panel. It rides
  // along with the quota snapshot fetched on load.
  const [coach, setCoach] = useState(null);

  // The lifter's pick from the header model switcher. A remembered pick the
  // server no longer offers quietly becomes the server's default.
  const [storedModelId, setStoredModelId] = useLocalStorage(
    LOCAL_STORAGE_KEYS.AI_CHAT_MODEL,
    DEFAULT_CHAT_MODEL_ID,
    { initializeWithValue: false },
  );
  // A signed-out lifter who picked a signed-in model gets the default until
  // they sign in; the server would fall back the same way.
  const isSignedIn = authStatus === "authenticated";
  const storedModel = findChatModel(resolveChatModelId(storedModelId));
  const selectedModelId =
    storedModel &&
    canUseChatModel(storedModel, isSignedIn) &&
    (!coach || coach.availableModels?.includes(storedModel.id))
      ? storedModel.id
      : (coach?.defaultModel ?? DEFAULT_CHAT_MODEL_ID);

  const isChatBlocked = Boolean(chatQuota?.blocked);
  const isChatUnavailable = !isChatQuotaReady || isChatBlocked;
  const isAnonymousQuotaBlocked =
    isChatBlocked && chatQuota?.tier === "anonymous";
  const aiPromptQuery = router.query?.aiPrompt;
  const aiPromptKeyQuery = router.query?.aiPromptKey;
  const shouldResetChatForPrompt = router.query?.resetChat === "1";
  const legacyQueryPrompt =
    typeof aiPromptQuery === "string" ? aiPromptQuery.trim() : "";
  const queryPromptKey =
    typeof aiPromptKeyQuery === "string" ? aiPromptKeyQuery.trim() : "";

  const { messages, setMessages, sendMessage, status, stop } = useChat({
    api: "/api/chat",
    fetch: chatFetch,
    onError: (error) => {
      console.error("(useChat() error: ", error);
      loadChatQuota({ allowRollback: true });
    },
  });
  // The lifting summary sent with the latest message, built at send time.
  // Kept (and saved with the chat) so shared feedback shows exactly what the
  // coach saw.
  const [sentContext, setSentContext] = useState("");
  const buildChatRequestBody = useCallback(() => {
    const context = buildCoachContext();
    setSentContext(context);
    try {
      sessionStorage.setItem(CHAT_CONTEXT_STORAGE_KEY, context);
    } catch {}
    return {
      userProvidedMetadata: context,
      hasLiftingLog: Boolean(hasLiftingLog),
      model: selectedModelId,
      dataSource,
      importedFrom,
      // The lifter's local date, the same one the lifting summary uses, so
      // the coach never sees two different todays.
      today: format(new Date(), "yyyy-MM-dd"),
    };
  }, [
    buildCoachContext,
    dataSource,
    hasLiftingLog,
    importedFrom,
    selectedModelId,
  ]);

  // Follow-up suggestions are fetched separately once an answer finishes, so a
  // slow suggestion model can never hold the main chat stream open.
  const [suggestionsByMessageId, setSuggestionsByMessageId] = useState({});
  const suggestionRequestRef = useRef(null);
  const clearPromptQueryParams = useCallback(() => {
    if (!router.isReady) return;
    if (
      !("aiPrompt" in router.query) &&
      !("aiPromptKey" in router.query) &&
      !("resetChat" in router.query)
    ) {
      return;
    }

    const nextQuery = { ...router.query };
    delete nextQuery.aiPrompt;
    delete nextQuery.aiPromptKey;
    delete nextQuery.resetChat;

    router.replace(
      {
        pathname: router.pathname,
        query: nextQuery,
      },
      undefined,
      { shallow: true },
    );
  }, [router]);

  // Helper to send messages with fresh metadata (per AI SDK v6 docs for ChatRequestOptions.body)
  const sendMessageWithMetadata = useCallback(
    (message) => {
      if (isChatUnavailable) return;

      reserveQuotaLocally();
      sendMessage(typeof message === "string" ? { text: message } : message, {
        body: buildChatRequestBody(),
      });
    },
    [buildChatRequestBody, isChatUnavailable, reserveQuotaLocally, sendMessage],
  );

  // Handle submit from PromptInput (receives message object with text)
  const handleSubmit = (message) => {
    const hasText = Boolean(message.text && message.text.trim());

    if (!hasText || isChatUnavailable) {
      return;
    }

    if (messages.length === 0) recordOpeningChatStart(message.text);
    sendMessageWithMetadata(message.text);
  };

  useEffect(() => {
    if (!router.isReady) return;

    let nextPrompt = legacyQueryPrompt;
    let nextPromptKey = null;

    if (!nextPrompt && queryPromptKey) {
      nextPrompt = readAiAssistantPrompt(queryPromptKey).trim();
      nextPromptKey = queryPromptKey;
    }

    if (!nextPrompt) return;

    const consumedMarker = nextPromptKey || nextPrompt;
    if (consumedAiPromptRef.current === consumedMarker) return;

    if (shouldResetChatForPrompt) {
      try {
        sessionStorage.removeItem("chat:/ai");
        sessionStorage.removeItem("chat:/ai:suggestions");
        sessionStorage.removeItem(CHAT_CONTEXT_STORAGE_KEY);
      } catch {}
      setMessages([]);
      setSentContext("");
      setSuggestionsByMessageId({});
    }
    pendingAiPromptRef.current = nextPrompt;
    pendingAiPromptKeyRef.current = nextPromptKey;
    clearPromptQueryParams();
  }, [
    clearPromptQueryParams,
    legacyQueryPrompt,
    queryPromptKey,
    router.isReady,
    setMessages,
    shouldResetChatForPrompt,
  ]);

  // Hydrate once on mount (client only)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("chat:/ai");
      if (raw) setMessages(JSON.parse(raw));
      setSentContext(sessionStorage.getItem(CHAT_CONTEXT_STORAGE_KEY) ?? "");
      const rawSuggestions = sessionStorage.getItem("chat:/ai:suggestions");
      if (rawSuggestions) {
        setSuggestionsByMessageId(JSON.parse(rawSuggestions));
        // Restored suggestions belong to the restored last answer; don't refetch.
        suggestionRequestRef.current = "hydrated";
      }
    } catch {
    } finally {
      setIsChatHydrated(true);
    }
  }, [setMessages]);

  // save whenever messages change
  useEffect(() => {
    if (typeof window === "undefined") return; // Ensure this runs only in the browser
    if (!Array.isArray(messages) || messages.length === 0) return; // Avoid saving empty messages on mount
    try {
      const capped = messages.slice(-20); // Cap to avoid AI bills
      sessionStorage.setItem("chat:/ai", JSON.stringify(capped));
    } catch {}
  }, [messages]);

  // save whenever suggestions change
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (Object.keys(suggestionsByMessageId).length === 0) return;
    try {
      sessionStorage.setItem(
        "chat:/ai:suggestions",
        JSON.stringify(suggestionsByMessageId),
      );
    } catch {}
  }, [suggestionsByMessageId]);

  // Fetch follow-up suggestions once the answer has fully arrived.
  useEffect(() => {
    if (status !== "ready") {
      suggestionRequestRef.current = null;
      return;
    }

    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== "assistant") return;
    if (suggestionRequestRef.current === lastMessage.id) return;
    if (suggestionsByMessageId[lastMessage.id]) return;

    const assistantText = getMessageText(lastMessage);
    const latestUserText = getMessageText(
      [...messages].reverse().find((message) => message.role === "user") || {},
    );
    if (!assistantText.trim() || !latestUserText.trim()) return;

    suggestionRequestRef.current = lastMessage.id;

    (async () => {
      try {
        const response = await fetch("/api/chat/suggestions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            latestUserMessage: latestUserText,
            assistantText,
          }),
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!Array.isArray(data?.questions) || data.questions.length === 0) {
          return;
        }
        setSuggestionsByMessageId((previous) => ({
          ...previous,
          [lastMessage.id]: data.questions,
        }));
      } catch (error) {
        devLog("Failed to load AI follow-up suggestions", error);
      }
    })();
  }, [messages, status, suggestionsByMessageId]);

  useEffect(() => {
    const pendingPrompt = pendingAiPromptRef.current;
    if (
      !pendingPrompt ||
      !isChatHydrated ||
      isChatUnavailable ||
      status !== "ready"
    ) {
      return;
    }

    const pendingPromptKey = pendingAiPromptKeyRef.current;
    consumedAiPromptRef.current = pendingPromptKey || pendingPrompt;
    pendingAiPromptRef.current = null;
    pendingAiPromptKeyRef.current = null;
    sendMessageWithMetadata(pendingPrompt);
    if (pendingPromptKey) {
      clearAiAssistantPrompt(pendingPromptKey);
    }
  }, [isChatHydrated, isChatUnavailable, sendMessageWithMetadata, status]);

  // devLog(messages);

  const handleResetChat = () => {
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("chat:/ai");
      sessionStorage.removeItem("chat:/ai:suggestions");
      sessionStorage.removeItem(CHAT_CONTEXT_STORAGE_KEY);
    }
    setMessages([]);
    setSentContext("");
    setSuggestionsByMessageId({});
    setGreetingIndex((index) => (index + 1) % EMPTY_STATE_GREETINGS.length);
    drawFreshSuggestions(true);
    clearPromptQueryParams();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDownloadChat = () => {
    if (!messages || messages.length === 0) return;

    // Filter out internal 'suggestions' role
    const exportMessages = messages.filter((m) => m.role !== "suggestions");

    // Header and footer text
    const header = "=== StrengthJourneys.xyz AI Coach Output ===\n\n";
    const today = format(new Date(), "yyyy-MM-dd"); // Local date, not UTC

    const footer =
      `\n\n---\nGenerated at ${today}\n` +
      `Conversations are processed in your browser and are not stored on our servers.\n` +
      `https://www.strengthjourneys.xyz`;

    // Body text - handle AI SDK v6 parts format
    const body = exportMessages.map((m) => {
      let content = "";

      // Handle AI SDK v6 parts format
      if (m.parts && Array.isArray(m.parts)) {
        // Extract text from parts array
        const textParts = m.parts
          .filter((part) => part.type === "text")
          .map((part) => part.text);
        content = textParts.join("");
      } else if (typeof m.content === "string") {
        // Legacy format fallback
        content = m.content;
      } else if (m.content) {
        // Fallback for other content types
        content = JSON.stringify(m.content);
      }

      // Match what the reader saw: the renderer adds these links, so the
      // export would otherwise be missing them.
      if (m.role === "assistant") {
        content = linkifyLiftGuideMarkdown(content, {
          liftTypes: loggedLiftTypes,
        });
      }

      return `${m.role.toUpperCase()}:\n${content}`;
    });

    // Build file content
    const fileText = [header, body.join("\n\n"), footer].join("");

    // Create and trigger download
    const blob = new Blob([fileText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "strengthjourneys.xyz_AI_coach_output.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Starting (or restoring) a chat scrolls the one-screen panel to fill the
  // window, past the site nav, the way a chat app opens.
  const chatPanelRef = useRef(null);
  const hasConversation = messages.length > 0;

  const welcomeCopy = getWelcomeCopy({
    dateKey: suggestionDateKey,
    displayName: isSignedIn ? session?.user?.name : null,
    greetingIndex,
    hasSharedTrainingData,
    latestSessionPR: suggestionContext?.latestSessionPR,
  });
  const {
    recordChatStart: recordOpeningChatStart,
    recordShuffle: recordOpeningShuffle,
  } = useOpeningSuggestionTracking({
    isActive: !hasConversation && isChatHydrated,
    audience: openingAudience,
    suggestions: suggestedMessages,
    celebration: welcomeCopy.celebration,
  });
  const startChatFromWelcome = (text) => {
    if (isChatUnavailable) return;
    recordOpeningChatStart(text);
    sendMessageWithMetadata(text);
  };
  useEffect(() => {
    if (!hasConversation) return;
    chatPanelRef.current?.scrollIntoView({
      block: "start",
      behavior: "smooth",
    });
  }, [hasConversation]);

  // The message box takes focus when the page is ready and again after each
  // reply, so the athlete can just type. Desktop only: on a phone it would
  // throw the keyboard up over the page. It never takes focus from another
  // field or dialog, or from a passage the athlete has selected to copy.
  const composerRef = useRef(null);
  const isComposerReady = !isChatUnavailable && status === "ready";
  useEffect(() => {
    if (!isComposerReady) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      return;
    }
    const active = document.activeElement;
    if (
      active?.closest(
        "input, textarea, select, [contenteditable='true'], [role='dialog']",
      )
    ) {
      return;
    }
    if (window.getSelection()?.toString()) return;
    composerRef.current?.focus({ preventScroll: true });
  }, [isComposerReady, hasConversation]);

  // Escape stops a reply mid-stream, unless it is closing a dialog or menu.
  useEffect(() => {
    if (status !== "submitted" && status !== "streaming") return;
    const handleKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (
        document.activeElement?.closest(
          "[role='dialog'], [role='menu'], [role='listbox']",
        )
      ) {
        return;
      }
      stop();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [status, stop]);

  const modelSwitcherProps = {
    selectedId: selectedModelId,
    onSelect: setStoredModelId,
    isSignedIn,
    availableIds: coach?.availableModels ?? null,
    details: {
      coach,
      latestReply: messages.findLast((m) => m.role === "assistant")?.metadata,
      quota: chatQuota,
      sharedContextChars: sentContext.length,
      isSharing: hasSharedBioData || hasSharedTrainingData,
    },
  };

  const composer = (
    <div className="flex w-full flex-col gap-2">
      <ChatQuotaLimitNotice quota={chatQuota} />
      <PromptInput
        className="[&_[data-slot=input-group]]:border-border [&_[data-slot=input-group]]:bg-background [&_[data-slot=input-group]]:shadow-foreground/5 [&_[data-slot=input-group]:focus-within]:ring-primary/20 [&_[data-slot=input-group]]:rounded-3xl [&_[data-slot=input-group]]:shadow-lg [&_[data-slot=input-group]:focus-within]:ring-2"
        onSubmit={handleSubmit}
      >
        <PromptInputBody>
          <PromptInputTextarea
            ref={composerRef}
            aria-label="Message your lifting coach"
            className="max-h-[min(12rem,30dvh)] min-h-14 px-5 pt-4 text-base leading-relaxed disabled:opacity-70 md:text-base"
            placeholder={
              isChatBlocked
                ? isAnonymousQuotaBlocked
                  ? "Sign in to continue chatting..."
                  : "AI quota exhausted."
                : !isChatQuotaReady
                  ? "Checking message quota..."
                  : "Ask your coach…"
            }
            disabled={isChatUnavailable}
          />
        </PromptInputBody>
        <PromptInputFooter className="pr-2.5 pb-2.5 pl-4">
          <PromptInputTools className="gap-2 sm:gap-4">
            <ModelSwitcher
              className="hover:bg-muted min-h-9 rounded-full px-1"
              size="sm"
              {...modelSwitcherProps}
            />
            <ChatQuotaMeter quota={chatQuota} />
          </PromptInputTools>
          <PromptInputSubmit
            className="size-10 shrink-0 rounded-full"
            status={status}
            onStop={stop}
            disabled={isChatUnavailable}
          >
            {status === "ready" ? <ArrowUp className="size-5" /> : undefined}
          </PromptInputSubmit>
        </PromptInputFooter>
      </PromptInput>
      <div className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-3 text-xs">
        <span className="inline-flex items-center gap-1.5">
          <LockKeyhole aria-hidden className="size-3" />
          We don’t save chats on our servers.
        </span>
        <button
          type="button"
          className="hover:text-foreground py-1 underline underline-offset-2"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent("open-feedback", {
                detail: { triggerLabel: "Coach feedback" },
              }),
            )
          }
        >
          Feedback
        </button>
      </div>
    </div>
  );

  return (
    // The provider lets a hovered suggestion type itself into the composer.
    <PromptInputProvider>
      {/*
        One screen tall once chatting, scrolled to fill the window, with the
        conversation scrolling inside it above a composer pinned at the foot.
        Empty, it is the welcome: greeting, composer and suggestions centred.
      */}
      <section
        ref={chatPanelRef}
        aria-label="Chat with the AI lifting coach"
        className={cn(
          "relative isolate flex flex-col",
          hasConversation ? "h-dvh" : "min-h-[calc(100dvh-7rem)]",
        )}
      >
        {/* Keep the site artwork at the edges, clear of the text. */}
        <div
          aria-hidden
          className="bg-background/95 pointer-events-none absolute -inset-y-12 left-1/2 -z-10 w-screen -translate-x-1/2 [mask-image:linear-gradient(transparent,black_4rem,black_calc(100%-4rem),transparent)]"
        />
        <div className="mx-auto flex w-full max-w-3xl items-center gap-1 py-3">
          <h1
            className={cn(
              "mr-auto text-sm font-semibold tracking-tight sm:text-base",
              hasConversation && "max-sm:sr-only",
            )}
          >
            AI Lifting Assistant
          </h1>
          {personalizationControls}
          {hasConversation && (
            <div className="flex items-center gap-1 max-sm:ml-auto">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Download chat"
                onClick={handleDownloadChat}
              >
                <DownloadIcon className="size-4" />
                <span className="hidden sm:inline">Download</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={handleResetChat}>
                <SquarePen className="size-4" />
                <span className="max-[390px]:sr-only">New chat</span>
              </Button>
            </div>
          )}
        </div>
        {!hasConversation ? (
          <div className="flex flex-1 flex-col items-center justify-center py-5 sm:py-8">
            <CoachWelcome
              {...welcomeCopy}
              composer={composer}
              suggestions={
                isChatHydrated
                  ? suggestedMessages.map(({ text, kind }) => ({
                      text,
                      icon: SUGGESTION_ICONS[kind],
                    }))
                  : null
              }
              disabled={isChatUnavailable}
              onSelect={startChatFromWelcome}
              onShuffle={() => {
                recordOpeningShuffle();
                drawFreshSuggestions(false);
              }}
            />
          </div>
        ) : (
          <>
            <Conversation className="min-h-0 flex-1">
              <ConversationContent
                className="mx-auto w-full max-w-3xl px-1 py-6 sm:px-3"
                scrollClassName="scrollbar-themed"
              >
                {messages
                  .filter((msg) => msg.role !== "suggestions") // Skip suggestions in main chat
                  .map((message) => {
                    // Handle AI SDK v6 parts format
                    const parts = message.parts || [];
                    const isLastMessage =
                      message.id === messages[messages.length - 1]?.id;

                    // Show sources if there are any source-url parts
                    const hasSources = parts.some(
                      (part) => part.type === "source-url",
                    );
                    const suggestedQuestions =
                      suggestionsByMessageId[message.id] ?? [];

                    // Get text content for actions (last text part or fallback to content)
                    const lastTextPart = parts
                      .filter((p) => p.type === "text")
                      .pop();
                    const textContent =
                      lastTextPart?.text ||
                      (typeof message.content === "string"
                        ? message.content
                        : null);

                    return (
                      <div key={message.id}>
                        {message.role === "assistant" && hasSources && (
                          <Sources>
                            <SourcesTrigger
                              count={
                                parts.filter(
                                  (part) => part.type === "source-url",
                                ).length
                              }
                            />
                            {parts
                              .filter((part) => part.type === "source-url")
                              .map((part, i) => (
                                <SourcesContent
                                  key={`${message.id}-source-${i}`}
                                >
                                  <Source href={part.url} title={part.url} />
                                </SourcesContent>
                              ))}
                          </Sources>
                        )}
                        <Message
                          from={message.role}
                          className={
                            message.role === "user"
                              ? "max-w-[88%] sm:max-w-[78%]"
                              : "max-w-full"
                          }
                        >
                          {message.role === "assistant" && (
                            <CoachReplyMark
                              pending={
                                isLastMessage &&
                                status === "streaming" &&
                                !textContent
                              }
                              streaming={
                                isLastMessage && status === "streaming"
                              }
                            />
                          )}
                          <MessageContent
                            className={
                              message.role === "assistant"
                                ? COACH_ANSWER_CLASS
                                : "text-base leading-relaxed wrap-anywhere group-[.is-user]:rounded-3xl group-[.is-user]:px-5"
                            }
                          >
                            {parts.length > 0 ? (
                              parts
                                .filter((part) => part.type === "text")
                                .map((part, i) => (
                                  <MessageResponse
                                    key={`${message.id}-${i}`}
                                    remarkPlugins={
                                      message.role === "assistant"
                                        ? assistantRemarkPlugins
                                        : undefined
                                    }
                                    rehypePlugins={
                                      message.role === "assistant"
                                        ? chatRehypePlugins
                                        : undefined
                                    }
                                    className={
                                      message.role === "assistant"
                                        ? "sj-chat-answer"
                                        : undefined
                                    }
                                    {...(message.role === "assistant" && {
                                      components: COACH_ANSWER_COMPONENTS,
                                    })}
                                  >
                                    {part.text}
                                  </MessageResponse>
                                ))
                            ) : message.content ? (
                              <MessageResponse
                                remarkPlugins={
                                  message.role === "assistant"
                                    ? assistantRemarkPlugins
                                    : undefined
                                }
                                rehypePlugins={
                                  message.role === "assistant"
                                    ? chatRehypePlugins
                                    : undefined
                                }
                                className={
                                  message.role === "assistant"
                                    ? "sj-chat-answer"
                                    : undefined
                                }
                                {...(message.role === "assistant" && {
                                  components: COACH_ANSWER_COMPONENTS,
                                })}
                              >
                                {typeof message.content === "string"
                                  ? message.content
                                  : JSON.stringify(message.content)}
                              </MessageResponse>
                            ) : null}
                          </MessageContent>
                          {/* Mentioned signing in without the button link:
                              offer the button under the finished answer. */}
                          {message.role === "assistant" &&
                            !isSignedIn &&
                            authStatus !== "loading" &&
                            !(isLastMessage && status !== "ready") &&
                            SIGN_IN_MENTION.test(textContent || "") &&
                            !hasCoachSignInLink(textContent) && (
                              <CoachSignInButton className="mt-1 self-start" />
                            )}
                          {message.role === "assistant" &&
                            isLastMessage &&
                            textContent && (
                              <AiReplyFeedback
                                message={message}
                                messages={messages}
                                userProvidedMetadata={sentContext}
                              >
                                <CopyButton
                                  text={`${textContent}\n\n${formatReplyAttribution(message.metadata)}`}
                                />
                              </AiReplyFeedback>
                            )}
                          {/* Earlier replies keep a copy button, shown on
                              hover where there is one, always on touch. */}
                          {message.role === "assistant" &&
                            !isLastMessage &&
                            textContent && (
                              <MessageActions className="transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                                <CopyButton
                                  text={`${textContent}\n\n${formatReplyAttribution(message.metadata)}`}
                                />
                              </MessageActions>
                            )}
                        </Message>
                        {message.role === "assistant" &&
                          isLastMessage &&
                          suggestedQuestions.length > 0 && (
                            <div className="mt-4 max-w-3xl">
                              <FollowUpSuggestions
                                questions={suggestedQuestions}
                                disabled={isChatUnavailable}
                                onSelect={sendMessageWithMetadata}
                              />
                            </div>
                          )}
                      </div>
                    );
                  })}

                {/* Show loader only while waiting */}
                {status === "submitted" && <CoachReplyMark pending />}
              </ConversationContent>
              <ConversationScrollButton />
            </Conversation>
            <div className="animate-in fade-in slide-in-from-bottom-4 mx-auto w-full max-w-3xl pt-2 pb-3 duration-500">
              {composer}
            </div>
          </>
        )}
      </section>
      {!hasConversation && <RelatedArticles articles={relatedArticles} />}
    </PromptInputProvider>
  );
}

function getMostRecentSessionDate(parsedData) {
  return parsedData?.[parsedData.length - 1]?.date ?? null;
}

/**
 * The latest session's headline set, from the log's badges that pass the
 * stricter headline checks:
 * a lifetime best (heaviest wins), else the longest "best in", else the
 * highest place in the year before it. Warm-ups and first ever sets are
 * never milestones. See findSessionBestSince in lib/best-since.js.
 * @returns {{ kind: "lifetime"|"standout", standout: string|null,
 *   date: string, liftType: string, reps: number, weight: number,
 *   unitType: string }|null} `standout` is the badge's words, e.g. "2nd best
 *   in a year", for a standout.
 */
function getLatestSessionPR(parsedData) {
  const latestDate = getMostRecentSessionDate(parsedData);
  if (!latestDate) return null;
  const sets = [];
  for (let i = parsedData.length - 1; i >= 0; i--) {
    if (parsedData[i].date !== latestDate) break;
    sets.unshift(parsedData[i]);
  }

  let best = null;
  for (const [set, answer] of findDayStandouts(parsedData, sets, latestDate, {
    includeLifetime: true,
    headlineOnly: true,
  })) {
    const weight = getStandoutWeight(answer, latestDate);
    const kg = toKg(set.weight, set.unitType);
    if (
      !best ||
      weight > best.weight ||
      (weight === best.weight && kg > best.kg)
    )
      best = { set, answer, weight, kg };
  }
  if (!best) return null;
  const { set, answer } = best;
  return {
    kind: answer.lifetime ? "lifetime" : "standout",
    standout: answer.lifetime ? null : describeStandout(answer, latestDate),
    date: set.date,
    liftType: set.liftType,
    reps: set.reps,
    weight: set.weight,
    unitType: set.unitType,
  };
}

function getPrioritizedLiftTypes({
  liftTypes,
  parsedData,
  topLiftsByTypeAndReps,
  limit = 6,
}) {
  const prioritized = [];
  const seen = new Set();
  const recentSessionDate = getMostRecentSessionDate(parsedData);

  if (recentSessionDate && parsedData) {
    parsedData.forEach((entry) => {
      if (entry.date !== recentSessionDate || !entry.liftType) {
        return;
      }
      if (seen.has(entry.liftType)) return;
      seen.add(entry.liftType);
      prioritized.push(entry.liftType);
    });
  }

  ["Back Squat", "Bench Press", "Deadlift", "Overhead Press"].forEach(
    (liftType) => {
      if (seen.has(liftType)) return;
      if (!topLiftsByTypeAndReps?.[liftType]) return;
      seen.add(liftType);
      prioritized.push(liftType);
    },
  );

  liftTypes.forEach(({ liftType }) => {
    if (seen.has(liftType)) return;
    seen.add(liftType);
    prioritized.push(liftType);
  });

  return prioritized.slice(0, limit);
}

// -----------------------------------------------------------------------------------------------------
// Helper functions for AI SDK v6 message parts handling
// Following AI SDK v6 patterns: messages always have a parts array
// -----------------------------------------------------------------------------------------------------

/**
 * Extract text content from message parts (AI SDK v6)
 * In v6, messages use parts array - this combines all text parts into a single string
 * @param {Object} message - The message object from useChat
 * @returns {string} Combined text content from all text parts
 */
function getMessageText(message) {
  if (!message.parts) return "";
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}
