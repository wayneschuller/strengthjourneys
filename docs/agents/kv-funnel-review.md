# KV User Funnel Analysis Task

Read this when the user asks for a KV funnel or retention review. Moved out of
AGENTS.md so it only loads when needed.

When the user asks to review KV user metadata, onboarding success, returning
users, manual email/support notes, or acquisition funnel quality, treat the work
as a product-analysis task, not just a stats dump.

Goal: determine which acquisition surfaces bring real lifters to activation,
real data usage, repeat visits, feedback, and eventual support/donation signals.
The useful question is not which CTA got sign-ins, but which CTA/source produced
activated lifters who saw value and came back.

Use read-only KV access. Do not write KV, delete keys, or store exported user
metadata in the repo. Keep the existing privacy boundary: report aggregates and
masked examples unless the user explicitly asks for identifiable support context.

Core KV sources and fields:

- User records: `sj:user:<email>`
- Daily aggregate sign-in attribution:
  `sj:metrics:signin:daily:<YYYY-MM-DD>`, keyed by `<page>|<cta>`
- Useful per-user fields include `firstSignInAt`, `lastSignInAt`,
  `signInCount`, `firstSignInPage`, `firstSignInCta`, `lastSignInPage`,
  `lastSignInCta`, `lastRequiredDriveScopeGranted`, `connectedAt`,
  `activationPromptedAt`, `connectionMethod`, `provisioningMethod`,
  `lastSeenAt`, `lastSheetReadAt`, `sheetReadDays`, `sheetWriteDays`,
  `returnPromptedAt`, and `provisionedSheetId`
- `aiSharing` holds the athlete's AI sharing switches so their other devices
  follow. It is a preference: use it to run the feature, not to profile anyone

Recommended funnel definitions:

- Sign-in: `firstSignInAt` or daily attribution metric
- Scope success: `lastRequiredDriveScopeGranted === true`
- Scope failure: signed in with `lastRequiredDriveScopeGranted === false` and
  no activation
- Activation: `connectedAt` and/or `provisionedSheetId` present
- Real app usage: successful sheet reads via `lastSheetReadAt` or
  `sheetReadDays`
- Logging: sets added through the app, per UTC day, in `sheetWriteDays`
  (`{ "YYYY-MM-DD": rows }`, written by `src/pages/api/sheet/insert-row.js`).
  Data begins 2026-10-11; a lifter with no field before then is unmeasured,
  not a non-logger. Imports are counted separately in `importProfile`, and
  rows typed straight into the sheet are invisible here
- Returning user: an existing activated user with `lastSeenAt` or
  `lastSheetReadAt` in the review window, plus stronger evidence from
  multi-day `sheetReadDays`, `returnPromptedAt`, manual replies, support
  exchanges, or donations

For each review:

1. Define the exact date window in UTC and, if relevant, translate it into
   the user's local-date context.
2. Exclude likely internal/test/admin accounts from public-user conclusions and
   state that exclusion.
3. Segment the funnel by `firstSignInPage|firstSignInCta` and compare against
   daily aggregate attribution keys.
4. Cross-check against any manual notes, email/support PDFs, Gmail searches, or
   donation notes the user provides. Manual qualitative evidence should explain
   the reasons behind the KV counts.
5. Verify current code before recommending funnel changes. In particular, do
   not suggest adding Drive-scope education, scope repair, import-first preview,
   stalled-user founder outreach, or CTA metadata tracking without first
   checking whether those paths already exist.
6. Separate conclusions into:
   - what the data says now
   - what is too early to call
   - which product/acquisition experiments are worth trying next
   - what instrumentation gap, if any, blocks a better read

Prefer a concise output table:

`source -> sign-ins -> scope granted -> activated -> sheet-read users -> repeat/return evidence -> qualitative notes -> recommended action`

### Same-session acquisition

Run `node scripts/session-journey-stats.mjs --days 14 --source google` with
`KV_REST_API_URL` and `KV_REST_API_READ_ONLY_TOKEN` in the environment or
root .env. Omit the source for all referrals. Filter further with
`--landing /how-strong-am-i --device mobile`. Use `--dev` to read preview
and development records, `--example` for an offline example, or
`--daily --days 90` for unsegmented UTC landing-day milestone totals.
Run `node scripts/validate-session-journey.mjs` for offline regression checks.

- One random ID per tab visit, up to 30 minutes between recorded milestones,
  one day maximum. A browser can contribute multiple sessions. Browser
  storage restrictions, blocked requests and opt-outs reduce coverage.
- A Google referral is inferred from referrer and paid markers. Traffic with
  no referrer is grouped with direct visits. Device means viewport width.
- Use first-page and source filters before interpreting the percentage point
  differences. Compare sessions with and without an action. Treat differences
  as hypotheses. Longer visits have more chances to do almost anything.
- Repeated changes on a page count once per control category. Pages, retries
  and conversion attempts retain order. The limit is 160 events. A visible
  invitation means at least half in the viewport for a second. Fast taps can
  register without an impression. Demo means a demo-backed page opened.
- File import means a parsed preview. Typed previews count separately. Guide
  pages indicate source intent. A failed file with no guide has unknown source.
  Direct sign-in means no prior file import, including typed previews.
- A Google callback receipt records first sign-in status and Drive permission
  apart from the user record. Browser return time is measured separately.
  Receipt-matched owner sessions are excluded. Daily counters include all
  sessions and count browser events only. A linked sheet can be pre-existing.
- Session and OAuth records expire in 30 days. Daily counts expire in one year.
  The report includes ongoing visits. For stable comparisons avoid reading the
  latest partial day as a final conversion rate. No backfill is available.

#### Ranking, results and saving

- `rank_lifts_cta_clicked` means a Rank My Lifts attempt. Check
  `rank_lifts_validation_failed` for rejected entries. A typed preview can also
  come from saving calculator values without using the ranking form.
- For older sessions, interpret `save_cta_visible` and `save_cta_clicked`
  with `ctaPlacement=quick_entry` as ranking. The reader does this for both
  schema versions. Historical daily hashes have no placement and cannot be
  split reliably. No stored history was rewritten.
- The ranking headline, percentile chart after a lift edit and personalised
  1000lb verdict each use the same half-visible, one-second rule as invitations.
  These are viewport observations, not proof someone read a result. A restored
  preview can show a result without a preview creation event in this session.
- The subsequent milestones table counts each session once per row and column
  after the first matching event. Rows overlap. A 1000lb Continue with Google
  tap can initiate both saving and sign-in. A sign-in invitation already seen
  at the same placement on that page may not fire again. Browser returns exclude
  callback-only sign-ins. A Drive primer dismissal can be followed by a retry.
- No lift values, rankings or invalid input text belong in these events.

### Raw KV dictionary for session journeys

Start here when reading raw records. The full event dictionary lives in
`src/lib/analytics/journey-schema.js`. Each left-hand code is the browser and
legacy KV name. The right-hand name is the permanent stored event and daily
counter. Serialization and backwards-compatible reads live in
`src/lib/analytics/journey-storage.js`. Use read-only credentials.

Keys start with `sj:journey:prod:` for production or `sj:journey:dev:` for
development and preview. The following suffixes share that prefix.

| Key suffix                              | Redis type | Meaning |
| --------------------------------------- | ---------- | ------- |
| `sessionStartMs:<sessionId>` | Integer | Pinned Unix start in milliseconds, retained 30 days. Exclude from counts. |
| `session:YYYY-MM-DD:<sessionId>` | JSON string | Ordered visit, keyed by UTC start date. Read with GET. |
| `oauth:<sessionId>` | JSON string | First Google sign-in callback recorded for that visit. Join by the random session ID only. |
| `daily:YYYY-MM-DD` | Hash | Distinct sessions reaching each event on the UTC start-date cohort. Read with HGETALL. |
| `limit:<hash>` | Integer | Temporary request throttle. Exclude from analysis. |

Example of a shortened synthetic session record

```json
{
  "schemaVersion": 2,
  "sessionId": "00000000-0000-4000-8000-000000000001",
  "sessionStartedAtUtc": "2026-12-12T23:59:58.000Z",
  "landingPath": "/import/hevy",
  "acquisitionChannel": "google",
  "viewportCategory": "mobile",
  "events": [
    { "name": "page_viewed", "pagePath": "/import/hevy", "elapsedMs": 0 },
    { "name": "import_source_guide_viewed", "pagePath": "/import/hevy", "elapsedMs": 1, "importGuideSource": "hevy" },
    { "name": "import_file_preview_created", "pagePath": "/import/hevy", "elapsedMs": 12000, "detectedImportSource": "strong" }
  ]
}
```

- Array order resolves tied timestamps. Add `elapsedMs` to the session's
  `sessionStartedAtUtc` for approximate event time. The example belongs to
  December 12 even though the file was parsed on December 13.
  New visits use first server receipt minus the latest elapsed time in that
  batch. Batching and network delays can shift this estimate slightly. Redis
  pins it across later batches. Older visits retain their browser start time.
  The API tolerates up to 24 hours of skew at the latest event.
- `acquisitionChannel` uses paid markers, shared result markers, then
  referrer categories. `google` means an inferred Google referral.
  `google_sign_in_started` means leaving for OAuth. `direct` means missing
  referrer. A direct sign-in in the report is a separate concept.
  `viewportCategory` uses initial CSS width below 640 for mobile, 640–1023
  for tablet and 1024 or more for desktop.
- `ctaPlacement` is a button or link tag. `importGuideSource` tells which
  guide opened. Use `detectedImportSource` for the successfully parsed file.
  File and typed previews are in-browser outcomes. Neither proves a sheet write.
- `page_viewed` counts one session in the daily hash even after ten page
  visits. Divide other fields by it for session reach. Fields overlap.
  Missing fields before instrumentation began are unmeasured.
- The version 2 OAuth receipt contains the server time `googleCallbackAtUtc`,
  `isFirstRecordedSignIn` (no previous first sign-in timestamp),
  `requiredDriveScopeGranted` (true, false or null for unknown) and
  `isInternalAccount` (owner heuristic). A missing receipt can mean cookie
  expiry or measurement loss. `authenticated_browser_returned` records the
  authenticated browser separately. `sheet_read_succeeded` requires a parsed
  sheet read. None of these proves that someone logged a workout.

#### Compatibility

Records without `schemaVersion` are version 1. Session fields were `id`,
`start` (Unix milliseconds), `source`, `device` and `events`. Each event had
`name`, `page`, `ms` (elapsed) and `detail` (placement or source). OAuth used
`newAccount`, `drive` and `internal`. No callback timestamp was stored.
A rollout day can contain both counter names. Sum each legacy field and its
canonical equivalent once. The report does this automatically. Never reuse a
published event name for a different action. Add a new event for new meanings,
and update the reader and validation script before changing the record shape.

## Strength Stories

The session report counts calculator visits and the subset arriving through
a challenge link. The second row counts only actions after that arrival.
A share action after a lift edit means a native handoff resolved, a PNG
download was requested, or the visitor copied a challenge or result.
Browsers cannot confirm an Instagram post or identify the chosen app.
Repeated actions may be deduplicated within a session.

Challenge links use `utm_source=sj-share&utm_medium=challenge` without a
sender ID or lift values. They also count as shared arrivals. Do not add
these cohorts together or infer who referred whom. The optional
`comparisonGroup` records the initial preview group and subsequent choices.
Story events do not contain the image, weights, bio or clipboard contents.

## Gym playlist activity

Read one UTC hash per day at `sj:metrics:playlists:prod:daily:YYYY-MM-DD`.
Preview and local builds use `dev`. Count fields named
`published_playlist:<id>` by their JSON `submitterType` and `submittedAtUtc`.
These preserve successful additions after deletion. Owner is matched by
the founder email before admin classification. Other authenticated accounts
are `signed_in`. Anonymous submissions are unverified and can include the
owner signed out. Older playlists have unknown attribution.

Submission failures and accepted votes are counters by actor. Votes count
actions before weighting. For `openai_moderation:<source>:<text|image>:<outcome>`
sum clear, flagged and error for attempted requests. Exclude skipped_no_key.
These describe OpenAI verdicts before the stricter local artwork filter.
Metrics are best effort. They contain no email, IP or submitted content.

Use anonymous journeys on `/gym-playlist-leaderboard` for visits, add-dialog
opens, local saves, outbound clicks and inline player opens. An open does
not establish playback. Count server publications separately.
