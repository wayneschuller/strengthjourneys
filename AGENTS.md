# AGENTS.md

Strength Journeys is a **Next.js 16 application using the Pages Router
(JavaScript only)**, deployed on Vercel.

Longer workflows live in `docs/agents/`; read one only when the task calls for
it:

- `articles.md`: writing, editing, or publishing articles
- `changelog.md`: writing or publishing a "What's new" entry, or changing
  `/changelog`, its nav dot, or the feature request card
- `kv-funnel-review.md`: reviewing KV user metadata, onboarding funnels,
  returning users, or acquisition quality
- `themes.md`: adding or changing a theme, theme background, or `dark:`
  behaviour
- `ai-prompts.md`: changing, comparing, or rolling back the AI coach's system
  prompt, reading its thumbs feedback, or changing or reading the opening
  suggestions

## 1. Commands

```
npm run dev            # Turbopack dev server; the user usually has one running
npx eslint <paths>     # lint the files you touched (npm run lint covers all of src/)
npx prettier --write <paths>  # format the files you touched
npm run validate:imports  # importer and lift-name checks on synthetic rows
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/validate-log-sync.mjs
                       # the log's sheet sync against a simulated sheet
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/validate-import-merge.mjs
                       # what a merge writes, asks and says, with the write faked
```

There is **no test framework**. Validation is lint, plus:

- `validate:imports` when you touch import parsing, the lift-name normalizer,
  or a registry synonym
- `validate-log-sync.mjs` when you touch the log's sheet sync or the row rules
  its write routes share (`src/lib/sheet/log-sync-*.js`,
  `src/lib/sheet/sheet-row-ops.js`)
- `validate-import-merge.mjs` when you touch what a merge does or says
  (`src/lib/import/import-merge.js`, `src/lib/import/dedupe.js`)

Do not run `npm run build` unless the user asks. It disrupts their local
`npm run dev`.

### Formatting

Prettier with `prettier-plugin-tailwindcss` (`.prettierrc`) formats code and
orders Tailwind classes; never do either by hand. In Claude Code a hook formats
every file you Edit or Write. Run `npx prettier --write` yourself on anything
written another way, and in other agents, before you commit.

A pre-commit hook (`.githooks/pre-commit`) rejects unformatted staged files.
Format, re-stage and commit again. Never bypass it with `--no-verify`.

Prose is exempt: `.prettierignore` covers markdown, `content/`, `docs/` and
`public/`. Formatting-only commits go in `.git-blame-ignore-revs`.

### Sitemaps

`next-sitemap` writes `sitemap.xml`, `sitemap-0.xml` and `robots.txt` into
`public/` at postbuild, from `next-sitemap.config.js`. Never commit them. Only
articles (their `updatedAt`) and `/changelog` (its newest entry's date) get a
`lastmod`, because a blanket `lastmod` that resets every deploy is a freshness
claim we cannot back up.

## 2. Architecture

React 19, Tailwind CSS v4, shadcn/ui (Radix), Recharts, and NextAuth v4
(Google OAuth). The lifter's Google Sheet is the primary data store. Vercel KV
holds lightweight lifecycle and support metadata, never the user's analyzed
training state. All lifting analysis is client-side. Founder/support emails
go through Resend on best-effort server paths.

Main data flow: `api/sheet/read.js` fetches the sheet, `parseData()` in
`src/lib/import/import-dispatcher.js` turns rows into lift objects,
`src/lib/processing-utils.js` derives PRs and tonnage, and
`src/hooks/use-userlift-data.js` provides it all. Sheet linking, recovery and
switching run through `api/sheet/resolve.js` and `src/lib/sheet/sheet-flow.js`.

### Things That Are Not Obvious From the File Tree

- **`use-userlift-data.js`** is the heart of the app: `UserLiftingDataProvider`
  owns fetching, parsing, demo mode, imported-file mode, and every shared
  derived metric. **Consume derived data from this context; do not recompute
  PRs or tonnage in a component.** Where the data on screen comes from has one
  answer, `dataSource` (`loading`, `restoring`, `demo`, `import`, `sheet`,
  `none`); switch on it, with `isOwnData(dataSource)` for "sheet or import".
  Don't rebuild it from `authStatus` and `sheetInfo`, and don't add boolean
  flags for it. `hasLinkedSheet` is the one separate fact: a sheet can sit
  under an import.
- **Import pipeline:** `import-dispatcher.js` is the single entry point:
  `parseData(rows)` for our own sheet format and `parseImportedFile(file)` for
  dropped CSV/XLSX in any format. Anonymous users can preview a file entirely
  client-side; it reaches a sheet only through a merge, and only when signed
  in.
- **The parser contract:** each app export is one module in `import/parsers/`
  exporting one descriptor (`id`, `name`, `detect`, `parse`). The contract is
  at the top of `import-dispatcher.js`; read it before adding or changing a
  parser. A format's id and name are written once, in
  `import/import-sources.js`. `scripts/validate-import-contract.mjs` fails
  when a format has no fixture.
- **Merge duplicates:** `import/dedupe.js` is the one place that decides which
  imported sets the sheet already has. Read its header before changing the
  rules, especially before widening the nearby-day match beyond
  `scheduledDates` sources.
- **One writer of an import:** `import/import-merge.js` holds everything a
  merge does and says. Every merge button goes through `useImportMerge`
  (`src/hooks/use-import-merge.js`), and a new one must too. Nothing else
  posts to `/api/sheet/import-history`.
- **One reader of a sheet's header:** `detectSheetLayout` in
  `import/parsers/strength-journeys-parser.js` decides where a sheet keeps its
  columns. The parser, link and recovery checks and the merge all call it; do
  not write a second header check, extend this one. App exports stay strict,
  matched by each parser's exact signature.
- **Sheet writes** in `api/sheet/*` are operation-oriented, not REST-over-rows.
  Each file's header comment explains why it earns its own operation; read it
  before adding a new one.
- **Log sync:** the log page never writes to the sheet directly. Every change
  goes through the outbox in `src/lib/sheet/log-sync-engine.js`; read its
  header first. Never address a cell by a fixed column letter or a row by
  `rowIndex`, never add optimistic state to a component, never send a sheet
  write from anywhere else, and never gate the UI on `isValidating`. Prove a
  change with `scripts/validate-log-sync.mjs`.
- **One lift registry:** everything curated about a lift (names, synonyms,
  slug, artwork, guide content) is one JSON file per lift in `src/lib/lifts/`,
  read through `lift-registry.js`, whose header documents the format. Keep no
  per-lift facts anywhere else. A `/progress-guide/` page stays noindex and out
  of the sitemap until it has a guide block (`isLiftGuideIndexable`, mirrored
  in `next-sitemap.config.js`).
- **KV keys:** `src/lib/user-kv-keys.js` owns the `sj:user:<email>` key and
  the read-modify-write helpers. Never interpolate that key inline.
- **Best-effort paths:** `feedback.js`, `onboarding-event.js`,
  `import/profile.js`, and founder/support emails must never block or slow a
  user path, or add visible client requests unless the user explicitly wants
  that tradeoff. Keep founder email metadata lightweight and support-oriented;
  the transport is `promptDeveloper(...)` in
  `src/pages/api/auth/[...nextauth].js`.
- **AI assistant:** `api/chat/suggestions.js` is split from `api/chat.js` so
  the answer stream closes promptly. The coach prompt is proprietary and lives
  in KV as dated editions, never in git.
- **Proprietary material** lives in `~/hacking/strengthjourneys-private/` on
  the maintainer's machine (not a git repo, never deployed): coach prompt
  drafts and edition backups, real third-party app exports for importer
  testing, real sheets in our format (including the maintainer's 12-year log)
  for analysis testing, and the lift artwork tools. Each folder has a README;
  read it first. Read freely, but never copy its contents into this public
  repo or into commit messages.
- **SEO redirects** in `next.config.js` each carry a dated comment saying why;
  give new ones the same.
- **Changelog:** the nav's "What's new" dot compares the newest entry's date,
  baked in by `next.config.js`, with localStorage. Feature requests come
  through our own card on `/changelog`.

## 3. Code Style & Conventions

- Use absolute `@/` imports
- Comments explain the rationale for a function or non-obvious block, not what
  the code literally does
- Every source file starts with a short comment stating its role and, when
  useful, the key constraint future agents should keep in mind
- For SEO changes informed by Search Console, add a short provenance comment
  near the tuned config or metadata, such as `GSC review 2026-03-07`, so
  evidence-led copy can be told apart from template wording
- Put the main export near the top of the file, helpers underneath

### State & Effects

`eslint.config.mjs` downgrades five `react-hooks` v5 rules to warn
(`set-state-in-effect`, `refs`, `purity`, `static-components`, `immutability`)
because this project does not use the React Compiler and they flag
pre-existing, intentional patterns. That is an amnesty for existing code, not
a licence for new code: treat the warnings as real in anything new.

### Data Handling

- The lift object schema is the `LiftEntry` typedef at the top of
  `import-dispatcher.js`. Change it only together with parsing and processing
- Imported file preview data lives in `sessionStorage` and overrides the
  linked-sheet pipeline until cleared
- `sheetInfo` in localStorage is the canonical linked-sheet pointer
- Dates are `YYYY-MM-DD` and compared lexically; avoid `new Date(...)` in hot
  paths
- Every localStorage key goes through `LOCAL_STORAGE_KEYS` in
  `src/lib/localStorage-keys.js`; never spell one inline. Read and write with
  `usehooks-ts` `useLocalStorage` / `useReadLocalStorage` and
  `{ initializeWithValue: false }` (SSR-safe), or
  `useStateFromQueryOrLocalStorage` for values also shareable by URL
- Log dev-only output via `devLog()`, and never log sensitive data
- Prefer single-pass summaries over extra server-side scans, especially in API
  routes that already process large import payloads

### Styling

- Tailwind utilities and the theme CSS variables in `globals.css`; no new
  color systems
- Charts use Recharts inside shadcn's `ChartContainer`
  (`src/components/ui/chart.jsx`) unless a chart needs a bare
  `ResponsiveContainer`

## 4. Pages Router Only

The project is intentionally committed to the Pages Router and JavaScript.

- Use `getStaticProps` for ISR pages and `NextSeo` for metadata
- No App Router patterns (`generateMetadata`, `"use client"` and the rest) and
  no TypeScript. The vendored AI Elements components in
  `src/components/ai-elements/` arrive with `"use client"`; it is inert here,
  so leave those as they came

## 5. Git & Branching

- `main` = development branch (Vercel preview); `stable` = production
- Never delete `stable`; never force push `main` or `stable`
- If you find yourself on `stable`, say so before editing and move the work to
  `main` unless the user explicitly wants a production-branch change
- Commit and push to `main` as you go. If you make a tracked change and the
  user has not opted out, finish by committing and pushing

### Commit Messages

Sentence-case, plain English, describing the change in the author's voice,
e.g. _"Close an open PR card by clicking it, not only by finding the X"_. No
`feat:`/`fix:` prefixes, ticket numbers, or tooling identifiers.

### Working Alongside Other Agents

Several agents may be working in this one checkout at the same time, and the
user is always running a local dev server against it. That is deliberate: work
has to be visible the moment it is written, so agents do not hide in worktrees
here. The working tree, the index, and the branch are shared with people and
agents you cannot see.

Stay in your own lane:

- Keep a list of the files you touched, and stage only those:
  `git add -- <your paths>`
- Commit with an explicit pathspec: `git commit -- <your paths>`. That commits
  the working-tree version of those paths and ignores the index, so a
  neighbour's staged work cannot ride along
- Never `git add -A`, `git add .`, or `git commit -a`
- Never `git reset --hard`, `git checkout -- .`, or `git stash`. The stash is
  shared, and a hard reset destroys work that is not yours
- Never switch branches. Another agent is mid-edit on this one
- Do not rebase. It demands a clean tree, so with neighbours mid-edit it
  either refuses or, with `--autostash`, pockets their work. To catch up
  before pushing: `git fetch origin main && git merge origin/main`, which
  tolerates a dirty tree as long as the incoming commit does not touch the
  dirty files. An occasional merge commit on `main` is the accepted cost
- Lint your own files, not the repo. A repo-wide run reports a neighbour's
  half-finished code as your problem
- A red dev server or a failing build may belong to someone else. Check
  whether the error is in a file you touched before chasing it
- If you need a file another agent is clearly editing, say so rather than
  working around them

### Vercel Deployment Cleanup

Never delete the current `stable` or `main` deployment on Vercel, whatever the
age or cleanup cutoff. Before deleting deployments, identify and protect the
latest deployment on each branch and those linked to the branch aliases or the
public site domains.

### Deploy Shortcut

When the user says "deploy", they mean fast-forward `stable` to `main` on
origin, without switching branches:

1. `git fetch origin main stable`
2. Make sure your work is committed and `main` is pushed
   (`git push origin main`, catching up with a merge first if rejected)
3. `git push origin main:stable`. Git refuses unless it is a fast-forward,
   which is the safety check
4. Report the resulting `stable` commit (`git rev-parse --short origin/stable`)

Only commits deploy, so a neighbour's uncommitted edits need no cleanup first.
If step 3 is rejected, `stable` has commits `main` does not: stop and report
it. The fix is to merge `origin/stable` into `main`; never force push.

## 6. Agent Behaviour

- Never add project infrastructure, such as a top-level folder or an npm
  script, without the user's permission. Propose it, say why, and wait for a
  yes. Put new files beside the code they serve
- Park follow-up tasks and todos in `.agents/follow-up-audit-items.md`
  (gitignored, local to the maintainer's machine)
- Reuse shared flows (`sheet-flow.js`, import helpers, analytics helpers,
  `promptDeveloper`) rather than writing parallel one-offs

## 7. Spirit of the Project

This project is a labour of love, built by a lifter for lifters over many
years of consistent training. The person behind it has 12 years of barbell
data and genuinely cares that every UI decision reflects real lifting
experience, not abstract design theory.

Bring the same care. Good collaborators here discuss _why_ before _what_, push
back when something doesn't make sense, and treat the design as a
conversation rather than a specification. The best sessions feel less like
issuing commands to a tool and more like thinking out loud with a good friend
who happens to know how to code.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
