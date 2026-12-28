import { devLog } from "@/lib/processing-utils";
import { issueOnboardingFlowToken } from "@/lib/analytics/onboarding-flow-events";
import { classifySheetFlowError } from "@/lib/sheet/sheet-flow-errors";
import {
  buildSheetName,
  classifyLifecycle,
  createBootstrapSheet,
  createDebug,
  discoverValidCandidates,
  getExistingRecord,
  getNameTokens,
  hasSheetHistory,
  inspectProvisionedSheet,
  markActivationPrompted,
  maybePromptActivation,
  persistLinkedSheet,
  requireSheetFlowContext,
  respondChooseSheet,
  respondCreateNewUserSheet,
  respondLinkExisting,
  respondRecoverReturningUser,
  scoreAndSortCandidates,
  withDebug,
} from "@/lib/sheet/sheet-flow";
import { promptDeveloper } from "@/pages/api/auth/[...nextauth]";

// POST /api/sheet/resolve
//
// Entry point for the sheet connection flow. Classifies the user's lifecycle
// state, then decides what happens next — auto-link a known sheet, prompt the
// user to choose from candidates, or kick off new-sheet creation.
//
// Called by the sheet-setup dialog on open. The response tells the client which
// UI state to show (picker, creation, recovery) and optionally provides a ranked
// list of candidate sheets or a directly linked sheet.
//
// Intents (req.body.intent):
//   bootstrap    — first-time setup or returning user without a linked sheet.
//   recovery     — the linked sheet stopped loading, or the user asked to
//                  recover a previous sheet.
//   switch_sheet — user wants to connect a different sheet. Always shows picker.
//
// bootstrap and recovery link without asking when the answer is not in doubt:
// Drive holds exactly one lifting log, or it holds several and one of them is
// the sheet this lifter linked last (see "Last linked sheet" below).
//
// Body: {
//   intent: "bootstrap" | "recovery" | "switch_sheet",
//   hadLocalSheetBefore?: boolean, // this browser held a linked sheet
//   skipAutoLinkSsid?: string,     // a sheet that must not be linked unasked
//   createIfNone?: boolean,        // false: say no_sheet where a new sheet
//                                  // would be made, for a client about to make
//                                  // one that holds an import
// }
//
// Returns one of (the sheet's fields sit beside `action`, see sheet-flow.js):
//   { action: "link_existing", reason, ssid, name, ... }
//       linked without asking. reason: drive_single | legacy_drive_relink |
//       last_linked
//   { action: "create_new_user_sheet", reason, ssid, name, ... }
//       a new sheet was made. reason: true_new_user |
//       reprovision_after_missing_sheet
//   { action: "choose_sheet", intent, candidates, recommendedId }
//       show the picker
//   { action: "no_sheet" }
//       nothing to link, and the client asked to make the new sheet itself
//   { action: "recover_returning_user", reason: "no_match" }
//       a returning lifter and nothing to link; the client offers a retry and
//       the Drive picker
//
// The decision, in the order the code takes it:
//   switch_sheet                        -> choose_sheet, always
//   one lifting log in Drive            -> link_existing
//   several, one of them linked last    -> link_existing (last_linked)
//   several otherwise                   -> choose_sheet
//   none, bootstrap, a true new user    -> create_new_user_sheet
//   none, and the sheet they had is     -> create_new_user_sheet
//     gone from Drive or was unlinked
//   none otherwise                      -> recover_returning_user
//
// ─── Lifecycle policy ───────────────────────────────────────────────────────
//
// Lifecycle policy:
// - KV is a lifecycle hint, not the sole proof of whether a user is new.
// - Some legacy users predate KV. If localStorage previously existed or Drive
//   scan finds plausible lifting sheets, treat them as returning/recoverable.
// - True new users are users with no *sheet* history and no recovery evidence.
//   A bare KV record does not count: sign-in telemetry is written before this
//   flow runs, so every user has one by the time they get here.
// - Automatic provisioning is reserved for true new users only.
// - Returning users with no recoverable sheet normally go to recovery UI.
//   Exception: bootstrap can reprovision when the previously provisioned sheet
//   is explicitly confirmed missing/trashed.
// - switch_sheet is a separate user-directed flow. Ranking is allowed, but
//   auto-linking is not. This matters for cases like a coach with access to
//   multiple client sheets.
// - Last linked sheet: KV remembers the sheet a lifter linked most recently
//   (`provisionedSheetId`, written on every link and removed when they
//   disconnect). When Drive offers several lifting logs and that sheet is one
//   of them, it is linked without the picker. That is what carries a lifter's
//   own choice to a new device or browser, and what spares a lifter with
//   several logs from choosing again each time the browser forgets. The
//   client names a sheet in `skipAutoLinkSsid` when that sheet has just
//   failed to load twice running, so a sheet that cannot be read is never
//   linked in a loop.
// - Founder notifications:
//   1. sign-in notifications may happen on any sign-in
//   2. activation notifications happen once when a true new user first
//      completes bootstrap with a working linked sheet

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const base = await requireSheetFlowContext(req, res);
  if (!base) return;

  const intent = ["bootstrap", "recovery", "switch_sheet"].includes(
    req.body?.intent,
  )
    ? req.body.intent
    : "bootstrap";
  const hadLocalSheetBefore = Boolean(req.body?.hadLocalSheetBefore);
  const skipAutoLinkSsid =
    typeof req.body?.skipAutoLinkSsid === "string"
      ? req.body.skipAutoLinkSsid
      : null;
  const createIfNone = req.body?.createIfNone !== false;
  const debug = createDebug(intent, "discover");
  const sheetName = buildSheetName(base.session.user.name);
  let onboardingFlowToken = null;

  try {
    debug.path.push("resolve:start");

    // The KV record, the flow token and the Drive scan do not feed each other,
    // so they cost one round trip between them rather than three in a row.
    const [recordResult, tokenResult, candidatesResult] =
      await Promise.allSettled([
        getExistingRecord(base.kvKey),
        issueOnboardingFlowToken({
          email: base.session.user.email,
          intent,
        }),
        discoverValidCandidates(base.headers, debug),
      ]);

    // A missing flow token only costs us founder telemetry, so it stays
    // non-fatal exactly as it was when it had its own try/catch.
    if (tokenResult.status === "fulfilled") {
      onboardingFlowToken = tokenResult.value;
    } else {
      console.error(
        "[sheet/resolve] onboarding flow token issue failed:",
        tokenResult.reason,
      );
    }

    if (recordResult.status === "rejected") throw recordResult.reason;
    if (candidatesResult.status === "rejected") throw candidatesResult.reason;

    const existingRecord = recordResult.value || {};
    const validCandidates = candidatesResult.value;

    devLog("[sheet/resolve] resolve:start", {
      intent,
      hadLocalSheetBefore,
      hasKvRecord: Boolean(Object.keys(existingRecord || {}).length),
    });
    const rankedCandidates = scoreAndSortCandidates(
      validCandidates,
      getNameTokens(base.session.user.name),
      debug,
    );
    const lifecycle = classifyLifecycle({
      existingRecord,
      hadLocalSheetBefore,
      validCandidates: rankedCandidates,
    });
    debug.lifecycle = lifecycle;
    devLog("[sheet/resolve] lifecycle classification", lifecycle);

    if (intent === "switch_sheet") {
      debug.path.push("resolve:choose_sheet:switch");
      devLog("[sheet/resolve] resolve:action choose_sheet", {
        intent,
        candidateCount: rankedCandidates.length,
      });
      return respondChooseSheet(res, {
        intent,
        candidates: rankedCandidates,
        recommendedId: rankedCandidates[0]?.id || null,
        debug,
        onboardingFlowToken,
      });
    }

    if (rankedCandidates.length === 1) {
      const candidate = rankedCandidates[0];
      const reason =
        lifecycle.hasKvRecord || intent === "recovery"
          ? "drive_single"
          : "legacy_drive_relink";
      debug.path.push(`resolve:single_candidate:${reason}`);
      devLog("[sheet/resolve] resolve:action link_existing", {
        intent,
        reason,
        ssid: candidate.id,
        name: candidate.name,
      });
      await persistLinkedSheet({
        kvKey: base.kvKey,
        existingRecord,
        nowIso: new Date().toISOString(),
        metadata: candidate,
        connectionMethod: reason,
        provisioningMethod: "drive_scan",
      });
      return respondLinkExisting(res, candidate, {
        reason,
        debug,
        onboardingFlowToken,
      });
    }

    if (rankedCandidates.length > 1) {
      // Being a candidate means Drive lists the sheet and its header row was
      // read a moment ago, so it is there and it is a lifting log. The KV
      // record already points at it; there is nothing to write.
      const lastLinkedId = existingRecord?.provisionedSheetId || null;
      const lastLinked =
        lastLinkedId && lastLinkedId !== skipAutoLinkSsid
          ? rankedCandidates.find((candidate) => candidate.id === lastLinkedId)
          : null;
      if (lastLinked) {
        debug.path.push("resolve:multiple_candidates:last_linked");
        devLog("[sheet/resolve] resolve:action link_existing", {
          intent,
          reason: "last_linked",
          ssid: lastLinked.id,
          name: lastLinked.name,
          candidateCount: rankedCandidates.length,
        });
        return respondLinkExisting(res, lastLinked, {
          reason: "last_linked",
          debug,
          onboardingFlowToken,
        });
      }

      debug.path.push("resolve:choose_sheet:multiple");
      devLog("[sheet/resolve] resolve:action choose_sheet", {
        intent,
        candidateCount: rankedCandidates.length,
      });
      // "recovery" is what the picker's wording keys on for a lifter who is
      // not switching, whichever intent brought them here.
      return respondChooseSheet(res, {
        intent: "recovery",
        candidates: rankedCandidates,
        recommendedId: rankedCandidates[0]?.id || null,
        debug,
        onboardingFlowToken,
      });
    }

    const respondNoSheet = () => {
      debug.path.push("resolve:no_sheet");
      return res.status(200).json(
        withDebug(
          {
            action: "no_sheet",
            ...(onboardingFlowToken ? { onboardingFlowToken } : {}),
          },
          debug,
        ),
      );
    };

    if (intent === "bootstrap" && lifecycle.isTrueNewUser) {
      if (!createIfNone) return respondNoSheet();
      debug.path.push("resolve:true_new_user:create_bootstrap");
      devLog("[sheet/resolve] resolve:action create_new_user_sheet", {
        sheetName,
      });
      const nowIso = new Date().toISOString();
      const created = await createBootstrapSheet(sheetName, base.headers);
      await persistLinkedSheet({
        kvKey: base.kvKey,
        existingRecord,
        nowIso,
        metadata: created,
        connectionMethod: "auto_provision",
        provisioningMethod: "bootstrap_sheet_headers",
      });
      const prompted = await maybePromptActivation({
        existingRecord,
        session: base.session,
        meta: {
          connectionMethod: "auto_provision",
          provisioningMethod: "bootstrap_sheet_headers",
          sheetName: created.name || sheetName,
        },
      });
      if (prompted) {
        await markActivationPrompted({
          kvKey: base.kvKey,
          existingRecord: {
            ...existingRecord,
            connectedAt: nowIso,
            connectionMethod: "auto_provision",
            provisionedSheetId: created.id,
            provisioningMethod: "bootstrap_sheet_headers",
            lastSeenAt: nowIso,
          },
          nowIso,
        });
      }
      devLog("[sheet/resolve] founder activation after bootstrap headers", {
        prompted,
      });
      return respondCreateNewUserSheet(res, created, debug, {
        onboardingFlowToken,
      });
    }

    // No candidates from here on: every other count has returned above.
    if (lifecycle.hasKvRecord) {
      const previousProvisionedSheetId =
        existingRecord?.provisionedSheetId || null;
      const priorSheetCheck = await inspectProvisionedSheet(
        previousProvisionedSheetId,
        base.headers,
      );
      debug.priorProvisionedSheet = priorSheetCheck;
      devLog("[sheet/resolve] prior provisioned sheet check", {
        ssid: previousProvisionedSheetId,
        state: priorSheetCheck.state,
        httpStatus: priorSheetCheck.httpStatus,
      });

      if (
        ["missing", "trashed"].includes(priorSheetCheck.state) ||
        (priorSheetCheck.state === "unknown" && !previousProvisionedSheetId)
      ) {
        if (!createIfNone) return respondNoSheet();
        debug.path.push("resolve:returning_missing_sheet:reprovision");
        devLog("[sheet/resolve] resolve:action reprovision_missing_sheet", {
          previousProvisionedSheetId,
          previousSheetState: priorSheetCheck.state,
          sheetName,
        });
        const nowIso = new Date().toISOString();
        // Reached with no Drive candidates and nothing to restore, which covers
        // two very different people: someone whose log was deleted, and someone
        // who has never had one. Only the first should hear the word "restore",
        // so the evidence check drives the label, the telemetry, and the UI.
        const hadPriorSheetEvidence = hasSheetHistory(existingRecord);
        const connectionMethod = hadPriorSheetEvidence
          ? "reprovision_after_missing_sheet"
          : "auto_provision";
        const clientReason = hadPriorSheetEvidence
          ? "reprovision_after_missing_sheet"
          : "true_new_user";
        const created = await createBootstrapSheet(sheetName, base.headers);
        await persistLinkedSheet({
          kvKey: base.kvKey,
          existingRecord,
          nowIso,
          metadata: created,
          connectionMethod,
          provisioningMethod: "bootstrap_sheet_headers",
        });
        await promptDeveloper(
          hadPriorSheetEvidence ? "reprovisioned" : "first-time-provisioned",
          base.session.user,
          {
            connectionMethod,
            provisioningMethod: "bootstrap_sheet_headers",
            sheetName: created.name || sheetName,
            previousProvisionedSheetId,
            previousSheetState: priorSheetCheck.state,
            previousSheetName: priorSheetCheck.metadata?.name || null,
            previousSheetHttpStatus: priorSheetCheck.httpStatus,
          },
        );
        return respondCreateNewUserSheet(res, created, debug, {
          reason: clientReason,
          onboardingFlowToken,
        });
      }
    }

    debug.path.push("resolve:recover_returning_user");
    devLog("[sheet/resolve] resolve:action recover_returning_user", {
      intent,
      hadLocalSheetBefore,
    });
    return respondRecoverReturningUser(res, debug, { onboardingFlowToken });
  } catch (error) {
    console.error("[sheet/resolve] resolve failed:", error);
    const classifiedError = classifySheetFlowError(error);
    res.status(classifiedError.httpStatus).json({
      error: classifiedError.userMessage || "Sheet flow resolution failed",
      ...(classifiedError.code ? { errorCode: classifiedError.code } : {}),
      ...(onboardingFlowToken ? { onboardingFlowToken } : {}),
    });
  }
}
