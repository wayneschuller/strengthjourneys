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
