import { journey } from "@/lib/analytics/journey";
import {
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  createContext,
  useMemo,
  useRef,
} from "react";
import { useSessionJourney } from "@/hooks/use-session-journey";
import { useSession } from "next-auth/react";
import { noteImportFailed, notePreviewStarted } from "@/lib/preview-funnel";
import useSWR from "swr";
import { LOCAL_STORAGE_KEYS } from "@/lib/localStorage-keys";
import {
  readCachedSheet,
  writeCachedSheet,
} from "@/lib/sheet/sheet-local-cache";
import { parseData, parseImportedFile } from "@/lib/import/import-dispatcher";
import {
  getSheetBodyweightEntries,
  getSheetLayout,
  getSheetWriteColumns,
} from "@/lib/import/parsers/strength-journeys-parser";
import { getBodyweightSeries } from "@/lib/bodyweight";
import {
  getDemoAnchorDate,
  getDemoParsedData,
} from "@/lib/import/sample-parsed-data";
import {
  gaEvent,
  GA_EVENT_TAGS,
  gaTrackSheetLinked,
} from "@/lib/analytics/analytics";
import { rdtTrackSheetLinked } from "@/lib/analytics/reddit-pixel";
import {
  devLog,
  flushTimings,
  processTopLiftsByTypeAndReps,
  processTopTonnageByType,
  processSessionTonnageLookup,
  markHigherWeightAsHistoricalPRs,
  calculateLiftTypes,
} from "@/lib/processing-utils";
import { processStreakLeaderboard } from "@/lib/home-dashboard/streak-leaderboard-metrics";
import { processMeetDays } from "@/lib/meet-detection";
import { createLazyBestSince } from "@/lib/best-since";
import { getReturningSheetId } from "@/components/ui-shell/resilient-session";
import {
  applyDateOutlierPreviewFix,
  getDateOutlierWarnings,
} from "@/lib/import/date-outliers";
import { useLocalStorage } from "usehooks-ts";

// ---------------------------------------------------------------------------
// Migration: consolidate old ssid/sheetURL/sheetFilename into SJ_sheetInfo
// Runs once on first client-side load before React mounts.
// ---------------------------------------------------------------------------
if (typeof window !== "undefined") {
  const NEW_KEY = LOCAL_STORAGE_KEYS.SHEET_INFO;
  const existing = localStorage.getItem(NEW_KEY);

  if (!existing) {
    try {
      const rawSsid = localStorage.getItem(LOCAL_STORAGE_KEYS.SSID);
      const ssid = rawSsid ? JSON.parse(rawSsid) : null;

      if (ssid) {
        const rawUrl = localStorage.getItem(LOCAL_STORAGE_KEYS.SHEET_URL);
        const rawFilename = localStorage.getItem(
          LOCAL_STORAGE_KEYS.SHEET_FILENAME,
        );
        const encodedUrl = rawUrl ? JSON.parse(rawUrl) : null;
        const url = encodedUrl ? decodeURIComponent(encodedUrl) : null;
        const filename = rawFilename ? JSON.parse(rawFilename) : null;

        localStorage.setItem(
          NEW_KEY,
          JSON.stringify({
            ssid,
            url,
            filename,
            modifiedTime: null,
            modifiedByMeTime: null,
          }),
        );
      }
    } catch {
      // Silently ignore corrupt data — user will re-pick their sheet
    }

    // Always remove old keys (even if migration had nothing to migrate)
    localStorage.removeItem(LOCAL_STORAGE_KEYS.SSID);
    localStorage.removeItem(LOCAL_STORAGE_KEYS.SHEET_URL);
    localStorage.removeItem(LOCAL_STORAGE_KEYS.SHEET_FILENAME);
  }
}

/**
 * The single rule for where the app's data comes from. See dataSource in the provider.
 * @returns {"loading"|"restoring"|"demo"|"import"|"sheet"|"none"}
 */
export function getDataSource({
  authStatus,
  hasSheet,
  isImportedData,
  isReturningUserLoading,
  presumeDemo = false,
}) {
  if (isImportedData) return "import";
  if (isReturningUserLoading) return "restoring";
  if (authStatus === "loading") return presumeDemo ? "demo" : "loading";
  if (authStatus === "unauthenticated") return "demo";
  return hasSheet ? "sheet" : "none";
}

/**
 * True when the data on screen is the lifter's own: a linked sheet or an import.
 * @param {string} dataSource
 */
export function isOwnData(dataSource) {
  return dataSource === "sheet" || dataSource === "import";
}

// ---------------------------------------------------------------------------
// Returning-user detection: synchronous localStorage snapshot at module load.
// Used to suppress the onboarding hero flash while auth + useLocalStorage
// hydrate. This runs exactly once, before any component mounts.
// ---------------------------------------------------------------------------
const _hadSheetOnLoad = (() => {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEYS.SHEET_INFO);
    return !!JSON.parse(raw)?.ssid;
  } catch {
    return false;
  }
})();

// The sheet's Drive modifiedTime as this browser last read it. It goes back
// with every read: the server logs it against Drive's current value, and on
// reads flagged below it may answer "unchanged" from Drive alone, without
// fetching the rows from Google. After a reload the copy saved with the
// sheet's details stands in, for the log only.
const modifiedTimeByUrl = new Map();

function getKnownModifiedTime(url) {
  if (modifiedTimeByUrl.has(url)) return modifiedTimeByUrl.get(url);
  try {
    const stored = JSON.parse(
      localStorage.getItem(LOCAL_STORAGE_KEYS.SHEET_INFO),
    );
    if (stored?.ssid && String(url).endsWith(`ssid=${stored.ssid}`)) {
      return stored.modifiedTime ?? null;
    }
  } catch {
    // No saved details to read: the server logs this read as a first one.
  }
  return null;
}

// Drive's modifiedTime can trail a change to the rows, so it is only trusted
// when this tab has nothing newer to learn: it has read the rows in full since
// the page loaded and since the app last changed the sheet or asked for a
// refresh. That leaves the reads SWR starts by itself, on focus and reconnect,
// which is nearly all of them. Each demand for a full read takes a number, and
// a full read settles every demand made before it began.
let fullReadsOwed = 1;
let fullReadsSettled = 0;

/** The next sheet read must fetch the rows, whatever Drive says. */
export function requireFullSheetRead() {
  fullReadsOwed += 1;
}

const READ_TIMEOUT_MS = 15000;

const getSheetReadUrl = (ssid) => `/api/sheet/read?ssid=${ssid}`;

/**
 * One read of the sheet.
 * Throws on non-2xx so SWR sets `error` and the UI can surface real failures.
 */
const readSheet = async (url, init) => {
  // Stamped before the request leaves: the log's sync uses it to tell which
  // of its own writes a snapshot was read after (see parsedDataReadAt).
  const readStartedAt = performance.now();
  const owedAtStart = fullReadsOwed;
  const knownModifiedTime = getKnownModifiedTime(url);
  const mayAnswerUnchanged =
    fullReadsSettled === owedAtStart && modifiedTimeByUrl.has(url);
  const sheetHeaders = {
    ...(knownModifiedTime
      ? { "X-Sheet-Modified-Time": knownModifiedTime }
      : {}),
    ...(mayAnswerUnchanged ? { "X-Sheet-Unchanged-Ok": "1" } : {}),
  };
  // On patchy mobile data a request can stall with no answer for minutes,
  // and the log page stays write-blocked the whole time. Giving up on the
  // response headers hands it to onErrorRetry's backoff instead. The body is
  // not timed: a long sheet arriving slowly is still arriving.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, {
      ...init,
      headers: { ...init?.headers, ...sheetHeaders },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      (json && typeof json.error === "string" && json.error) ||
      `${res.status} ${res.statusText || "Request failed"}`;
    const error = new Error(message);
    error.status = res.status;
    error.statusText = res.statusText || null;
    error.responseBody = json;
    throw error;
  }

  // Not enumerable, so SWR's deep compare still sees an unchanged sheet as
  // unchanged and keeps the object it has. A stamp it could see would make
  // every refocus reparse the whole sheet.
  if (json && typeof json === "object") {
    Object.defineProperty(json, "readStartedAt", { value: readStartedAt });
  }
  if (typeof json?.modifiedTime === "string") {
    modifiedTimeByUrl.set(url, json.modifiedTime);
  }
  if (!mayAnswerUnchanged) {
    fullReadsSettled = Math.max(fullReadsSettled, owedAtStart);
  }
  return json;
};

// A returning lifter's first read leaves as soon as this module loads, beside
// the session request instead of after it. The read route checks the session
// cookie itself, so it never needed the browser to hear back first. SWR still
// decides when it wants a read, once the session is confirmed, and is handed
// this one if it is still good.
const EARLY_READ_MAX_AGE_MS = 15000;
let earlyRead = null;

function startEarlyRead() {
  const ssid = getReturningSheetId();
  if (!ssid) return;
  const url = getSheetReadUrl(ssid);
  earlyRead = {
    url,
    startedAt: performance.now(),
    readsOwed: fullReadsOwed,
    // A failure here is never shown. The read SWR then makes for itself
    // meets the same trouble, if it lasts, with the usual retries.
    promise: readSheet(url).catch(() => null),
  };
}

// Good for one use, for the same sheet, and only while nothing has asked for
// a newer read since it left.
function takeEarlyRead(url) {
  const early = earlyRead;
  earlyRead = null;
  const isGood =
    early?.url === url &&
    early.readsOwed === fullReadsOwed &&
    performance.now() - early.startedAt < EARLY_READ_MAX_AGE_MS;
  return isGood ? early.promise : null;
}

const fetcher = async (url) => (await takeEarlyRead(url)) ?? readSheet(url);

if (typeof window !== "undefined") startEarlyRead();

// When the newest read that SWR accepted began. The provider keeps the same
// value in state for rendering; this copy is for the log sync's background
// queue, which has to judge a read it asked for after the log page has gone.
let latestAcceptedReadAt = null;

export function getLatestSheetReadAt() {
  return latestAcceptedReadAt;
}

const UserLiftingDataContext = createContext();
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Consumes the lifting data context. Use inside UserLiftingDataProvider. */
export const useUserLiftingData = () => useContext(UserLiftingDataContext);

/**
 * The central data engine of the app. Provides lifting data from Google Sheets
 * (or demo data when unauthenticated) to the entire component tree.
 *
 * Handles auth, SWR fetch, parsing, and derived state (liftTypes, topLifts, tonnage, etc.).
 * Every piece of UI that touches lifting data — charts, PR tables, tonnage cards,
 * the AI assistant — is downstream of this provider.
 *
 * Context value exposed via {@link useUserLiftingData}:
 * @param {React.ReactNode} props.children
 * @param {string} [props.demoAnchorDate] - Set by a page that renders the demo on the
 *   server, from its getStaticProps (see getDemoAnchorDate). Until auth resolves, that page
 *   gets the demo as parsedData, so its HTML carries real sessions. Returning lifters never
 *   see it: data-restoring hides [data-first-visit] before paint. A signed-in lifter with no
 *   saved sheet on this device does see it until auth resolves.
 *
 * @context parsedData {Array|null} - Processed lift objects. null until first load.
 *   Each entry: { date, liftType, reps, weight, unitType, isHistoricalPR }
 * @context liftTypes {string[]} - Unique lift names in parsedData, sorted by frequency.
 * @context topLiftsByTypeAndReps {Object|null} - All-time PR table: liftType → reps → best lift.
 * @context topLiftsByTypeAndRepsLast12Months {Object|null} - Same, last 12 months only.
 * @context topTonnageByType {Object|null} - All-time heaviest tonnage session per lift type.
 * @context topTonnageByTypeLast12Months {Object|null} - Same, last 12 months only.
 * @context sessionTonnageLookup {Object|null} - date → per-lift and total tonnage; powers tonnage chart.
 * @context meetDays {Map|null} - date → { name, topSets } for every powerlifting meet in the log; see lib/meet-detection.js.
 * @context bestSince {{get}|null} - parsed entry → when it had last been matched or beaten on the day it was lifted. Worked out on the first get; see lib/best-since.js.
 * @context sheetInfo {Object|null} - { ssid, url, filename, modifiedTime, modifiedByMeTime } from localStorage.
 * @context selectSheet {(ssid: string) => void} - Link a Google Sheet by spreadsheet ID.
 * @context clearSheet {() => void} - Unlink the current sheet.
 * @context mutate {function} - SWR mutate — force a re-fetch.
 * @context isLoading {boolean} - True while SWR is fetching for the first time.
 * @context isValidating {boolean} - True during any background revalidation, and while a
 *   returning lifter's saved copy is on screen ahead of the session that will let it be checked.
 * @context isError {boolean} - True if the last fetch attempt threw.
 * @context fetchFailed {boolean} - True after retries are exhausted (used by Layout for error toast).
 * @context apiError {{status, statusText, message}|null} - Structured error from the last failed fetch.
 * @context parseError {string|null} - Error message if sheet data failed to parse. The sheet is
 *   set aside for now (sheetInfo reads null) but stays linked and is read again on refocus.
 * @context dataSource {"loading"|"restoring"|"demo"|"import"|"sheet"|"none"} - Where the data on
 *   screen comes from. The one way to ask demo, import, sheet or nothing yet; switch on it rather
 *   than combining authStatus and sheetInfo. "sheet" or "import" means the lifter's own data;
 *   only "sheet" can be written to.
 * @context hasLinkedSheet {boolean} - Signed in with a sheet linked, even while an import is
 *   previewed on top of it. Import surfaces use it to offer merge vs create.
 * @context sheetParsedData {Array|null} - The linked sheet's rows, kept loaded under an import.
 * @context sheetLayout {{hasHeaderRow: boolean, columns: Object, inferred: string[]}|null} - Where
 *   the linked sheet keeps its columns and which headers had to be inferred from their contents.
 *   See getSheetLayout and getSheetWriteColumns in the Strength Journeys parser.
 * @context parsedDataReadAt {number|null} - performance.now() when the sheet read behind
 *   `sheetParsedData` began; the log's sync uses it to tell which of its writes a snapshot includes.
 * @context sheetBodyweightEntries {Array|null} - The linked sheet's weigh-in rows as the parser
 *   read them (liftType "Bodyweight", no reps, with rowIndex and raw cell text), for the log's
 *   sync. See getSheetBodyweightEntries.
 * @context importedBodyweightEntries {Array|null} - Weigh-ins the imported file kept
 *   ([{date, weight, unitType}]), for the merge to write. Null when it kept none.
 * @context bodyweightSeries {Array} - One weigh-in per date, oldest first, for the data on screen.
 *   Ask bodyweightAt() in @/lib/bodyweight for any date in between. Empty without weigh-ins.
 * @context rawRows {number|null} - Row count from the last successful sheet fetch.
 * @context hasCachedSheetData {boolean} - True if SWR holds valid sheet values (even if stale).
 * @context dataSyncedAt {number|null} - Timestamp (Date.now()) of the last successful data load.
 */
export const UserLiftingDataProvider = ({ children, demoAnchorDate }) => {
  // These are our key global state variables.
  // Keep this as minimal as possible. Don't put things here that components could derive quickly from 'parsedData'
  const [parsedData, setParsedData] = useState(null); // see @/lib/import/sample-parsed-data.js for data structure design
  // The SWR object (or saved copy) behind parsedData, set beside it in the
  // same update so the pair never drifts apart. Null for demo or no sheet.
  const [parsedFrom, setParsedFrom] = useState(null);
  const [lastDataReceivedAt, setLastDataReceivedAt] = useState(null);
  const [latestReadStartedAt, setLatestReadStartedAt] = useState(null);
  // Where the linked sheet keeps its columns, set with the rows it describes.
  const [sheetLayout, setSheetLayout] = useState(null);
  // The linked sheet's weigh-in rows, set with the lifts they were read beside.
  const [sheetBodyweightEntries, setSheetBodyweightEntries] = useState(null);
  const [parseError, setParseError] = useState(null);
  const [fetchFailed, setFetchFailed] = useState(false);
  // The sheet data last parsed, and whether it parsed into the lifter's log,
  // so a failed refresh does not parse the same saved copy again on every
  // retry, and a read with the same rows is not parsed again at all.
  const lastParseRef = useRef({ source: null, ok: false });

  const { data: session, status: authStatus } = useSession();
  // The saved lifter standing in until the session answers: show their log,
  // but call no API yet. See resilient-session.js.
  const isProvisionalSession = !!session?.isProvisional;

  // -- Imported file data (view-only, persisted in sessionStorage) ------------
  // Initialize as null (matches server) and hydrate after mount via layout effect
  // to avoid hydration mismatch — sessionStorage is client-only.
  const [importedParsedData, setImportedParsedData] = useState(null);
  const [importedFormatName, setImportedFormatName] = useState(null);
  const [importedFormatId, setImportedFormatId] = useState(null);
  const [importedFileName, setImportedFileName] = useState(null);
  const [importedDiagnostics, setImportedDiagnostics] = useState(null);
  // The weigh-ins the file kept, if its app records them. Merged with it.
  const [importedBodyweightEntries, setImportedBodyweightEntries] =
    useState(null);

  useIsomorphicLayoutEffect(() => {
    try {
      const stored = sessionStorage.getItem("sj_importedData");
      if (stored) {
        setImportedParsedData(JSON.parse(stored));
        setImportedFormatName(
          sessionStorage.getItem("sj_importedFormat") || null,
        );
        setImportedFormatId(
          sessionStorage.getItem("sj_importedFormatId") || null,
        );
        setImportedFileName(
          sessionStorage.getItem("sj_importedFileName") || null,
        );
        const storedDiagnostics = sessionStorage.getItem(
          "sj_importedDiagnostics",
        );
        setImportedDiagnostics(
          storedDiagnostics ? JSON.parse(storedDiagnostics) : null,
        );
        const storedBodyweights = sessionStorage.getItem(
          "sj_importedBodyweights",
        );
        setImportedBodyweightEntries(
          storedBodyweights ? JSON.parse(storedBodyweights) : null,
        );
      }
    } catch {
      // sessionStorage unavailable or corrupt — stay with null
    }
  }, []);

  // One preview, whatever brought it in: a parsed file or lifts typed from
  // memory. Both live in sessionStorage, which survives the Google sign-in
  // round trip in the same tab, so "Save my data" still has them afterwards.
  const storeImportedPreview = useCallback(
    ({
      entries,
      formatName,
      formatId,
      fileName = null,
      diagnostics = null,
      bodyweightEntries = null,
      funnelSource = formatId,
    }) => {
      const processed = markHigherWeightAsHistoricalPRs(entries);
      setImportedParsedData(processed);
      setImportedFormatName(formatName);
      setImportedFormatId(formatId);
      setImportedFileName(fileName);
      setImportedDiagnostics(diagnostics);
      setImportedBodyweightEntries(
        bodyweightEntries?.length ? bodyweightEntries : null,
      );
      try {
        if (bodyweightEntries?.length) {
          sessionStorage.setItem(
            "sj_importedBodyweights",
            JSON.stringify(bodyweightEntries),
          );
        } else {
          sessionStorage.removeItem("sj_importedBodyweights");
        }
        sessionStorage.setItem("sj_importedData", JSON.stringify(processed));
        sessionStorage.setItem("sj_importedFormat", formatName);
        sessionStorage.setItem("sj_importedFormatId", formatId);
        sessionStorage.setItem("sj_importedFileName", fileName || "");
        if (diagnostics) {
          sessionStorage.setItem(
            "sj_importedDiagnostics",
            JSON.stringify(diagnostics),
          );
        } else {
          sessionStorage.removeItem("sj_importedDiagnostics");
        }
      } catch {
        // sessionStorage full or unavailable — data still works for this session
      }
      // The start of the pre-sign-in funnel: a stranger now sees their own
      // data. Signed-in athletes merging a file are not part of it.
      if (authStatus === "unauthenticated") {
        journey(
          formatId === "quick-entry" ? "typed_preview" : "imported",
          funnelSource,
        );
        notePreviewStarted({ source: funnelSource });
      }
      return processed;
    },
    [authStatus],
  );

  const importFile = useCallback(
    async (file) => {
      const result = await parseImportedFile(file, {
        preferredUnit: readChosenUnitPreference(),
      }).catch((error) => {
        // Only strangers are in the funnel, as with a preview that works.
        if (authStatus === "unauthenticated") {
          noteImportFailed({ ...error?.importFailure, fileName: file?.name });
        }
        throw error;
      });
      const {
        data: parsed,
        formatId,
        formatName,
        diagnostics,
        bodyweightEntries,
        ownSpreadsheet,
      } = result;
      const processed = storeImportedPreview({
        entries: parsed,
        formatName,
        formatId,
        fileName: file?.name || null,
        diagnostics,
        bodyweightEntries,
        // Which app the file came from is the funnel's question, so a
        // lifter's own spreadsheet is named apart from a Strength Journeys
        // export, though both import through the same format.
        funnelSource: ownSpreadsheet ? "own-spreadsheet" : formatId,
      });
      return {
        count: processed.length,
        formatName,
        formatId,
        fileName: file?.name || null,
        entries: processed,
        diagnostics,
        bodyweightEntries: bodyweightEntries ?? [],
      };
    },
    [storeImportedPreview, authStatus],
  );

  // Lifts an athlete typed in rather than a file: the same preview, so every
  // page reads them as the athlete's own data and the banner offers to save
  // them. Entries are parsedData rows; they are sorted oldest first here.
  const loadImportedEntries = useCallback(
    (entries, { formatId, formatName }) => {
      const sorted = [...entries].sort((a, b) =>
        a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
      );
      return storeImportedPreview({ entries: sorted, formatName, formatId });
    },
    [storeImportedPreview],
  );

  const clearImportedData = useCallback(() => {
    setImportedParsedData(null);
    setImportedFormatName(null);
    setImportedFormatId(null);
    setImportedFileName(null);
    setImportedDiagnostics(null);
    setImportedBodyweightEntries(null);
    try {
      sessionStorage.removeItem("sj_importedBodyweights");
      sessionStorage.removeItem("sj_importedData");
      sessionStorage.removeItem("sj_importedFormat");
      sessionStorage.removeItem("sj_importedFormatId");
      sessionStorage.removeItem("sj_importedFileName");
      sessionStorage.removeItem("sj_importedDiagnostics");
    } catch {
      // ignore
    }
  }, []);

  const isImportedData = !!importedParsedData;

  const [importProfile, setImportProfile] = useLocalStorage(
    LOCAL_STORAGE_KEYS.IMPORT_PROFILE,
    null,
    { initializeWithValue: false },
  );

  const rememberImportProfile = useCallback(
    (nextProfile) => {
      if (nextProfile && typeof nextProfile === "object") {
        setImportProfile(nextProfile);
      }
    },
    [setImportProfile],
  );

  useEffect(() => {
    if (authStatus !== "authenticated" || isProvisionalSession) return;

    let cancelled = false;
    fetch("/api/import/profile")
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((payload) => {
        if (
          !cancelled &&
          payload &&
          Object.prototype.hasOwnProperty.call(payload, "importProfile")
        ) {
          setImportProfile(payload.importProfile);
        }
      })
      .catch(() => {
        // localStorage remains a useful fast fallback if cross-device sync fails.
      });

    const handleProfileUpdate = (event) => {
      if (!cancelled && event?.detail) setImportProfile(event.detail);
    };
    window.addEventListener("sj-import-profile-updated", handleProfileUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener(
        "sj-import-profile-updated",
        handleProfileUpdate,
      );
    };
  }, [authStatus, isProvisionalSession, setImportProfile]);

  // Single consolidated sheet state
  const [storedSheetInfo, setSheetInfo] = useLocalStorage(
    LOCAL_STORAGE_KEYS.SHEET_INFO,
    null,
    { initializeWithValue: false },
  );
  // A linked sheet that cannot be parsed is set aside, not forgotten. For the
  // rest of the app it is as if no sheet were linked, exactly as when the
  // link used to be erased, so nothing can be written to a sheet whose layout
  // we cannot read. But the saved pointer stays and the sheet keeps being
  // read on refocus: once its header row is fixed in Google Sheets it comes
  // back on its own, and a reload never asks the lifter to link it again.
  const [unreadableSsid, setUnreadableSsid] = useState(null);
  const sheetInfo =
    storedSheetInfo?.ssid && storedSheetInfo.ssid === unreadableSsid
      ? null
      : storedSheetInfo;
  // True while we have localStorage evidence of a linked sheet but auth and/or
  // useLocalStorage haven't hydrated yet. Consumers use this to avoid flashing
  // onboarding UI for returning users during the initial load.
  //
  // Gated behind hasMounted so the initial render matches the server (which has
  // no localStorage). useLayoutEffect flips it before the browser paints, so
  // consumers still suppress onboarding UI before anything is visible.
  const [hasMounted, setHasMounted] = useState(false);
  useIsomorphicLayoutEffect(() => {
    setHasMounted(true);
    // The pre-paint mark from _document.js has done its job: from here
    // dataSource "restoring" hides first-visit content, in this same frame.
    document.documentElement.removeAttribute("data-restoring");
  }, []);

  // _hadSheetOnLoad is a snapshot taken once at module load, so it cannot know about a sheet
  // removed later in the same session. Without this flag it stays true after a disconnect while
  // sheetInfo.ssid goes null, so isReturningUserLoading latches on for the rest of the page's
  // life — and every surface that waits on it renders nothing. On the home page that showed up
  // as a blank hero area after "disconnect sheet"; it also silently removed the getting-started
  // cards and the strength-levels onboarding block.
  const [sheetClearedInSession, setSheetClearedInSession] = useState(false);

  const isReturningUserLoading =
    hasMounted &&
    _hadSheetOnLoad &&
    !sheetClearedInSession &&
    !(authStatus === "authenticated" && !!sheetInfo?.ssid) &&
    authStatus !== "unauthenticated";

  // Where the data on screen comes from. This is the one answer to "demo,
  // import, sheet or nothing yet?", so components switch on it rather than
  // combining authStatus and sheetInfo themselves.
  //   loading   - auth is resolving and no sheet was saved (also the server render)
  //   restoring - a returning lifter's saved sheet is hydrating; hide onboarding
  //   demo      - signed out with no import: sample data. Also while auth
  //               resolves on a page that server-renders the demo, since a
  //               stranger is by far its likeliest visitor
  //   import    - an imported file is being previewed (signed in or out)
  //   sheet     - signed in with a linked Google Sheet
  //   none      - signed in with no sheet and no import: nudge them to start a log
  const dataSource = getDataSource({
    authStatus,
    hasSheet: !!sheetInfo?.ssid,
    isImportedData,
    isReturningUserLoading,
    presumeDemo: !!demoAnchorDate,
  });

  // One demo per page load. The first page's anchor wins, so a page rendered
  // with the demo on the server hydrates to the same sets, and moving between
  // pages never shifts the demo's dates.
  const [demoAnchor] = useState(() => demoAnchorDate ?? getDemoAnchorDate());
  const demoParsedData = useMemo(
    () => markHigherWeightAsHistoricalPRs(getDemoParsedData(demoAnchor)),
    [demoAnchor],
  );
  // The second axis: whether a sheet is linked, whatever is on screen. During
  // an import preview dataSource is "import" but the linked sheet keeps
  // loading in sheetParsedData, so the import can be merged into it.
  const hasLinkedSheet = authStatus === "authenticated" && !!sheetInfo?.ssid;

  const selectSheet = useCallback(
    (ssid, metadata = {}) => {
      gaTrackSheetLinked();
      rdtTrackSheetLinked(); // Reddit Ads: the activation conversion campaigns optimise against
      // Linking is a fresh start, even for a sheet set aside as unreadable.
      setUnreadableSsid(null);
      setSheetInfo({
        ssid,
        url: metadata.url ?? null,
        filename: metadata.filename ?? null,
        modifiedTime: metadata.modifiedTime ?? null,
        modifiedByMeTime: metadata.modifiedByMeTime ?? null,
      });
    },
    [setSheetInfo],
  );

  // Every path that removes a sheet routes through here — user disconnect, the setup dialog's
  // switch flow, and its recovery from a sheet Google says is gone — so this is the one place
  // that has to retire the stale module-load snapshot above. A parse error does not come here:
  // it sets the sheet aside (see unreadableSsid) and retires the snapshot itself.
  const clearSheet = useCallback(() => {
    setSheetClearedInSession(true);
    setUnreadableSsid(null);
    setSheetInfo(null);
  }, [setSheetInfo]);

  // Keep fetching the linked sheet even during imported preview mode.
  // The imported file still powers the visible UI, but import analysis and
  // dedupe need the live linked-sheet data in the background.
  // The stored pointer, not the active one: a sheet set aside as unreadable
  // is still read, which is how it is noticed once it parses again.
  const shouldFetch =
    authStatus === "authenticated" &&
    !!session?.accessToken &&
    !!storedSheetInfo?.ssid;

  // -----------------------------------------------------------------------------------------------
  // Call gsheets API via our backend api route using useSWR
  // (we used to do from client but got intermittent CORS problems)
  // -----------------------------------------------------------------------------------------------
  // Why custom onErrorRetry instead of relying on SWR defaults + useEffect?
  //
  // SWR's default retry has a gap between each error and retry where
  // isError=true and isValidating=false simultaneously. A useEffect watching
  // those values fires in that gap — showing an error toast before the retry
  // succeeds. This is especially problematic on mobile where reopening Chrome
  // triggers a focus revalidation before WiFi has fully reconnected.
  //
  // By using onErrorRetry we control exactly when to surface errors:
  // - 4xx (auth revoked, sheet deleted): fail immediately, no retry
  // - Network/5xx: retry with backoff, only set fetchFailed after exhausting retries
  // - onSuccess clears fetchFailed so revalidateOnReconnect recovery works naturally
  //
  // Layout.js reads fetchFailed (not isError) for the error toast.
  const MAX_RETRIES = 3;

  const {
    data,
    error,
    isLoading,
    isValidating: isReading,
    mutate: swrMutate,
  } = useSWR(
    shouldFetch ? getSheetReadUrl(storedSheetInfo.ssid) : null,
    fetcher,
    {
      // SWR's own compare turns both copies of the sheet into strings, about
      // 80ms for a 12-year log on a fast desktop and far longer on a phone,
      // on every tab return and after every logged set.
      compare: isSameSheetRead,
      // Be explicit about mobile resume behavior. Chrome on Android may keep
      // the page alive, then trigger focus/reconnect revalidation on return.
      revalidateOnFocus: true,
      // Re-read on a tab return at most every 2 minutes (SWR's default is 5s).
      // Focus re-reads date from when lifters edited the sheet in another tab;
      // now nearly every change comes through our own log, which updates
      // optimistically and re-reads after each write, so a set added here is
      // never stale. Toggling between a music tab and the log every set cost
      // a function call each time (plus a session check), almost always a 304.
      // The catch: a change made elsewhere (phone, or the sheet itself) is not
      // seen if the lifter returns within 2 minutes of the last focus check,
      // and stays unseen until the next return after the window, a reconnect,
      // a write or a reload. Writes do not restart the 2-minute clock; only
      // focus checks do. Added Oct 29 2026: REVIEW around Feb 2027. If any
      // lifter reports data that looked out of date, drop this line first.
      focusThrottleInterval: 2 * 60 * 1000,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      revalidateOnMount: true,
      onErrorRetry: (err, _key, _config, revalidate, { retryCount }) => {
        if (err.status >= 400 && err.status < 500) {
          setFetchFailed(true);
          gaEvent(GA_EVENT_TAGS.GSHEET_API_ERROR);
          return;
        }
        if (retryCount >= MAX_RETRIES) {
          setFetchFailed(true);
          gaEvent(GA_EVENT_TAGS.GSHEET_API_ERROR);
          return;
        }
        setTimeout(
          () => revalidate({ retryCount: retryCount + 1 }),
          Math.min(1000 * 2 ** retryCount, 30000),
        );
      },
      onSuccess: (freshData) => {
        setFetchFailed(false);
        if (authStatus === "authenticated" && freshData?.values) {
          setLastDataReceivedAt(Date.now());
          latestAcceptedReadAt = freshData.readStartedAt ?? null;
          setLatestReadStartedAt(latestAcceptedReadAt);
        }
      },
    },
  );

  // On the provisional session no read is under way as far as SWR knows, but
  // one is coming. Say so, or whatever waits for the live rows (the log's
  // startLift links) would act on the saved copy instead.
  const isValidating =
    isReading || (isProvisionalSession && !!storedSheetInfo?.ssid);

  // Whoever calls mutate has a reason to think the sheet changed, or wants to
  // be sure, so the read it starts fetches the rows whatever Drive says.
  const mutate = useCallback(
    (...args) => {
      requireFullSheetRead();
      return swrMutate(...args);
    },
    [swrMutate],
  );

  // When the read behind `parsedData` began. A later read that came back
  // identical leaves SWR holding the same object, so rows parsed from that
  // object are current as of the newest read; rows parsed from an older
  // object keep that object's own stamp until the new one is parsed.
  const parsedDataSourceData = parsedData ? parsedFrom : null;
  const parsedDataReadAt = !parsedDataSourceData
    ? null
    : parsedDataSourceData === data && latestReadStartedAt !== null
      ? Math.max(latestReadStartedAt, parsedDataSourceData.readStartedAt ?? 0)
      : (parsedDataSourceData.readStartedAt ?? null);

  // The copy of the sheet saved on this phone at the last read (see
  // sheet-local-cache.js). Until this page's own read arrives it stands in,
  // so a returning lifter opens on their own log at once, with or without a
  // connection. Read before paint, so the skeleton never flashes up first.
  const localCopySsid =
    authStatus === "authenticated" ? (storedSheetInfo?.ssid ?? null) : null;
  const [localCopy, setLocalCopy] = useState(null);
  useIsomorphicLayoutEffect(() => {
    if (!localCopySsid) return;
    setLocalCopy((current) =>
      current?.ssid === localCopySsid
        ? current
        : { ssid: localCopySsid, data: readCachedSheet(localCopySsid) },
    );
  }, [localCopySsid]);
  const localData =
    !data && localCopySsid && localCopy?.ssid === localCopySsid
      ? localCopy.data
      : null;
  // What the app shows: the live read, or failing that the saved copy.
  const sheetData = data ?? localData;
  const isShowingSavedCopy = !!localData;

  // Every read that brought new rows replaces the saved copy, once the
  // browser is idle. SWR keeps the same object for an unchanged sheet, so an
  // identical read writes nothing.
  useEffect(() => {
    if (authStatus !== "authenticated" || !storedSheetInfo?.ssid) return;
    if (!Array.isArray(data?.values)) return;
    return writeCachedSheet(storedSheetInfo.ssid, data);
  }, [authStatus, storedSheetInfo?.ssid, data]);

  const rawRows = sheetData?.values?.length ?? null;
  const isError = !!error;
  const hasCachedSheetData = Array.isArray(sheetData?.values);

  const apiError = useMemo(() => {
    if (!error) return null;
    return {
      status: typeof error.status === "number" ? error.status : null,
      // Set by /api/sheet/read when the status is Google's own answer about
      // this sheet, as opposed to anything else that can return a 4xx.
      code:
        typeof error.responseBody?.code === "string"
          ? error.responseBody.code
          : null,
      statusText:
        typeof error.statusText === "string" ? error.statusText : null,
      message: error.message || "Unknown API error",
    };
  }, [error]);

  // -----------------------------------------------------------------------------------------------
  // Effect A: When useSWR gives new Google sheet data, parse it
  // -----------------------------------------------------------------------------------------------
  useEffect(() => {
    // Pretty pipeline progress log
    const steps = [
      {
        label: "Auth",
        done: authStatus === "authenticated",
        status: authStatus,
      },
      {
        label: "Fetch",
        done: !isLoading && !isError,
        loading: isLoading,
        error: isError,
      },
      {
        label: "Data",
        done: !!data?.values,
        status: data?.values ? `${data.values.length} rows` : "waiting",
      },
    ];
    const pipeline = steps
      .map((s) => {
        const icon = s.error ? "✗" : s.loading ? "⏳" : s.done ? "✓" : "○";
        const detail = s.status ? ` (${s.status})` : "";
        return `${icon} ${s.label}${detail}`;
      })
      .join("  →  ");
    console.log(
      `%c🏋️ Data Pipeline%c  ${pipeline}`,
      "color:#f59e0b;font-weight:bold",
      "color:inherit",
    );

    if (authStatus === "loading") return; // Wait for auth. Don't prematurely go into demo mode
    if (isLoading && !sheetData) return; // Wait for useSWR. Don't prematurely go into demo mode

    // API errors: GA tracking is handled in onErrorRetry (only fires on genuine
    // failures, not transient retry gaps). Effect just logs and bails, unless
    // the saved copy has not been shown yet: it is worth showing all the more.
    if (isError) {
      const statusInfo = error?.status ? ` (${error.status})` : "";
      console.error(
        `%c✗ GSheet API Error${statusInfo}%c ${error.message} — will retry on next revalidation`,
        "color:#ef4444;font-weight:bold",
        "color:inherit",
      );
      setParseError(null);
      if (!localData || lastParseRef.current.source === localData) return;
    }

    // Signed in with a sheet linked but nothing read yet, such as opening
    // with no connection and no saved copy: keep waiting, never show an
    // empty log in place of theirs.
    if (
      authStatus === "authenticated" &&
      storedSheetInfo?.ssid &&
      !sheetData &&
      !isImportedData
    ) {
      return;
    }

    // A read whose rows match the rows already parsed, most often the live
    // read that follows opening on the copy saved on this phone: the log on
    // screen is already this log. Keep it, and every view built from it, and
    // only note the read it now stands for, so the log can write against it.
    const previous = lastParseRef.current;
    if (
      previous.ok &&
      sheetData &&
      authStatus === "authenticated" &&
      dataSource !== "demo" &&
      // Opening or closing an import preview reruns this effect with the
      // very same sheet. Only a new snapshot needs a cell comparison.
      (previous.source === sheetData ||
        haveSameCells(previous.source.values, sheetData.values))
    ) {
      devLog(
        "Reusing parsed sheet",
        previous.source === sheetData ? "same snapshot" : "identical cells",
      );
      lastParseRef.current = { source: sheetData, ok: true };
      setParsedFrom(sheetData);
      if (data?.values) setUnreadableSsid(null);
      return;
    }

    const storedSsid = storedSheetInfo?.ssid ?? null;
    const result = getParsedDataWithFallback({
      authStatus,
      data: sheetData,
      dataSource,
      demoParsedData,
      isKnownUnreadable: storedSsid !== null && storedSsid === unreadableSsid,
    });

    if (result.parseError) {
      setUnreadableSsid(storedSsid);
      // Same reason clearSheet sets it: the app now shows no linked sheet.
      setSheetClearedInSession(true);
    } else if (authStatus === "authenticated" && data?.values) {
      setUnreadableSsid(null);
    }

    const isSheetParse =
      !!result.parsedData &&
      result.parsedData !== demoParsedData &&
      !!sheetData;
    lastParseRef.current = {
      source: sheetData ?? null,
      ok: isSheetParse && !result.parseError,
    };
    setParsedFrom(isSheetParse ? sheetData : null);
    setParsedData(result.parsedData);
    setSheetLayout(result.sheetLayout);
    setSheetBodyweightEntries(result.bodyweightEntries);
    setParseError(result.parseError);
  }, [
    data,
    sheetData,
    localData,
    isLoading,
    isError,
    error,
    authStatus,
    dataSource,
    demoParsedData,
    storedSheetInfo?.ssid,
    unreadableSsid,
    isImportedData,
  ]);

  // -----------------------------------------------------------------------------------------------
  // Effect B: Sync API metadata into sheetInfo when fresh data arrives
  // -----------------------------------------------------------------------------------------------
  useEffect(() => {
    if (authStatus !== "authenticated" || !data?.values) return;

    setSheetInfo((prev) => {
      if (!prev) return prev; // no sheet selected

      const url = data.webViewLink ?? prev.url;
      const filename = data.name ?? prev.filename;
      const modifiedTime = data.modifiedTime ?? prev.modifiedTime;
      const modifiedByMeTime = data.modifiedByMeTime ?? prev.modifiedByMeTime;

      // Skip update if nothing changed (avoids unnecessary re-renders)
      if (
        url === prev.url &&
        filename === prev.filename &&
        modifiedTime === prev.modifiedTime &&
        modifiedByMeTime === prev.modifiedByMeTime
      ) {
        return prev;
      }

      return { ...prev, url, filename, modifiedTime, modifiedByMeTime };
    });
  }, [
    authStatus,
    data?.values,
    data?.name,
    data?.webViewLink,
    data?.modifiedTime,
    data?.modifiedByMeTime,
    setSheetInfo,
  ]);

  // When imported file data is active, it overrides the normal parsedData pipeline.
  // All downstream computations (liftTypes, PRs, tonnage, etc.) derive from activeParsedData.
  // Demo data shows from the first render, not only once Effect A has run,
  // so a page rendered on the server paints real sessions.
  const activeParsedData =
    importedParsedData ||
    parsedData ||
    (dataSource === "demo" ? demoParsedData : null);

  // Weigh-ins follow the lifts on screen: an import preview shows none of the
  // sheet's, and demo mode has none.
  const activeBodyweightEntries =
    importedParsedData || dataSource === "demo" ? null : sheetBodyweightEntries;
  const bodyweightSeries = useMemo(
    () => getBodyweightSeries(activeBodyweightEntries),
    [activeBodyweightEntries],
  );

  const dataQualityWarnings = useMemo(
    () => getDateOutlierWarnings(activeParsedData, { dataSource }),
    [activeParsedData, dataSource],
  );
  const linkedSheetId = sheetInfo?.ssid;
  useSessionJourney(
    authStatus,
    dataSource,
    Boolean(linkedSheetId),
    Boolean(parsedDataReadAt != null && !parseError && dataSource === "sheet"),
  );

  const fixDataQualityWarning = useCallback(
    async (warning) => {
      if (warning?.type !== "date-outlier") {
        throw new Error("Unsupported data quality warning.");
      }

      if (importedParsedData) {
        const corrected = markHigherWeightAsHistoricalPRs(
          applyDateOutlierPreviewFix(importedParsedData, warning),
        );
        setImportedParsedData(corrected);
        try {
          sessionStorage.setItem("sj_importedData", JSON.stringify(corrected));
        } catch {
          // sessionStorage unavailable — preview state is still corrected in memory
        }
        return { updated: true, mode: "preview" };
      }

      if (!linkedSheetId) {
        throw new Error("No linked data source is available to update.");
      }

      // The sheet's own column map goes with the fix, as with every other
      // write, so the dates are corrected wherever the lifter keeps them.
      const columns = getSheetWriteColumns(sheetLayout);
      const res = await fetch("/api/sheet/fix-date-outlier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ssid: linkedSheetId,
          ...(columns ? { columns } : {}),
          ...(sheetLayout?.dateLocale
            ? { dateLocale: sheetLayout.dateLocale }
            : {}),
          startRowIndex: warning.startRowIndex,
          endRowIndex: warning.endRowIndex,
          currentDate: warning.currentDate,
          suggestedDate: warning.suggestedDate,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || "Could not update the date.");
      }

      await mutate();
      return { ...body, mode: "linked" };
    },
    [importedParsedData, linkedSheetId, mutate, sheetLayout],
  );

  // Calculate liftTypes from activeParsedData (computed automatically when data changes)
  const liftTypes = useMemo(
    () => (activeParsedData ? calculateLiftTypes(activeParsedData) : []),
    [activeParsedData],
  );

  // Calculate topLiftsByTypeAndReps from activeParsedData and liftTypes (computed automatically when they change)
  const { topLiftsByTypeAndReps, topLiftsByTypeAndRepsLast12Months } =
    useMemo(() => {
      if (!activeParsedData || !liftTypes.length) {
        return {
          topLiftsByTypeAndReps: null,
          topLiftsByTypeAndRepsLast12Months: null,
        };
      }
      return processTopLiftsByTypeAndReps(activeParsedData, liftTypes);
    }, [activeParsedData, liftTypes]);

  // Precomputed session tonnage lookup for fast getAverageLiftSessionTonnage / getAverageSessionTonnage
  const sessionTonnageLookup = useMemo(() => {
    if (!activeParsedData) return null;
    return processSessionTonnageLookup(activeParsedData);
  }, [activeParsedData]);

  // Top tonnage sessions per lift type (all-time and last 12 months)
  const { topTonnageByType, topTonnageByTypeLast12Months } = useMemo(() => {
    if (!sessionTonnageLookup || !liftTypes.length) {
      return { topTonnageByType: null, topTonnageByTypeLast12Months: null };
    }
    return processTopTonnageByType(sessionTonnageLookup, liftTypes);
  }, [sessionTonnageLookup, liftTypes]);

  // Meet days: date -> { name, topSets }, from notes that name a competition
  // or carry attempt numbers. See lib/meet-detection.js.
  const meetDays = useMemo(() => {
    if (!activeParsedData) return null;
    return processMeetDays(activeParsedData);
  }, [activeParsedData]);

  // When each set had last been matched or beaten, as of the day it was lifted.
  const bestSince = useMemo(
    () => (activeParsedData ? createLazyBestSince(activeParsedData) : null),
    [activeParsedData],
  );

  // Streak leaderboard: all qualifying streaks (>=3 weeks, each with >=3 sessions),
  // each enriched with tonnage and a top-5 ranked PR list. Drives the Streaks
  // view inside TheLongGameCard.
  const streakLeaderboard = useMemo(() => {
    if (!activeParsedData || !sessionTonnageLookup || !topLiftsByTypeAndReps) {
      return null;
    }
    return processStreakLeaderboard({
      parsedData: activeParsedData,
      allSessionDates: sessionTonnageLookup.allSessionDates,
      topLiftsByTypeAndReps,
    });
  }, [activeParsedData, sessionTonnageLookup, topLiftsByTypeAndReps]);

  // Flush accumulated pipeline timings once all processing is done
  useEffect(() => {
    if (!activeParsedData || !sessionTonnageLookup) return;
    if (streakLeaderboard === null) return;
    flushTimings();
  }, [activeParsedData, sessionTonnageLookup, streakLeaderboard]);

  return (
    <UserLiftingDataContext.Provider
      value={{
        // Loading only while there is nothing to show: a saved copy counts.
        isLoading: isLoading && !localData,
        isShowingSavedCopy,
        isError,
        fetchFailed,
        apiError,
        isValidating,
        importedFormatName,
        importedFormatId,
        importedFileName,
        importedDiagnostics,
        importedBodyweightEntries,
        importProfile,
        rememberImportProfile,
        parseError,
        liftTypes,
        parsedData: activeParsedData,
        topLiftsByTypeAndReps,
        topLiftsByTypeAndRepsLast12Months,
        topTonnageByType,
        topTonnageByTypeLast12Months,
        sessionTonnageLookup,
        meetDays,
        bestSince,
        streakLeaderboard,
        rawRows,
        hasCachedSheetData,
        dataSyncedAt: lastDataReceivedAt,
        dataQualityWarnings,
        fixDataQualityWarning,
        mutate,
        sheetInfo,
        selectSheet,
        clearSheet,
        dataSource,
        hasLinkedSheet,
        importFile,
        loadImportedEntries,
        clearImportedData,
        sheetParsedData: parsedData,
        parsedDataReadAt,
        sheetLayout,
        sheetBodyweightEntries,
        bodyweightSeries,
      }}
    >
      {children}
    </UserLiftingDataContext.Provider>
  );
};

/** SWR's compare for sheet reads: the same file details and the same cells. */
function isSameSheetRead(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.modifiedTime === b.modifiedTime &&
    a.modifiedByMeTime === b.modifiedByMeTime &&
    a.name === b.name &&
    a.webViewLink === b.webViewLink &&
    haveSameCells(a.values, b.values)
  );
}

/** True when two sheet reads hold the same cells, row by row. */
function haveSameCells(a, b) {
  // An empty sheet comes back with no values at all.
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) {
    devLog("Reparsing sheet because the row count changed");
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const rowA = a[i];
    const rowB = b[i];
    if (rowA === rowB) continue;
    if (!rowA || !rowB || rowA.length !== rowB.length) {
      devLog(`Reparsing sheet because row ${i + 1} changed width`);
      return false;
    }
    for (let j = 0; j < rowA.length; j++) {
      if (rowA[j] !== rowB[j]) {
        // Log only the position. A formula can change without a new row.
        devLog(`Reparsing sheet because row ${i + 1}, column ${j + 1} changed`);
        return false;
      }
    }
  }
  return true;
}

/**
 * Parses raw gsheet values into parsedData. Fires analytics on success/failure.
 * On parse error: returns parseError string (caller sets the sheet aside).
 * Uses demo data only when unauthenticated.
 * When authenticated without usable sheet data, returns empty data so UI can nudge the lifter to start a log.
 * Returns { parsedData, parseError }.
 */
function getParsedDataWithFallback({
  authStatus,
  data,
  dataSource,
  demoParsedData,
  isKnownUnreadable = false,
}) {
  let parsedData = null; // A local version for this scope only
  let parseError = null;
  let sheetLayout = null;
  let bodyweightEntries = null;

  if (authStatus === "authenticated" && data?.values) {
    try {
      parsedData = parseData(data.values); // Will be sorted date ascending
      sheetLayout = getSheetLayout(parsedData);
      bodyweightEntries = getSheetBodyweightEntries(parsedData);
      gaEvent(GA_EVENT_TAGS.GSHEET_DATA_UPDATED); // Google Analytics: sheet data loaded successfully
    } catch (error) {
      // Parsing error
      parseError = error.message;

      // Don't sign out, and don't forget the sheet: return empty data and let
      // the caller set it aside. A sheet already set aside is parsed again on
      // every read, so only its first failure is logged and counted.
      if (!isKnownUnreadable) {
        console.error("Data parsing error:", error.message);
        console.error(
          `%c✗ Parse failed%c — sheet set aside, still linked, read again on refocus`,
          "color:#ef4444;font-weight:bold",
          "color:inherit",
        );
        gaEvent(GA_EVENT_TAGS.GSHEET_READ_REJECTED); // Google Analytics: sheet parse rejected
      }
    }
  }

  // The demo arrives with its PRs already marked, and the same array every
  // time, so switching into demo mode recomputes nothing downstream.
  if (dataSource === "demo")
    return {
      parsedData: demoParsedData,
      parseError,
      sheetLayout: null,
      bodyweightEntries: null,
    };

  // Authenticated users without a selected/valid sheet should not see demo data.
  if (!parsedData) parsedData = [];

  // As far as possible try to get components to do their own unique processing of parsedData
  // However if there are metrics commonly needed we can do it here just once to save CPU later

  // Before we set parsedData there are a few other global
  // state variables everything needs.
  parsedData = markHigherWeightAsHistoricalPRs(parsedData);

  return { parsedData, parseError, sheetLayout, bodyweightEntries };
}

// The lifter's unit, for a file that does not say its own: only once they
// chose one or their own data set it (see useAthleteBioData), never the lb
// default every new visitor starts with.
function readChosenUnitPreference() {
  try {
    const source = localStorage.getItem(LOCAL_STORAGE_KEYS.UNIT_PREFERENCE_SET);
    if (source !== "1" && source !== "data") return undefined;
    const isMetric = JSON.parse(
      localStorage.getItem(LOCAL_STORAGE_KEYS.CALC_IS_METRIC),
    );
    if (typeof isMetric !== "boolean") return undefined;
    return isMetric ? "kg" : "lb";
  } catch {
    return undefined;
  }
}
