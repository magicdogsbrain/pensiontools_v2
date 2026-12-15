# Releasing PensionTools

Every user-visible change ships under a **version bump with a release note**. The note is data
(`src/releases.js`) that the app shows once to each user and lists on the What's new page, and a
test enforces it: `tests/releases.test.js` fails when `package.json`'s version has no matching top
entry, or when an entry is missing a section. So you cannot bump without explaining, or explain
without bumping.

## Before anything reaches main

`main` is the publishing branch, so three things stand between a change and a user:

- **CI on every push and pull request** (`.github/workflows/test.yml`): `npm ci`, the full suite,
  then `npm run build`. A red run means do not release from that commit.
- **No market data is fetched** (from 7.15.0). The nightly data job is gone: the planner reads no gilt list, no gilt
  prices and no share index. A gilt ladder is priced from one yield on the plan, else the dated assumption we set by
  hand (`src/services/LadderYield.js` `LADDER_YIELD_ASSUMPTION`): changing it is a code change with a release note.
  The last files the job wrote stay in `public/data/` and `docs/data/` for old open tabs; nothing new reads them.
  For the later release that deletes the copy of the last prices (`src/data/giltsSnapshot.js`, `src/data/equitySnapshot.js`
  and the data files): a plan saved before 7.15.0 whose way buys a ladder reads the yield that keeps its cost from that copy
  until its next save writes it (`src/reading/ladderYield.js`). A locked plan never saves, so the kept yield must be written
  into locked plans first, or their ladders will move.
- **Two test tiers.** `npm run test:fast` while working (skips files named `*.slow.test.js`, a few
  seconds); `npm run test:all` before a release (everything, about a minute; the same as
  `npx vitest run`). A test file that takes more than a few seconds gets the `.slow.test.js` suffix;
  nothing else changes, because the include glob matches both.

## The browser job (V7, from the first slice)

Beside the vitest job, `.github/workflows/test.yml` runs a **separate** `browser` job on every push: it
builds the published site and V7's test build (`npm run e2e:build` → `dist/prod`, with the planner at its root and
V7 in `dist/prod/v7`, and `dist/test`, V7's test build in `dist/test/v7`), serves
them with the real headers of `public/_headers` (`e2e/helpers/serve.mjs`, so a script the security policy
would block is found before deployment), and walks them in Chromium, WebKit and Firefox with Playwright
(`e2e/*.spec.js`, `playwright.config.js`). The two jobs do not wait for each other. Browsers are cached
by the exact Playwright version in `package.json`; every container tag in the workflows must equal it
(`tests/v7/e2eRules.test.js` checks).

- **While the V7 stubs stand**, the scripts that need a part not built yet are *skipped with the reason*
  (`e2e/helpers/app.js` `BUILT` / `waitsFor`); the moment a stub is replaced they run. Nothing to switch on.
- **At home**: `npm run e2e:build && npm run e2e` (about 10 seconds per script; the first run needs
  `npx playwright install chromium webkit firefox`). `npm run e2e -- c-forum-guest` for one journey.
  The report is `playwright-report/index.html`; `test-results/` holds traces of failures, the pictures
  (`test-results/screens/`) and the counted first answer (`test-results/first-answer/<project>.json`).
- **Pictures** (`e2e/screens.spec.js`, 25 of C, 36 of A and B): made and uploaded with the report on every push, **not
  compared** until we have looked at the three screens on a real phone and approved a first set.
  To approve: run the **"approve screenshots"** workflow from the Actions page on the branch (one button).
  It makes the pictures in the official Playwright container — the only place pictures are ever made or
  compared, so the typefaces are the same every time — and commits them to `e2e/screens.spec.js-snapshots/`
  as "Screenshots approved: <run>". Never run `--update-snapshots` on a Mac: its pictures would not match
  the CI machine's. Once a set is approved, comparing on every push is switched on by adding
  `SCREENS_GATE: '1'` to the environment of a job that runs `screens.spec.js` **in the same container**
  (the plain runner's typefaces differ; move the picture step into a container job when the gate goes on).
- **While another package's screens are mid-change**, `E2E_IGNORE=<regexp>` drops matching screen-check
  problems locally so the rest of a journey can be seen. Never in a workflow (the rules test checks).
- **The night run** (`.github/workflows/nightly.yml`, 02:30 UTC, and by hand): the long random runs
  (`NIGHTLY=1 FC_RUNS=2000 npx vitest run tests/v7`), the full sameness list in three browsers, and the
  journeys in WebKit at phone and iPad widths and in Firefox. A red night sends the usual email; the
  failing input goes into `tests/v7/c/found.cases.json`.
- **The wait budget** (first figure within 3 s, final within 15 s with the processor slowed four times) is
  measured by `c-forum-guest.spec.js` at full speed and multiplied by four, because Chromium can slow a
  page's processor but not a worker's; the figures are in `test-results/first-answer/`.
- **Questions A and B (step 4)** add five journeys — `a-stop-soon` (the counted first answer to A, on the
  published build) and `b-my-number` (A's figures carried into B), `a-couple`, `a-from-savings`, `b-coast`
  (the counted first answer to B) — A's and B's named states in the crawl, keyboard and sameness cases, and
  36 more pictures (61 in all). The budgets: A at most 4 typed things, 4 screens, 8 clicks; B at most 5, 4,
  8 (4 screens since the budget step "What would you spend?" became a screen of its own, 1 Oct 2026; the counts are
  `FIRST_ANSWER_BUDGET` in `e2e/helpers/app.js`); the first figure within 3 s and the answer step's final figure within 15 s, the optional step ("every
  age", "two levers together") within 30 s more, arriving as `partial` — slowed four times as above. The
  counts are in `test-results/first-answer-a/` and `first-answer-b/`. Until A and B are open on the front
  door (the joining-up change) these scripts are skipped with the reason, as C's were.
- **`npm run v7:cases`** rewrites all three generated case lists (C's `tests/v7/c/cases.pairs.json`, A's and
  B's under `tests/v7/a/` and `tests/v7/b/`); the pairs tests fail when a list is out of date.

### The signed-in journeys (from 7.1.0; local, not in CI yet)

Every other browser test runs without an account. The journeys a person makes with one — keep a plan and sign in,
come back signed in, hand over to the classic planner signed in (research/v7/after-7.md) — run against the **local
Firebase emulators** of a `demo-pensiontools` project: a `demo-` project cannot reach any live service, and the build
they run has no live project id or key in it (`tests/emulatorBuild.test.js`). Never point them at the live project or
a real account; the accounts are fictional (`alex@example.test`, `sam@example.test`).

- **Run**: `node scripts/e2e-signed-in.mjs` (add `--no-build` to reuse the last emulator build, and any Playwright
  arguments after it, e.g. `--project=signed-in-phone-390`; `E2E_PORT_PROD=<port>` picks the server's port). It builds
  the emulator build into `dist/emu` (`SITE_OUT=dist/emu VITE_EMULATORS=1`, both apps, the published layout), then runs
  `firebase emulators:exec --only auth,firestore --project demo-pensiontools` (`firebase.json`'s emulators block: Auth
  on 9099, Firestore on 8080, the real `firestore.rules`, no UI) around `playwright.signed-in.config.js`, which serves
  `dist/emu` with the real headers plus the two emulator addresses and runs `e2e/signed-in/*.spec.js` at desktop-1440
  and phone-390, one test at a time.
- **Needs** the Firebase CLI (`firebase`) and Java; the CLI fetches the Firestore emulator the first time.
- **Each spec clears the emulators first**, makes its accounts through the emulator's own endpoints and confirms their
  emails with the emulator's codes (`e2e/signed-in/emulator.js`).
- **Not in CI this round**: the GitHub workflows have no Java or Firebase CLI step yet. Run it before every release.

### The scenario tests (from 7.12.0; local, not in CI yet)

The release gate for what people ask. Each scenario is one fictional person asking one question from the catalogue
(`e2e/scenarios/questions.js`), taking the route a person takes, in both views, and reading figures off the screen. The
expected figures are worked by hand in the test (`e2e/scenarios/hand/`), never taken from the app:
`tests/scenarioRules.test.js` refuses any import that leads from `e2e/scenarios/` to `src/`, an engine-in-Node helper or
a pins file. Plans are made on the screen; a plan written into the store says so in its failure (`seeded: true`).

- **Run**: `npm run e2e:scenarios` (= `node scripts/e2e-signed-in.mjs --scenarios`; `--all` runs the journeys, then the
  scenarios, in one emulator session). Four at a time, each on its own account; the emulators are cleared once.
- **The limit**: the reporter fails a run longer than 13 minutes.
- **A failure** reads as a person's sentence: who asked what and what they were not told, then the question, the route,
  what must be read, what was read, the sum by hand and the owner.
- **The report**: `test-results/scenarios/answers.md`, the catalogue with this run's status.
- **The ratchet**: a question an area chose not to answer this release goes in `e2e/scenarios/known-unanswered.json`
  with its owner and reason, and its scenario must still fail. The list may only shrink from one release to the next.
- The `*InNode` checks of the other browser tests prove the screen shows what the engine returned. They are not the
  evidence that a screen is right; the scenarios are.

### Before a V7 release: the stopwatch line and the real-phone look

The machine's count guards against creep (a sixth box, a fourth screen, a slow first run); it does not
prove a real person finishes in two minutes. Once per release we:

1. Time one real person (or ourselves, cold) from arriving at the front page (`/`) to the first figure, and writes the
   figure here in the release commit, once per question that ships:
   - C: **stopwatch: __ s (who, device, date)**
   - A ("When can I afford to stop work?"): **stopwatch: __ s (who, device, date)**
   - B ("Am I saving enough?"): **stopwatch: __ s (who, device, date)**
2. Open the three screens (front door, your numbers, the answer) on a real phone and a real iPad, since
   Playwright's WebKit is close to Safari but is not it, and say yes before the first pictures are approved.
3. For A and B, the same on a real phone and iPad: A's numbers, answer (a "close" verdict, a couple stopping
   before 57, stopping now) and every-age screens; B's numbers, answer (short and on course) and two-levers
   screens — and the four A and five B fixtures' sentences and figures read and approved — before A's and B's
   first pictures are approved (step 4 brief 7, items 6 and 7).

## Version numbers

- `package.json` `version` is the ONE source. `src/constants.js` imports it; the header chip, the
  fixed version chip, the Assumptions page and `<title>` all read from it.
- **Minor / major** (`6.2.0`, `7.0.0`): anything a user can see or that changes a saved plan's
  numbers. Pops up once for every user (signed in or guest) on their next visit.
- **Patch** (`6.1.1`): small fixes with no visible change. Listed on the page, no pop-up. Set
  `announce: true` on the entry to force a pop-up anyway.
- `src/strategies/version.js` `ENGINE_VERSION` is separate: bump it only when a strategy's
  arithmetic changes (it is pinned on the plan when it locks). Record it on the release entry.

## Checklist

> **🚨 First, every time: be generic.** The notes are public and shown to every user. Write as "we" (a team of
> developers), never "the owner". No real person's figures, dates, plans or household — ours included — in the notes, in
> examples, or in the commit message. Each note says what changed, why, and what it means for the reader, in a few plain
> sentences; no process (tests, night runs, reviews, who decided), no internal names, no code. See .claude/CLAUDE.md.

1. `npm version minor --no-git-tag-version` (or `patch` / `major`) — bumps `package.json` only.
2. Add the top entry to `RELEASES` in `src/releases.js`. Fill EVERY section, plain English:
   - `title`, `summary` — what a user would say changed.
   - `changes[]`, `corrections[]` — say plainly what was wrong before.
   - `effects{}` — one array per tool (`budget, stress, strategies, decision, accumulation,
     household`); an empty array means "no effect" and is rendered as such. Write it from the point
     of view of a plan saved under the PREVIOUS version: do its numbers move? Is anything re-judged?
   - `actions[]` — what they may need to enter, re-run or review.
   - `notes[]` — rules used, data notes, known limits still open, engine version.
   - `affects(scenario)` — optional plan-specific bullets (must tolerate `{}`; see the 6.1.0 entry).
   - `engineVersion` — the `ENGINE_VERSION` shipping with it.
3. `npm run test:all` (= `npx vitest run`) — all green (the release test checks the contract).
   Then the signed-in journeys, on this machine (see "The signed-in journeys" below): `node scripts/e2e-signed-in.mjs`
   — all green. A release is not done until the journeys it touches pass end to end, signed in.
   Then the scenario tests (see "The scenario tests" below): `npm run e2e:scenarios` — no unexpected failure, no
   unexpected pass, `known-unanswered.json` no longer than at the last release, and the whole run within 13 minutes.
   Read `test-results/scenarios/answers.md`: it says, question by question, what this build answers.
4. `npm run build` (rebuilds `docs/`, the folder that is deployed, in the published layout: see "Where each bundle lives"
   below; `docs/sw.js` is the kill switch from `public/sw.js`, published as it is: it clears any old service worker and
   never needs a stamp, so leave it in place for as long as the site runs).
5. Commit as `Release vX.Y.Z — <title>` and tag: `git tag vX.Y.Z`.
6. `git push --follow-tags origin main` (GitHub Pages mirror updates itself).
7. Deploy to pensiontools.uk: `scripts/deploy-pages.sh` (never `wrangler pages deploy docs` on its own), then run the
   checks after a deploy (below): each bundle's name on the live site must match `docs/`. The script deploys `docs/`
   with the previous release's hashed files kept beside it (`git archive <previous tag> docs/assets docs/classic/assets`,
   never replacing a file of this build), so a tab opened before the deploy can still load its own worker and the parts
   it loads on demand; it refuses when the previous release's answer worker would be missing. `--dry-run` builds and
   checks the folder and prints the `wrangler` command without deploying; `--previous vX.Y.Z` names the release before
   when it is not the newest tag before this one. A tab older than that loads itself again once, or says "PensionTools
   has been updated since this page was opened" (`src/utils/staleBuild.js`).
8. If the release adds a data category, a processor or analytics: update
   `compliance/PRIVACY_POLICY.md` + `public/privacy.html` FIRST (see `compliance/GDPR_TODO.md`), with "Last updated"
   in both set to the day the release ships (wording written earlier keeps the day it was written until then).

## Where each bundle lives (from 7.13.0: one planner)

Two builds from one commit, each into its own folder of `docs/`, in either order (`vite.layout.js`; the addresses each
app hands the other are `src/appLayout.js`'s, chosen by the `LAYOUT` flag at build time). From 7.13.0 the published
layout is `preview` (the default when `LAYOUT` is unset): the planner is the product, at the site's root. The question
app is being retired: it still builds, at `/v7/`, reached by address only, and nothing in the planner links to it.

| Address | What it is | Built by | In `docs/` |
|---|---|---|---|
| `/` | PensionTools, the planner: the one installable app (it links the site's `manifest.json`, named "PensionTools", starting at `./index.html`) | `vite build` | `index.html` (`assets/main-*.js`), with the whole public folder: `_headers`, `privacy.html`, `data/`, `sw.js`, `manifest.json`, the icons, `reddit/` |
| `/classic/` | the old address of the planner (7.0 to 7.12): a page that forwards to `/`, the query and `#…` part kept; on Cloudflare Pages `_redirects` (written by the build, this layout only) sends `/classic` and everything under it to `/` with a 302 | `vite build` | `classic/index.html`, `classic/forward.js`, `_redirects` |
| `/v7/` | the question app, being retired: "do not index", no manifest | `vite build --config vite.v7.config.js` | `v7/index.html` (`v7/assets/index-*.js`) |

Old question-app links opened at `/` (`/#/plan/…`, `/#/a/answer`) open the planner: it reads no `#…` route, so an unknown
one is ignored. `public/data/` and `docs/data/` hold the last market files the nightly job wrote before 7.15.0 removed it: kept for
old open tabs, read by nothing new. `tests/publishedSite.test.js` checks that `docs/` is one whole build in the layout `LAYOUT` names
and that the files asked for by name are served as files.

**Service worker.** None is registered. `public/sw.js` is the kill switch: a browser that installed a worker long ago
fetches it, has its caches deleted and is reloaded from the network once. The planner asks any old registration to
update at start-up, which fetches the kill switch. So a returning visitor at `/` gets the planner from the network on
the first load after the deploy, not a cached question app.

**Checks after a deploy** (none of them signs in or touches an account):

```sh
curl -s https://pensiontools.uk/ | grep -o 'assets/main-[^"]*\.js'                  # = docs/index.html's
curl -s https://pensiontools.uk/v7/ | grep -o 'assets/index-[^"]*\.js'              # = docs/v7/index.html's
curl -sI https://pensiontools.uk/classic/ | grep -i '^location'                      # location: / (302)
for p in /privacy.html /data/gilts.json /data/equity.json /sw.js /manifest.json; do
  curl -s -o /dev/null -w "%{http_code} %{content_type} $p\n" "https://pensiontools.uk$p"   # 200, and never text/html but for the policy
done
curl -sI https://pensiontools.uk/v7/ | grep -i x-robots-tag                            # X-Robots-Tag: noindex
curl -sI https://pensiontools.uk/ | grep -ci x-robots-tag                              # 0
```

Then in a browser: `https://pensiontools.uk/classic/` lands on `/`; `https://pensiontools.uk/#/plans` opens the planner.
The GitHub Pages mirror follows `docs/` with the same layout (every address is relative; there `/classic/` forwards by
its page, as the mirror reads no `_redirects`).

**Rollback** (the 7.0 to 7.12 layout, the question app at `/` and the planner at `/classic/`, from the same commit:
never redeploy an older build, and never swap the folders by hand: each bundle carries the other app's address). Build it
into a scratch folder outside the repository, never over `docs/`, and deploy that folder:

```sh
LAYOUT=switch SITE_OUT=/tmp/pt-rollback npm run build    # V7 at /, the planner at /classic/, no _redirects
LAYOUT=switch npm run e2e:build
LAYOUT=switch E2E_PORT_PROD=<p1> E2E_PORT_TEST=<p2> npx playwright test e2e/production.spec.js e2e/full-view-unchanged.spec.js --project=desktop-1440
npx wrangler pages deploy /tmp/pt-rollback --project-name=pension-planner-pwa --branch=main
npm run e2e:build                                        # dist/ back to the published layout for the next browser run
```

and check `curl -s https://pensiontools.uk/ | grep -o 'assets/index-[^"]*\.js'` against `/tmp/pt-rollback/index.html`. Both
layouts publish the kill-switch `sw.js` and the same `_headers` (which marks both `/classic/*` and `/v7/*` "do not index").
The rollback writes no `_redirects`, so `/classic/` is the planner again; the 302 is never cached for good.
(A build refuses to empty a folder that is the repository, holds it, or holds a `.git` or `package.json`, so a mistyped
`SITE_OUT` stops it before anything is deleted.)

Nothing of a rollback is committed. `docs/` and the repository stay on the published layout, so the suite stays green
(`tests/publishedSite.test.js` holds `docs/` to the layout `LAYOUT` names, and CI runs without it) and the GitHub Pages
mirror, which follows `docs/` on `main`, stays on it while pensiontools.uk is rolled back. The fix then ships as the next
release, built and deployed in the published layout as usual. Going back to the old layout for good would be a release
of its own: the default in `src/appLayout.js` (`layoutNamed`) changed with its tests, and `docs/` rebuilt from it.

## Saved-plan schema version (`schemaVersion`)

Every saved plan carries one whole number at its ROOT, `schemaVersion` (absent = 0, every plan saved
before 6.15.0). `src/storage/schema.js` holds the one constant, `SCHEMA_VERSION`; the ordered chain
of steps is `MIGRATIONS` in `src/storage/migrations.js`. On every load (signed in, guest, and
when a plan is created — a new plan, a copy, a guest plan brought into an account, the example) the plan is
normalised and then moved up the chain in memory. A step that does not ask (`ask: false`) is written
back silently on the next save; a step that asks (`ask: true`, from step 4 in 7.25.0) is never written
silently for a signed-in person: their plans below it are brought up to date only by the page "Bring
your plans up to date" (`src/storage/upToDate.js`, drawn by `src/ui/upToDatePage.js` and
`src/v7/screens/UpToDateScreen.jsx`), and until it is pressed such a plan cannot be opened or saved
(`PlanNeedsUpdateError`). Guests are upgraded in memory and never asked.
`tests/migrations.test.js` enforces the contract: `SCHEMA_VERSION` must equal the last entry's `to`
and the chain must be contiguous from 1 — so you cannot bump without a step, or add a step without
bumping.

**When to add one.** When the SHAPE of a saved plan changes (a key renamed, moved or split), or when a
reader takes something from outside the plan's stored fields that must now be written down once instead
of worked out on every load. A new optional key that is read with a default needs no step.

**The procedure.** One release, one step, in this order:

1. Bump `SCHEMA_VERSION` by one in `src/storage/schema.js`.
2. Append ONE entry to `MIGRATIONS`: `{ to, name, ask, says, roots?, up(scenario, { now }) }`. `ask`:
   true when the step writes values the person has been tested with (they see the page and press once);
   false for a pure reshaping nobody would notice. `says`: what the step does, in plain words a person
   reads on the page (no code, no "schema", no "migration", no version numbers). `roots`: every new root
   key the step may add (the runner refuses any other). Never edit an entry that has shipped — plans in the
   wild have already been through it.
3. Add the reader's entry to the inventory in `src/storage/stated.js` (`INVENTORY`): what was read from
   outside the stored fields, where it is now written (`stored`), the reader that takes it, and which
   step wrote it — or, for a value that is ours to maintain (tax bands, the State Pension, market
   assumptions), why it is left following the app. Readers take the stored value first; the old
   inference stays only as the fallback for a plan not yet brought up to date, counted by
   `noteFallback` (tests/stated.test.js requires zero for every up-to-date plan).
4. Add a made-up plan of each kind at the new version to `tests/fixtures/stored/v<N>/` (and the old
   versions, if a new kind is added), and the before/after tests: every figure and every line of words a
   person sees is the same read from the old version and from the new one.
5. Regenerate the shape file with `UPDATE_SHAPE=1 npx vitest run tests/storedShape.test.js` and read
   the diff of `tests/fixtures/stored/shape-v<N>.json`: every key a writer puts into a plan is in it, and
   a key nobody meant to store fails the test.
6. If the step asks, update the page's words in `src/v7/copy/upToDate.js` and the lines in
   `statedLines` (stated.js), and add a signed-in journey with raw old-shape plans (as
   `e2e/signed-in/j28-plans-up-to-date.spec.js`).
7. Say what it does to saved plans in the release note's `effects{}`.

**No reverse steps.** There is no step down the chain, and none is added: an older bundle cannot run a
newer step's reverse, because it does not have that code, and a reverse would lose what the newer
version added. The way back is the copy the page offers to download first, and the guard below.

**Rules for every step** (the runner refuses a step that breaks the ones marked *enforced*, and
the plan is then left exactly as it was):

- Pure and synchronous. No storage, no DOM; the clock is the `now` passed in, never read.
- Patch paths; keep every key you do not know. Never rebuild an object from a fixed list of keys —
  the write-back is a full replace, so anything left out is gone for good. No root key may
  disappear, and only the root keys the entry names in `roots` may be added (*enforced*).
- Idempotent: run on its own output it changes nothing.
- Never touch `planDocument`, `planDocumentArchive`, `decisionTool.planOfRecord`,
  `decisionTool.planOfRecordArchive` or `decisionTool.history` (*enforced*). They are the record of
  what was committed; change how they are READ instead.
- **Never add, rename or remove a key inside `decisionTool.settings` of a plan that is locked or
  has records, nor inside `stressTool.settings` of a locked plan** (*enforced*). Those maps are what
  `decisionSettingsChecksum` and the stress run keys hash; move them and every recorded month shows as
  "under previous settings". Put new things beside them at the root (step 4: `stated`, `heldNow`).
- A step that throws abandons the whole chain for that plan: nothing is written, the plan opens as
  it is, and the page names it as one that cannot be brought up to date. There is no backup collection —
  this rule and the downloaded copy are the safety.

**Old tabs.** A tab left open across a deploy still runs the old code. Every save first reads the
stored plan's `schemaVersion`; if it is greater than the tab's `SCHEMA_VERSION` the save is refused
and the app shows "This plan was updated by a newer version of the app — reload the page". This
guard shipped in 6.15.0, so only bundles from 6.15.0 onward are protected: do not ship schema
version 2 until 6.15.0 has been live long enough for older tabs to have been closed.

**Agreements an older bundle cannot read (7.9.0).** 7.9.0 adds two kinds to a plan's `planAmendments`
list: `stress` and `confidence` ("I accept this risk" on a row of "Try the bad years"). Every write of
the list from 7.9.0 carries any kind it does not read, byte for byte. A 7.8.0 bundle does not: its keep
accept and keep withdraw on What you hold write the list with its `keep` entries only, so a 7.8.0 tab
left open across the 7.9.0 deploy — or a redeploy of the 7.8.0 build — drops every `stress` and
`confidence` entry on that plan, with no message. The guard above cannot stop it: a 7.8.0 tab reads
only `schemaVersion`, and raising it for a new optional key would write every plan on load. This is an
accepted risk: it needs a locked plan with a kept line, a 7.8.0 tab still open after the deploy (the
`sw.js` kill switch means no cached bundle outlives a reload), and a keep accept or withdraw in that
tab. What is lost is a note the person can make again from the panel; nothing about the plan changes.
Roll 7.9.0's surfaces back with the switches only (`rules.js STRESS`, all false; `AMENDMENT_KINDS =
['keep']` hides the new entries on read and still carries them on write) — never by redeploying the
7.8.0 build once such entries exist.

**Still done the old way** (worked out on load, outside the chain): the plan's start year
(`PlanTiming.pinTiming`, written back by `StressRepository.loadStressDBAsync` since 6.14.0 — it
depends on today's date and the Budget's age, so it cannot be a pure step), the "Declining with
age" spending bake, and the merge of default Stress settings.

## How users see it

- The "What's new" pop-up appears once per announced release, after the app has loaded. Signed-in
  users: the last version seen is stored on their profile (`users/{uid}/profile/settings.lastSeenVersion`),
  so it is once across devices; guests: in this browser (`localStorage pt_lastSeenVersion`).
  First-time visitors and brand-new accounts never see it (nothing to compare): their marker is set
  to the current version silently. Flip `ANNOUNCE_TO_FIRST_VISIT_GUESTS` in index.html to change
  that for guests. Reading the What's new page also counts as seen. The header chip shows a dot
  while an announced release is unseen.
- Strategies → Background → **What's new** lists every release; the header chip and the mobile
  "More" sheet link to it.
- There is no live "new version available" banner: the service worker is not registered (a legacy
  registration is asked to update at boot, which fetches the kill switch and removes it), so a reload fetches the new bundle. A banner would need a
  registered worker or a `version.json` poll — out of scope for now.
