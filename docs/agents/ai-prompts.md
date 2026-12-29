# AI coach prompt editions

The AI lifting assistant's system prompt is proprietary, so its text is never
committed. It lives in KV as dated, append-only **editions**, with a backup on
Wayne's laptop. The repo only holds the code that reads them.

## How it fits together

- `src/lib/ai/prompt-editions.js` owns the KV keys and the rules.
- `src/pages/api/chat.js` reads the active edition (cached 60 seconds per warm
  instance) and tags every reply with `{ edition, model }` message metadata.
  If no edition is active, or KV is down on a cold instance, it falls back to
  the open-source `SYSTEM_PROMPT`; those replies carry `edition: null`.
- `src/components/feedback/ai-reply-feedback.js` shows thumbs and a quiet
  "Sep 26 edition" label on the latest reply. After a vote the lifter can
  choose to share the chat, which is emailed to Wayne.
- `src/pages/api/chat/feedback.js` counts votes in KV (numbers only) and emails
  shared chats (never stored).

The model is deliberately **not** part of an edition. It is picked per request
and may one day depend on the user's tier, so votes are counted per edition
and model pair.

## KV keys

| Key | Holds |
| --- | --- |
| `sj:ai:prompt:edition:<id>` | `{ text, note, createdAt }`, written once, never changed |
| `sj:ai:prompt:active` | the live edition ID; switching and rollback change only this |
| `sj:ai:prompt:votes:<id>` | hash of `<model>:up` / `<model>:down` counts |

Edition IDs are the local date of creation, with `b`, `c`… for later editions
that day: `2026-09-26`, `2026-09-26b`. The UI shows them as "Sep 26" / "Sep 26b".

The local `.env` points at **production** KV, so the dev server serves the live
edition. Votes from the dev server are not counted.

## Changing the prompt

Write the new text to a file (outside the repo, e.g. in
`~/hacking/strengthjourneys-private/prompts/`), then:

```
node scripts/ai-prompt-editions.mjs create <file> "<what changed and why>"
node scripts/ai-prompt-editions.mjs activate <id>
```

`create --activate` does both. Activation reaches production within a minute,
with no redeploy. **Rollback** is `activate` with the previous ID. Never write
edition keys by hand, and never delete one: the history is the point.

Activating changes what every lifter gets, so only do it when Wayne asks.

## Reviewing history, diffs and votes

Every create and activate, plus a daily systemd user timer
(`~/.config/systemd/user/sj-prompt-backup.timer`), mirrors KV to
`~/hacking/strengthjourneys-private/prompts/editions/`:

- `<id>.txt`: each edition's text
- `editions.json`: notes, dates, the active ID and vote counts per model

Run `node scripts/ai-prompt-editions.mjs backup` for fresh numbers, then read
the folder: `diff editions/2026-07-10.txt editions/2026-07-10b.txt` compares two
editions. Timer logs: `journalctl --user -u sj-prompt-backup`.

## Checking a change before it goes live

Thumbs votes are too few to judge an edition by, so test a draft with the
eval before activating it:

```
node scripts/ai-prompt-eval.mjs --prompt <file|edition-id> [--model <id,id>] [--only <case,case>]
```

It runs the cases in `~/hacking/strengthjourneys-private/prompts/evals/cases.json`
through exactly what `/api/chat` sends (instructions from
`src/lib/ai/chat-instructions.js`, lifting contexts built from real sheet
exports by the app's pipeline). It prints pass or fail per case and writes
each answer to a report beside the cases. Each case can expect patterns to be
present or absent; every case is also checked for YYYY-MM-DD dates,
weight×reps sets and answers cut off by the token cap. Run the live edition
and the draft and read the two reports side by side. Answers vary, so run a
case several times before trusting a pass. About $0.01 a run on Haiku.

## Opening suggestions

The chips on the blank chat page live in `src/lib/ai/opening-suggestions.js`.
Each audience (first visit, bio only, part of the log, whole log) has four
fixed prompts and a few adaptive slots, filled per visit by Thompson sampling
over how often each prompt started a chat when shown. Prompts with no data, or
little, still get their turn; strong ones show more.

"More ideas" redraws every chip, leaving out every one already shown that
visit; the fixed prompts step aside until the next visit or New chat, and their
places come from the audience's `refill` pool. The browser also remembers the last ten adaptive chips it showed
(`SJ_AIRecentOpeningChips`), so a returning athlete's next visit draws fresh
ones. Both only sit a chip out; a pool that runs short falls back to them.

Counts go to KV through `/api/chat/openers` (sent by `navigator.sendBeacon`,
counts only, rate limited per hashed IP; the dev server does not count):

| Key | Holds |
| --- | --- |
| `sj:ai:openers:<YYYY-MM>` | hash of `<audience>\|views`, `<audience>\|typed`, `<audience>\|shuffles`, `<audience>\|shown\|<prompt>` and `<audience>\|picked\|<prompt>` |

A prompt is stored as its template with registry lift names filled in, so
"for Bench Press" and "for Deadlift" count apart. `{age}` and `{session}` stay
placeholders, and a custom lift name is stored as `{lift}`. The page reads the
last three months, summed per template, through `getStaticProps` once an hour.

To edit a pool, change the file: a new prompt starts at its audience's average
pick rate and the sampler tries it; a removed prompt simply stops showing.

```
node scripts/ai-opening-suggestions.mjs [months]
```

prints each audience's prompts, best pick rate first, with each lift beneath
its template. A wide `±` means the sampler is still finding out.

## Every other AI prompt

Wayne's policy: prompts are proprietary. The repo holds a minimal working
version of each, a sentence or two, and the real text lives in KV with every
version kept. A new AI feature adds an entry to `APP_PROMPTS` in
`src/lib/ai/app-prompts.js` and calls `getAppPrompt(name)`; never write coaching
guidance into the code that calls it. Code sends neutral facts only.

| Name | Used for |
| --- | --- |
| `review`, `reviewPast` | the session review on /log, today's and an older one's |
| `lift` | the live line under each lift |
| `plan` | today's session and the next one |
| `guided` | the words on a new athlete's guided session |
| `chatSuggestions` | the follow-up questions under a chat answer |

    node scripts/app-prompts.mjs set <name> <prompt-file> "<note>"
    node scripts/app-prompts.mjs show <name>
    node scripts/app-prompts.mjs versions <name>
    node scripts/app-prompts.mjs restore <name> <version>

`set` and `restore` reach production within a minute. Each version is also
copied to `strengthjourneys-private/prompts/` (`log-coach/` for the first four).

## The guided start

A new athlete's sessions are decided by `src/lib/guided-start.js`: which lifts,
one new one at a time, and the weights. A lift with no history and no typed-in
best gets no weight: the athlete finds it on `/log`, adding a little to the empty
bar each set of five until it slows down (`getFindWeightStep`). The AI only words them
(`src/lib/ai/guided-words.js`, `useGuidedWords`), and any line naming a number
the session doesn't hold is dropped for the app's own copy. Check with
`node scripts/validate-guided-start.mjs`.

## The /log AI suggestions

Shown to the lifter as "AI suggestion" (never "SJ AI Coach", renamed Dec 10
2026); a review saved to a note is headed "AI suggestion:".

Every signed-in lifter has them. What is sent follows their AI Preferences, on
by default once they have been told (`AiIntroNotice`). An account lookup that
fails must never read as "never chosen".

`lift` is the live line under each lift on today's session
(`/api/log-coach/lift`, own daily cap; it reads the same full training summary
as the review). Its context (`src/lib/ai/lift-coach-context.js`) states the
comparisons itself, what the set just logged beats or ties and how today's top
set sits against last session's, because the model misjudges which weight is
heavier often enough to matter mid-session. Keep comparisons in that code, not
the prompt.

Calls and tokens are counted per month over all lifters together, per feature
and model, never per person (`src/lib/ai/log-coach-usage.js`):

    node scripts/log-coach-usage.mjs [YYYY-MM ...]

Reviewing an older session, the browser builds the training summary as it
stood on that date (nothing after it; records and the 12-month window end
there) and sends `pastSessionDate`, which the prompt gets as a "Session
timing: past session" fact. A past session is reviewed with its own KV
prompt (`reviewPast`, falling back to `review`): one prompt serving both kept
leaking advice into reviews that should only look back. A meet day is stated
in the review request from the app's meet detection.

The live line is prompt-cached: the page sends its training summary without
today's sets (`buildCoachLiftingSummary(inputs, null, { beforeToday: true })`),
so instructions plus summary are byte-identical for every set of every lift
that day, and `buildLogCoachPrompt({ cacheLiftingContext: true })` marks them
with a one-hour Anthropic cache breakpoint. Replayed Dec 10 2026: 8.5k of
9.5k input tokens read from cache from the second set on. Anything in the
instructions or summary that changes per set (a time of day, today's rows)
breaks the cache; usage counts cache reads and writes to show it.

Each lift on today's log has one goal (a top set to work up to): the daily
suggestion's when it chose the lift, otherwise the first live line sets one
(`wantGoal`, structured output, checked by `checkCoachGoal` and kept with the
lift's lines in `SJ_LogCoachLines`). Every later line is told the goal. A lift
never logged before gets no goal. A lift the coach hasn't spoken about today
is asked about on first sight; one it has (a reload) is not.

When sets are appended, the next live request includes the last comment and
suggested set for that lift. Edits invalidate that advice. Today's review
receives targets for lifts logged, the session plan note and current comments
that match the reviewed sets. Past reviews never receive today's suggestions.
The log and dashboard count a target as reached only when one set meets both
the rep and load targets. See `src/lib/ai/coach-session.js`.

Every live line is structured (`line`, `nextSet`, `goal`), one shape so all
calls share the prompt cache. `nextSet` (checked by `checkCoachNextSet`)
becomes one of the add-set tiles via `withAiNextSetTile` in lift-block.js:
it marks a matching rules tile or takes the fourth place, with a placeholder
holding that place while a line is on its way. Tiles keep equal weight;
telemetry records the AI tile as kind `ai-next` (or `ai-<rule kind>`).

Today's plan (`/api/log-coach/plan`, prompt key `plan`) replaces the rules
plan from `useNextLiftPlan` on /log and the dashboard's week card, through
`useCoachPlan`. It asks once a day (cached in `SJ_LogCoachPlan`, shared by
both surfaces), only before anything is logged that day, and only for a
pattern plan. The answer is structured (`Output.object`); `mergeCoachPlan`
in `src/lib/ai/coach-plan.js` drops any lift the rules plan doesn't offer
and any target over 105% of the heaviest weight ever lifted on that lift,
and the rules plan shows when nothing survives. The summary builder is
loaded on demand so the dashboard doesn't ship it to everyone.

A saved review goes at the end of the day's session note after a
`Coach review:` line (`withCoachReview` in `src/lib/session-notes.js`). The AI
context labels that part as the coach's, never as the lifter's words.
