/**
 * Configures Google OAuth, session token refresh, and founder-facing support
 * notifications for account lifecycle events.
 */

import NextAuth from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { Resend } from "resend";

import {
  handleSupportActivation,
  handleSupportSignIn,
} from "@/lib/founder/founder-support-outreach";
import { journeyId, journeyPrefix } from "@/lib/analytics/journey-schema";
import { kv } from "@/lib/kv";
import { shouldSendFounderNotification } from "@/lib/founder/founder-notifications";
import { isLeaderboardAdminEmail } from "@/lib/playlists/playlist-security";
import { mergeUserRecord, readUserRecord } from "@/lib/user-kv-keys";
import { linkPreviewToSignIn } from "@/lib/preview-funnel-store";
import { isPreviewVisitorId } from "@/lib/preview-funnel";
import { devLog } from "@/lib/processing-utils";
import { describeDaysAgo } from "@/lib/date-utils";

const scopes = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/drive.file",
];
const REQUIRED_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const SIGN_IN_ATTRIBUTION_COOKIE = "sj_signin_source";
const SIGN_IN_METRICS_PREFIX = "sj:metrics:signin:daily";

function getGrantedScopeSupportMeta(account) {
  const grantedScopeString =
    typeof account?.scope === "string" && account.scope.trim().length > 0
      ? account.scope.trim()
      : typeof account?.granted_scope === "string" &&
          account.granted_scope.trim().length > 0
        ? account.granted_scope.trim()
        : null;

  if (!grantedScopeString) {
    return {
      grantedScopesKnown: false,
      grantedScopes: null,
      hasRequiredDriveScope: null,
    };
  }

  const grantedScopes = grantedScopeString.split(/\s+/).filter(Boolean);
  return {
    grantedScopesKnown: true,
    grantedScopes,
    hasRequiredDriveScope: grantedScopes.includes(REQUIRED_DRIVE_SCOPE),
  };
}

function normalizeSourceSlug(value, fallback) {
  if (typeof value !== "string") return fallback;
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_/-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 80);
  return normalized || fallback;
}

function normalizeSourcePath(value, fallback = "/unknown") {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;

  try {
    const parsed = trimmed.startsWith("http")
      ? new URL(trimmed)
      : new URL(trimmed, "https://strengthjourneys.local");
    const pathname = parsed.pathname || fallback;
    return pathname.startsWith("/") ? pathname.slice(0, 120) : fallback;
  } catch {
    const pathOnly = trimmed.split("?")[0].split("#")[0];
    if (!pathOnly.startsWith("/")) return fallback;
    return pathOnly.slice(0, 120) || fallback;
  }
}

function parseSignInSourceCookie(rawValue) {
  if (typeof rawValue !== "string" || !rawValue.trim()) return null;

  try {
    const parsed = JSON.parse(decodeURIComponent(rawValue));
    return {
      cta: normalizeSourceSlug(parsed?.cta, "untagged"),
      page: normalizeSourcePath(parsed?.page),
      callbackUrl: normalizeSourcePath(parsed?.callbackUrl, "/"),
      source: normalizeSourceSlug(parsed?.source, "direct"),
      journeyId:
        typeof parsed?.journeyId === "string" &&
        journeyId.test(parsed.journeyId)
          ? parsed.journeyId
          : null,
      previewId: isPreviewVisitorId(parsed?.previewId)
        ? parsed.previewId
        : null,
    };
  } catch {
    let legacyValue = "untagged";
    try {
      legacyValue = decodeURIComponent(rawValue);
    } catch {
      legacyValue = rawValue;
    }
    return {
      cta: normalizeSourceSlug(legacyValue, "untagged"),
      page: "/unknown",
      callbackUrl: "/",
      source: "direct",
    };
  }
}

function getUtcDateKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

async function incrementSignInAttributionMetric(source) {
  if (!source?.page || !source?.cta) return;

  // Privacy boundary: this KV metric is intentionally aggregate-only. It stores
  // sanitized OAuth entry page + CTA + campaign source counts, never training
  // data, sheet IDs, full URLs, query strings, user agent details, or browsing
  // history. Nothing here is keyed to a person; the per-user record in
  // sj:user:* is untouched by this path.
  //
  // The campaign source is counted server-side because the client-side paths
  // that would otherwise answer "did this sign-in come from an ad" — GA4 and
  // the Reddit pixel — are both blockable, and the audiences most worth
  // measuring are the most likely to block them.
  //
  // Field shape gained a third segment on 2026-09-05. Keys are per-day, so
  // days before that carry "<page>|<cta>" and days after carry
  // "<page>|<cta>|<source>". Nothing in the app reads these back; they are
  // read by hand.
  const metricKey = `${SIGN_IN_METRICS_PREFIX}:${getUtcDateKey()}`;
  const field = `${source.page}|${source.cta}|${source.source || "direct"}`;
  try {
    await kv.hincrby(metricKey, field, 1);
  } catch (error) {
    console.error("[sign-in-attribution] KV metric increment failed:", error);
  }
}

/**
 * Takes a token, and returns a new token with updated
 * `accessToken` and `accessTokenExpires`. If an error occurs,
 * returns the old token and an error property
 */
async function refreshAccessToken(token) {
  devLog(`refreshAccessToken()...`);

  try {
    const url =
      "https://oauth2.googleapis.com/token?" +
      new URLSearchParams({
        clientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        grant_type: "refresh_token",
        refresh_token: token.refreshToken,
      });

    const response = await fetch(url, {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      method: "POST",
    });

    const refreshedTokens = await response.json();

    if (!response.ok) {
      throw refreshedTokens;
    }

    devLog(`... Google happily issued a refreshed token!`);

    return {
      ...token,
      accessToken: refreshedTokens.access_token,
      accessTokenExpires: Date.now() + refreshedTokens.expires_in * 1000, // Google will normally give us: {expires_in: 3599}
      refreshToken: refreshedTokens.refresh_token ?? token.refreshToken, // Fall back to old refresh token
    };
  } catch (error) {
    console.error("[next-auth] refreshAccessToken failed:", error);

    return {
      ...token,
      error: "RefreshAccessTokenError",
    };
  }
}

export const authOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    GoogleProvider({
      clientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      profile(profile) {
        return {
          id: profile.sub,
          name: profile.name,
          email: profile.email,
          image: profile.picture,
          firstName: profile.given_name || null,
          lastName: profile.family_name || null,
        };
      },
      authorization: {
        params: {
          scope: scopes.join(" "),
          prompt: "consent",
          access_type: "offline",
          response_type: "code",
        },
      },
    }),
  ],
  callbacks: {
    // NOTE: signIn is injected per-request in the default export below so the
    // callback can close over `req` and read cookies (e.g. sj_signin_source).
    // NextAuth v4 does not pass req into the signIn callback directly.
    async jwt({ token, user, account }) {
      // account && user will be active on first time log in only
      // See: https://next-auth.js.org/configuration/callbacks
      if (account && user) {
        devLog(`Next-auth JWT callback: Fresh login to Google detected...`);
        devLog(account);

        // Return the key JWT information that next-auth stores in an encrypted cookie
        return {
          accessToken: account.access_token,

          // Ok - Google servers seem not to give us expires_in field on first login.
          // So we are just going to calculate an expiry of 1 hour (or 58 minutes)
          // Note - Google API will return a weird and irrelevant "expires_at" field
          accessTokenExpires: Date.now() + 60 * 58 * 1000,

          refreshToken: account.refresh_token,
          user,
          // Whether Google's consent screen had the Drive box ticked. Null
          // when Google did not say. Lets the app ask for that one box again
          // without first failing a sheet request.
          hasDriveAccess:
            getGrantedScopeSupportMeta(account).hasRequiredDriveScope,
        };
      }

      // Return previous JWT token if the access token has not expired yet
      if (Date.now() < token.accessTokenExpires) {
        // devLog(`Not expired yet phew. I'll give you our secret JWT token`);
        return token;
      }

      // Access token has likely expired, try to update using our refresh token
      return refreshAccessToken(token);
    },

    async session({ session, token }) {
      // devLog(token);
      session.user = token.user;
      session.user.isLeaderboardAdmin = isLeaderboardAdminEmail(
        session.user?.email,
      );
      session.accessToken = token.accessToken;
      session.error = token.error;
      session.hasDriveAccess = token.hasDriveAccess ?? null;

      return session;
    },
  },
};

// Per-request wrapper so the signIn callback can read cookies off `req`
// (NextAuth v4 does not pass req into callbacks). The sign-in source cookie is
// only used as lightweight support metadata: it tells founder emails and KV
// counters which page/CTA started OAuth, without storing app usage history or
// any lifting/sheet contents.
export default async function auth(req, res) {
  return NextAuth(req, res, {
    ...authOptions,
    callbacks: {
      ...authOptions.callbacks,
      async signIn({ user, account }) {
        const signInSource = parseSignInSourceCookie(
          req?.cookies?.[SIGN_IN_ATTRIBUTION_COOKIE],
        );
        const grantedScopeMeta = getGrantedScopeSupportMeta(account);
        // Support metadata only. NextAuth turns anything thrown here into a
        // failed sign-in, so a KV outage would lock every lifter out.
        try {
          await persistSignInSupportMeta(
            user?.email,
            grantedScopeMeta,
            signInSource,
          );
        } catch (error) {
          console.error("[personal-support] sign-in metadata failed:", error);
        }
        await incrementSignInAttributionMetric(signInSource);
        const signInMeta = await getSignInSupportMeta(user?.email);
        await promptDeveloper("sign-in", user, {
          ...signInMeta,
          ...grantedScopeMeta,
          signInSourceCta: signInSource?.cta || null,
          signInSourcePage: signInSource?.page || null,
          signInCallbackUrl: signInSource?.callbackUrl || null,
        });
        return true;
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Prompts the developer to offer personal support to users at key moments
// (sign-in, activation, meaningful return activity). Failures are swallowed
// and never affect the caller.
// ---------------------------------------------------------------------------

function friendlyDate(isoString) {
  return new Date(isoString).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Whole days since a stored timestamp, counted from now, in words.
function daysAgo(isoString) {
  return describeDaysAgo(
    Math.floor(
      (Date.now() - new Date(isoString).getTime()) / (24 * 60 * 60 * 1000),
    ),
  );
}

const PROMPT_MESSAGES = {
  "sign-in": (name, email, timeStr, meta) => ({
    subject:
      meta.hasRequiredDriveScope === false
        ? `[SJ] Sign-in missing Drive scope — ${name}`
        : `[SJ] Sign-in — ${name}`,
    text: [
      `${name} (${email}) signed in at ${timeStr}.`,
      meta.signInSourcePage ? `Sign-in page: ${meta.signInSourcePage}` : null,
      meta.signInSourceCta ? `Sign-in CTA: ${meta.signInSourceCta}` : null,
      meta.signInCallbackUrl ? `Callback URL: ${meta.signInCallbackUrl}` : null,
      meta.hasRequiredDriveScope != null
        ? `Drive scope granted: ${meta.hasRequiredDriveScope ? "yes" : "no"}`
        : meta.grantedScopesKnown === false
          ? "Drive scope granted: unknown"
          : null,
      Array.isArray(meta.grantedScopes) && meta.grantedScopes.length > 0
        ? `Granted scopes: ${meta.grantedScopes.join(", ")}`
        : null,
      meta.kvLookupFailed ? `KV lookup failed: ${meta.kvLookupFailed}` : null,
      meta.hasKvRecord != null
        ? `KV record exists: ${meta.hasKvRecord ? "yes" : "no"}`
        : null,
      meta.firstSignInAt
        ? `First sign-in seen: ${friendlyDate(meta.firstSignInAt)}`
        : null,
      meta.lastSignInAt
        ? `Last sign-in seen: ${friendlyDate(meta.lastSignInAt)} (${daysAgo(meta.lastSignInAt)})`
        : null,
      meta.signInCount != null ? `Sign-in count: ${meta.signInCount}` : null,
      meta.firstSignInPage
        ? `First sign-in page: ${meta.firstSignInPage}`
        : null,
      meta.firstSignInCta ? `First sign-in CTA: ${meta.firstSignInCta}` : null,
      meta.firstSignInSource
        ? `Came from campaign: ${meta.firstSignInSource}`
        : null,
      meta.previewStartedAt
        ? `Saw their own data first: ${meta.previewSource || "preview"} on ${meta.previewPage || "an unknown page"}, ${daysAgo(meta.previewStartedAt)}`
        : null,
      meta.lastSignInPage ? `Last sign-in page: ${meta.lastSignInPage}` : null,
      meta.lastSignInCta ? `Last sign-in CTA: ${meta.lastSignInCta}` : null,
      meta.connectedAt
        ? `Connected at: ${friendlyDate(meta.connectedAt)}`
        : null,
      meta.lastSeenAt
        ? `Last seen: ${friendlyDate(meta.lastSeenAt)} (${daysAgo(meta.lastSeenAt)})`
        : null,
      meta.connectionMethod
        ? `Connection method: ${meta.connectionMethod}`
        : null,
      meta.provisioningMethod
        ? `Provisioning method: ${meta.provisioningMethod}`
        : null,
      meta.provisionedSheetId != null
        ? `Provisioned sheet ID exists: ${meta.provisionedSheetId ? "yes" : "no"}`
        : null,
      meta.activationPromptedAt
        ? `Activation prompt sent: ${friendlyDate(meta.activationPromptedAt)}`
        : null,
      meta.returnPromptedAt
        ? `Return prompt sent: ${friendlyDate(meta.returnPromptedAt)}`
        : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
  activated: (name, email, timeStr, meta) => ({
    subject: `[SJ] Activated — ${name}`,
    text: [
      `${name} (${email}) activated at ${timeStr}.`,
      meta.connectionMethod
        ? `Connection method: ${meta.connectionMethod}`
        : null,
      meta.provisioningMethod
        ? `Provisioning method: ${meta.provisioningMethod}`
        : null,
      meta.sheetName ? `Sheet: ${meta.sheetName}` : null,
      meta.rowCount != null ? `Rows: ${meta.rowCount}` : null,
      meta.firstSignInSource
        ? `Came from campaign: ${meta.firstSignInSource}`
        : null,
      `\nThey're set up and in the app. Worth a welcome message.`,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
  returning: (name, email, timeStr, meta) => ({
    subject: `[SJ] Returning user — ${name}`,
    text: [
      `${name} (${email}) returned and is active at ${timeStr}.`,
      meta.connectionMethod
        ? `Connection method: ${meta.connectionMethod}`
        : null,
      meta.rowCount != null ? `Rows: ${meta.rowCount}` : null,
      meta.lastActiveAt
        ? `Previous activity: ${friendlyDate(meta.lastActiveAt)} (${daysAgo(meta.lastActiveAt)})`
        : null,
      meta.connectedAt
        ? `Member since: ${friendlyDate(meta.connectedAt)}`
        : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
  reprovisioned: (name, email, timeStr, meta) => ({
    subject: `[SJ] Reprovisioned after missing sheet — ${name}`,
    text: [
      `${name} (${email}) was reprovisioned at ${timeStr}.`,
      `Their previously linked sheet is gone (deleted or trashed) — a fresh sheet was created so they can keep going.`,
      meta.connectionMethod
        ? `Connection method: ${meta.connectionMethod}`
        : null,
      meta.provisioningMethod
        ? `Provisioning method: ${meta.provisioningMethod}`
        : null,
      meta.sheetName ? `New sheet: ${meta.sheetName}` : null,
      meta.previousProvisionedSheetId != null
        ? `Previous sheet ID existed: ${meta.previousProvisionedSheetId ? "yes" : "no"}`
        : null,
      meta.previousSheetState
        ? `Previous sheet state: ${meta.previousSheetState}`
        : null,
      meta.previousSheetName
        ? `Previous sheet name: ${meta.previousSheetName}`
        : null,
      meta.previousSheetHttpStatus != null
        ? `Previous sheet check status: ${meta.previousSheetHttpStatus}`
        : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
  "first-time-provisioned": (name, email, timeStr, meta) => ({
    subject: `[SJ] First-time provisioned — ${name}`,
    text: [
      `${name} (${email}) was provisioned a fresh sheet at ${timeStr}.`,
      `This is their first sheet — KV had sign-in metadata only (no prior sheet), so a headers-only sheet was created.`,
      meta.provisioningMethod
        ? `Provisioning method: ${meta.provisioningMethod}`
        : null,
      meta.sheetName ? `New sheet: ${meta.sheetName}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
  "onboarding-success": (name, email, timeStr, meta) => ({
    subject: `[SJ] Onboarding success — ${name}`,
    text: [
      `${name} (${email}) completed onboarding at ${timeStr}.`,
      meta.intent ? `Intent: ${meta.intent}` : null,
      meta.resultAction ? `Result action: ${meta.resultAction}` : null,
      meta.reason ? `Reason: ${meta.reason}` : null,
      meta.connectionMethod
        ? `Connection method: ${meta.connectionMethod}`
        : null,
      meta.provisioningMethod
        ? `Provisioning method: ${meta.provisioningMethod}`
        : null,
      meta.ssid != null ? `Sheet ID exists: ${meta.ssid ? "yes" : "no"}` : null,
      meta.sheetName ? `Sheet: ${meta.sheetName}` : null,
      meta.hadLocalSheetBefore != null
        ? `Had local sheet before: ${meta.hadLocalSheetBefore ? "yes" : "no"}`
        : null,
      meta.durationMs != null ? `Flow duration: ${meta.durationMs}ms` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
  "onboarding-aborted": (name, email, timeStr, meta) => ({
    subject: `[SJ] Onboarding aborted — ${name}`,
    text: [
      `${name} (${email}) aborted onboarding at ${timeStr}.`,
      meta.intent ? `Intent: ${meta.intent}` : null,
      meta.state ? `State when closed: ${meta.state}` : null,
      meta.reason ? `Reason: ${meta.reason}` : null,
      meta.hadLocalSheetBefore != null
        ? `Had local sheet before: ${meta.hadLocalSheetBefore ? "yes" : "no"}`
        : null,
      meta.durationMs != null ? `Flow duration: ${meta.durationMs}ms` : null,
      meta.provisionError ? `Last error: ${meta.provisionError}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
  "onboarding-failed": (name, email, timeStr, meta) => ({
    subject: `[SJ] Onboarding failed — ${name}`,
    text: [
      `${name} (${email}) hit an onboarding failure at ${timeStr}.`,
      meta.intent ? `Intent: ${meta.intent}` : null,
      meta.state ? `State: ${meta.state}` : null,
      meta.reason ? `Reason: ${meta.reason}` : null,
      meta.hadLocalSheetBefore != null
        ? `Had local sheet before: ${meta.hadLocalSheetBefore ? "yes" : "no"}`
        : null,
      meta.durationMs != null ? `Flow duration: ${meta.durationMs}ms` : null,
      meta.provisionError ? `Error: ${meta.provisionError}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
  "import-merged": (name, email, timeStr, meta) => ({
    subject: `[SJ] ${meta.importRelationship || "Import merged"} — ${name}`,
    text: [
      `${name} (${email}) completed an import check at ${timeStr}.`,
      meta.importRelationship
        ? `Import relationship: ${meta.importRelationship}`
        : null,
      meta.formatName ? `Format: ${meta.formatName}` : null,
      meta.importOutcome ? `Outcome: ${meta.importOutcome}` : null,
      meta.entryCount != null
        ? `File entries compared: ${meta.entryCount}`
        : null,
      meta.insertedRows != null
        ? `New rows merged: ${meta.insertedRows}`
        : null,
      meta.skippedCount != null
        ? `Existing sets skipped: ${meta.skippedCount}`
        : null,
      meta.conflictCount != null
        ? `Changed sets left for review: ${meta.conflictCount}`
        : null,
      meta.dateCount != null ? `Imported dates: ${meta.dateCount}` : null,
      meta.previousImportAt
        ? `Previous check from this source: ${meta.previousImportAt}`
        : null,
      meta.previousWorkoutDate
        ? `Previous source freshness: ${meta.previousWorkoutDate}`
        : null,
      meta.latestWorkoutDate
        ? `Latest source workout: ${meta.latestWorkoutDate}`
        : null,
      meta.sourceImportCount != null
        ? `Successful imports from this source: ${meta.sourceImportCount}`
        : null,
      meta.totalImportCount != null
        ? `Successful imports across all sources: ${meta.totalImportCount}`
        : null,
      meta.sourceCount != null
        ? `Different sources observed: ${meta.sourceCount}`
        : null,
      meta.cadence ? `Observed rhythm: ${meta.cadence}` : null,
      meta.liftTypeCount != null ? `Lift types: ${meta.liftTypeCount}` : null,
      meta.bigFourEntryCount != null
        ? `Big Four entries: ${meta.bigFourEntryCount}`
        : null,
      meta.bigFourLiftCount != null
        ? `Big Four lift types present: ${meta.bigFourLiftCount}`
        : null,
      meta.unitSystem ? `Units: ${meta.unitSystem}` : null,
      meta.dateRange ? `Date range: ${meta.dateRange}` : null,
      meta.topLiftTypes ? `Top lifts: ${meta.topLiftTypes}` : null,
      meta.durationMs != null ? `Merge duration: ${meta.durationMs}ms` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }),
};

function getOAuthNameLines(user) {
  const firstName =
    typeof user?.firstName === "string" ? user.firstName.trim() : "";
  const lastName =
    typeof user?.lastName === "string" ? user.lastName.trim() : "";

  if (!firstName && !lastName) return [];

  return [
    firstName ? `OAuth first name: ${firstName}` : null,
    lastName ? `OAuth last name: ${lastName}` : null,
  ].filter(Boolean);
}

async function getSignInSupportMeta(email) {
  if (!email) return {};

  try {
    const { record } = await readUserRecord(email);

    return {
      hasKvRecord: Object.keys(record).length > 0,
      connectedAt: record?.connectedAt || null,
      lastSeenAt: record?.lastSeenAt || null,
      connectionMethod: record?.connectionMethod || null,
      provisioningMethod: record?.provisioningMethod || null,
      provisionedSheetId: record?.provisionedSheetId || null,
      activationPromptedAt: record?.activationPromptedAt || null,
      returnPromptedAt: record?.returnPromptedAt || null,
      firstSignInAt: record?.firstSignInAt || null,
      lastSignInAt: record?.lastSignInAt || null,
      signInCount:
        typeof record?.signInCount === "number" ? record.signInCount : null,
      firstSignInPage: record?.firstSignInPage || null,
      firstSignInCta: record?.firstSignInCta || null,
      lastSignInPage: record?.lastSignInPage || null,
      lastSignInCta: record?.lastSignInCta || null,
      firstSignInSource: record?.firstSignInSource || null,
      previewStartedAt: record?.previewStartedAt || null,
      previewSource: record?.previewSource || null,
      previewPage: record?.previewPage || null,
    };
  } catch (error) {
    return {
      kvLookupFailed: error?.message || "unknown KV error",
    };
  }
}

async function persistSignInSupportMeta(email, grantedScopeMeta, signInSource) {
  if (!email) return;

  const { record: existingRecord, writeKey } = await readUserRecord(email);
  if (!writeKey) return;

  const nowIso = new Date().toISOString();
  // Any pre-existing per-user KV metadata means this person was already known
  // before the automated outreach flow saw them. Only a genuinely empty record
  // is eligible, so older users cannot receive a retroactive founder email even
  // when their record lacks newer sign-in or activation fields.
  const looksNew = Object.keys(existingRecord).length === 0;
  // A separate receipt survives a closed tab. Never put the journey on the user.
  if (signInSource?.journeyId) {
    try {
      await kv.set(
        `${journeyPrefix()}:oauth:${signInSource.journeyId}`,
        {
          schemaVersion: 2,
          googleCallbackAtUtc: nowIso,
          isFirstRecordedSignIn: !existingRecord.firstSignInAt,
          requiredDriveScopeGranted:
            grantedScopeMeta?.hasRequiredDriveScope ?? null,
          isInternalAccount: /schuller/i.test(email),
        },
        { ex: 2592000, nx: true },
      );
    } catch {
      /* Optional measurement cannot prevent sign-in. */
    }
  }

  // The pre-sign-in funnel: if this athlete saw their own data before signing
  // in, keep when and where that began (see lib/preview-funnel-store.js). The
  // first preview only; never a history of them.
  let preview = null;
  if (signInSource?.previewId && !existingRecord.previewStartedAt) {
    try {
      preview = await linkPreviewToSignIn(signInSource.previewId, {
        driveGranted: grantedScopeMeta?.hasRequiredDriveScope ?? null,
      });
    } catch (error) {
      console.error("Preview funnel link failed:", error);
    }
  }

  await mergeUserRecord(writeKey, (base) => {
    // `base` is whatever is in KV right now, which may include delayed-email
    // fields a concurrent activation just wrote. Fields authored below win.
    const currentCount =
      typeof base.signInCount === "number" && Number.isFinite(base.signInCount)
        ? base.signInCount
        : 0;

    const authored = {
      firstSignInAt: base.firstSignInAt || nowIso,
      lastSignInAt: nowIso,
      signInCount: currentCount + 1,
    };

    // Re-check emptiness against the fresh read too, so a record created
    // between the two reads still blocks eligibility. Fails closed.
    if (looksNew && Object.keys(base).length === 0) {
      authored.supportOutreachEligibleAt = nowIso;
    }

    // Privacy boundary: per-user KV keeps only first/last OAuth entry metadata
    // so support emails have context. It must not become a clickstream,
    // browsing profile, or storage for training data / Google Sheet contents.
    if (signInSource?.page) {
      authored.firstSignInPage = base.firstSignInPage || signInSource.page;
      authored.lastSignInPage = signInSource.page;
    }
    if (signInSource?.cta) {
      authored.firstSignInCta = base.firstSignInCta || signInSource.cta;
      authored.lastSignInCta = signInSource.cta;
    }
    // First touch only, unlike the page/cta pairs above. Acquisition is by
    // definition the campaign that first brought someone here, and a
    // lastSignInSource would be "direct" for almost everyone on almost every
    // return, so it would cost a field per person to say nothing.
    if (signInSource?.source && signInSource.source !== "direct") {
      authored.firstSignInSource =
        base.firstSignInSource || signInSource.source;
    }

    if (preview && !base.previewStartedAt) {
      Object.assign(authored, preview);
    }

    if (grantedScopeMeta.grantedScopesKnown) {
      authored.lastGrantedScopes = grantedScopeMeta.grantedScopes || [];
    }
    if (grantedScopeMeta.hasRequiredDriveScope != null) {
      authored.lastRequiredDriveScopeGranted =
        grantedScopeMeta.hasRequiredDriveScope;
    }
    if (grantedScopeMeta.hasRequiredDriveScope === false) {
      authored.firstMissingDriveScopeAt =
        base.firstMissingDriveScopeAt || nowIso;
      authored.lastMissingDriveScopeAt = nowIso;
    }
    if (
      grantedScopeMeta.hasRequiredDriveScope === true &&
      base.firstMissingDriveScopeAt &&
      !base.driveScopeRecoveredAt
    ) {
      authored.driveScopeRecoveredAt = nowIso;
    }

    return { ...base, ...authored };
  });
}

export async function promptDeveloper(event, user, meta = {}) {
  try {
    if (event === "sign-in") {
      await handleSupportSignIn(user, meta);
      if (meta.hasRequiredDriveScope === true) {
        await handleSupportActivation(user, {
          requirePriorMissingScope: true,
        });
      }
      return;
    }
    if (
      ["activated", "first-time-provisioned", "onboarding-success"].includes(
        event,
      )
    ) {
      await handleSupportActivation(user);
      return;
    }

    const apiKey = process.env.RESEND_API_KEY;
    const to = process.env.FEEDBACK_EMAIL_TO;
    if (!apiKey || !to || !user?.email) return;
    if (process.env.NEXT_PUBLIC_STRENGTH_JOURNEYS_ENV === "development") return;
    if (!shouldSendFounderNotification(event)) return;

    const name = user.name || user.email;
    const timeStr =
      new Date().toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "UTC",
      }) + " UTC";

    const builder = PROMPT_MESSAGES[event];
    if (!builder) return;

    const { subject, text } = builder(name, user.email, timeStr, meta);
    const identityLines = getOAuthNameLines(user);
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from: "Strength Journeys <feedback@updates.strengthjourneys.xyz>",
      to,
      subject,
      text: [...identityLines, identityLines.length > 0 ? "" : null, text]
        .filter((line) => line != null)
        .join("\n"),
    });
  } catch (err) {
    console.error(`[personal-support] promptDeveloper(${event}) failed:`, err);
  }
}
