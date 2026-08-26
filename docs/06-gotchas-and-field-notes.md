# 06 · Gotchas & field notes

An **append-only log** of surprises hit while building these tests and how they were solved.
Add an entry whenever a new content type (or a new agent) trips over something. Newest at the
top of each section is fine. Each entry: **symptom → cause → fix**.

---

## Harness / globals

### The real EventDispatcher reads `H5P.Event` off the global

- **Symptom:** integration tests fail with `TypeError: H5P.Event is not a constructor` inside
  the real `h5p-event-dispatcher.js`, but only when a spec that uses the mock harness ran
  first.
- **Cause:** the harness loads legacy files with `vm.runInThisContext`, so a file's top-level
  `var H5P` becomes the **global** `H5P`, and the real dispatcher's `trigger()` reads
  `global.H5P.Event` **dynamically**. The mock harness's `resetGlobals()` swaps `global.H5P`
  for a fresh mock (no `.Event`), clobbering it for a later real-dispatcher test.
- **Fix:** in the spec that exercises the **real** dispatcher, reinstall the real namespace
  before each test. `loadRealCore()` returns it as `real.H5P`:
  ```js
  beforeEach(() => { if (real.H5P) global.H5P = real.H5P; });
  ```
  This makes the suite order-independent. It reflects reality: H5P *is* a browser global, so
  testing the real dispatcher legitimately requires a global `H5P` carrying `Event`.

### `resetGlobals()` creates fresh objects each call

- Deliberate — call it in `beforeEach` so no state leaks between tests. Anything you attach to
  `global.H5P` in one test is gone next test unless you re-attach it.

### jsdom is registered lazily

- Importing the package for just the mocks/contracts does **not** pull jsdom. jsdom + jQuery
  are only initialized when you call `createHarness(...)`. Non-DOM specs (pure leaf modules)
  don't need it.

---

## Mocks vs. real drift

### The Presave mock lacked `validateScore` until MultiChoice needed it

- **Symptom:** `H5P.MultiChoice`'s shipped `presave.js` calls
  `H5PEditor.Presave.validateScore(score)`; the harness mock had no such member, so a
  naive local stub would have been the easy (wrong) fix.
- **Cause:** `makePresaveStub()` was built against TrueFalse's `presave.js`, which never
  calls `validateScore`. The member exists on the **real** `Presave` (a static that
  throws `exceptions.InvalidMaxScoreException` for a negative/non-integer score) but was
  simply never modeled.
- **Fix:** grew it in the **shared** mock + contract (not a MultiChoice-local stub) per
  [03 · Contracts & parity](./03-contracts-and-parity.md): added `validateScore` (and the
  matching `exceptions.InvalidMaxScoreException`) to `src/mocks.js`, added assertions to
  `src/contracts/presave.contract.js`, and confirmed `test:integration` still passes
  against the real `h5p-editor-php-library` `Presave` — same drift shape as
  `InvalidContentSemanticsException` (mock hardcodes `.name`, real sets `.code`).
- **Takeaway:** a new content type calling a collaborator member the mock doesn't have
  yet is a signal to *grow the shared surface*, even if the immediately-obvious fix would
  be a one-line local stub.

### `InvalidContentSemanticsException` differs (name vs. code)

- **Symptom:** a unit test asserting `err.name === 'InvalidContentSemanticsException'` passes
  against the mock, but the real error has a different `.name`.
- **Cause:** the **mock** takes `(message)` and hardcodes `.name`; the **real** one takes
  `(name, message)` and sets `.code = 'H5P-P500'`.
- **Fix:** the shared contract asserts only "throwable with a string `.name`". If you need the
  real shape, assert `.code === 'H5P-P500'` in an **integration** test, not a unit test.

### `checkNestedRequirements(content, 'content.question')` — first segment is a label

- The **first** path segment (`content`) names the object you pass in; only the *remaining*
  segments are looked up as nested keys. Both mock and real behave this way. Easy to
  misread as `content.content.question`.

---

## Dependencies & consumption

### A bare `github:owner/repo` ref tracks the default branch

- No ref = the default branch tip = a **moving** pointer. npm freezes whatever it resolved in
  `package-lock.json`, so new pushes aren't picked up until you refresh the lock
  (`npm install <pkg>@github:...` again, or delete the lock entry). Prefer a commit/tag once
  stable. See [04](./04-real-core-and-consumption.md).

### `npm install` fails on a solo checkout with `"*"` for an unpublished package

- **Symptom:** `E404 … not found` for `h5p-*` on a standalone `npm install`.
- **Cause:** `"*"` is a **registry** range; these packages aren't published. Inside the
  monorepo they resolve via the `libraries/*` workspace symlink; a solo checkout has no such
  link and hits the registry.
- **Fix:** depend via a resolvable **GitHub URL** (pushed + public). Integration-only real-core
  deps can also be marked `optionalDependencies` so a solo unit install doesn't die on them.

### github spec bypasses the workspace symlink for that dependent

- When a package pins `github:…` for a name that's *also* a workspace member, npm fetches the
  GitHub copy nested under that dependent (while the root symlink to the workspace member
  still exists for others). Both resolve to the same content when the ref == local HEAD.

---

## Test-runner wiring

### Separate mocharc for unit vs. integration

- Mocha merges the CLI/`spec` glob with the config `spec`, so a single `.mocharc.json` can
  accidentally run both tiers. Use a dedicated `.mocharc.integration.json` and
  `mocha --config .mocharc.integration.json` to keep the tiers isolated.

### GitHub Actions sets `CI=true` automatically

- You don't need to export it — the integration hard-fail gate (`process.env.CI`) is active in
  Actions by default. Locally it's unset, so the same suite soft-skips when the real core is
  absent.

---

## DragQuestion-specific (widest global surface yet; webpack-built runtime file)

### The runtime file is webpack-built, but still Tier-2 (no build step needed to TEST it)

- **Symptom:** `H5P.DragQuestion-1.15` has a `webpack.config.js` and a `src/` directory
  (`src/drag-question.js`, `draggable.js`, `dropzone.js`, `drag-utils.js`), which looked
  like it might need a build step before the harness could load it — unlike TrueFalse/
  MultiChoice's hand-written single files.
- **Cause/observation:** `webpack.config.js`'s `entry`/`output` show it *builds*
  `src/drag-question.js` into `h5p-drag-question.js` **at the library root** — i.e. the
  checked-in root file (referenced directly by `library.json`'s `preloadedJs`, not a
  `dist/` path) IS the pre-built, minified bundle. It's still a plain global-IIFE with no
  ESM/CJS module wrapper — `vm.runInThisContext` evaluates it exactly like any other
  Tier-2 legacy file.
- **Fix:** no build step needed at test time — `loadScript('h5p-drag-question.js')` reads
  the already-built file straight off disk, same as every other content type. Documented
  as DQ-IMPL-01 in `behavior_spec.md` so a future agent doesn't re-investigate this. The
  **only** consequence of it being minified: reading the source to enumerate globals
  required de-minifying by hand (see the next entry) rather than skimming readable code.

### Enumerating globals from a minified bundle: load-time vs. render-time matters

- **Symptom:** naively stubbing every dependency listed in `library.json`
  (`H5P.JoubelUI`, `H5P.Components`, `jQuery.ui`, `H5P.Question`) as if they were all
  needed simultaneously would over-build the local stub set.
- **Cause/observation:** reading the minified IIFE line-by-line showed two distinct
  timings: (1) `H5P.jQuery`, `H5P.EventDispatcher`, and `H5P.Question` (specifically
  `H5P.Question.prototype`, via `DragQuestion.prototype = Object.create(H5P.Question.
  prototype)`) are read **while the script evaluates** — i.e. before
  `loadScript()` even returns, let alone before `new H5P.DragQuestion(...)`. (2)
  `H5P.JoubelUI.createTip` and `H5P.Components.Dropzone`/`Draggable` are only reached from
  `DropZone.appendTo`/`Draggable.attachElement`, which only run from
  `registerDomElements()` → `createQuestionContent()` — i.e. only when something actually
  renders. Construction-time-only specs (`getMaxScore`, `getScore`, `getCurrentState`,
  `getAnswerGiven`, `resetTask`, `getTitle`) never reach that code path.
- **Fix:** stubbed (1) as part of the shared harness / `installQuestionStub` (must exist
  before `loadScript`), and (2) as minimal render-time-only stand-ins
  (`installJoubelUIStub`/`installComponentsStub`) that exist so a *future* rendering spec
  doesn't throw on load, without needing to be behaviorally faithful today. Full
  drag-and-drop interaction stays e2e-only per the guide.
- **Takeaway for the next wide-surface type:** always split "read at script-load time"
  from "read at render/interaction time" — it changes what MUST be stubbed vs. what only
  needs to exist.
- **Promoted:** this is not a DragQuestion quirk — it is a general property of every
  global-IIFE file, and it is now documented as a first-class principle in
  [07 · Load-time vs. construction-time globals](./07-testing-legacy-code.md#3-load-time-vs-construction-time-globals).
  The entry above is kept as the worked DragQuestion example.

### `jQuery.ui` is a `library.json` dependency but is NEVER read directly by the bundle

- **Symptom:** the task brief for this port flagged `jQuery.ui` as part of the widest
  global surface yet, expecting a local stub for jQuery UI members.
- **Cause/observation:** grepping the de-minified bundle for jQuery UI usage found only
  one hint — `.data('uiDraggable')` inside a drag-stop handler — and it's accessed on
  whatever `H5P.Components.Draggable` returns, not on `H5P.jQuery` directly. Since
  `H5P.Components` is a runtime dependency this harness stubs wholesale (see previous
  entry), real jQuery UI is never actually exercised by unit specs.
- **Fix:** no local `jQuery.ui` stub was added. If a future spec needs to simulate real
  jQuery-UI-backed dragging (rather than stubbing `H5P.Components.Draggable` entirely),
  that's the signal it has crossed into e2e territory, not unit.

### `H5P.Question`'s `on`/`trigger` should be composed PER INSTANCE, not shared via the prototype

- **Symptom:** MultiChoice's `installQuestionStub()` creates ONE shared `EventDispatcher`
  instance and binds it onto the **prototype**'s `trigger`/`on`/`off` — meaning every
  `H5P.Question` instance in a test shares the same event bus. This happened to be
  harmless for MultiChoice's specs (one instance per test), but DragQuestion's
  constructor immediately wires several `this.on('resize', ...)` / `this.on('domChanged',
  ...)` listeners per instance, and some DragQuestion specs construct more than one
  instance in the same test (e.g. the `getScore` round-trip cases).
- **Fix:** DragQuestion's `installQuestionStub()` instead calls
  `EventDispatcher.call(this)` **inside the `H5P.Question` constructor function**, so
  each `new H5P.Question(...)` (and therefore each `new H5P.DragQuestion(...)`, via
  `H5P.Question.call(r, ...)`) gets its own isolated `handlers` object — matching how the
  real core's `H5P.Question` genuinely extends `H5P.EventDispatcher` per-instance. No
  shared-mock change needed; this is purely how the **local** stub composes the shared
  `EventDispatcher` mock. Worth backporting to MultiChoice's stub if a future MultiChoice
  spec ever constructs more than one instance per test.

### `getAnswerGiven()` can return a non-boolean truthy value

- **Symptom:** `expect(instance.getAnswerGiven()).to.equal(true)` failed with
  `AssertionError: expected 2 to equal true`.
- **Cause:** the shipped code is `this.answered = contentData && contentData.previousState
  !== undefined && ... && contentData.previousState.answers.length;` — never coerced to a
  boolean — and `getAnswerGiven` returns `this.answered || this.blankIsCorrect`. With a
  restored previous state of length `N`, `getAnswerGiven()` returns `N` (truthy, but not
  literally `true`).
- **Fix:** asserted the exact value (`.to.equal(2)`) plus `Boolean(...)` separately,
  rather than loosening the assertion to `.to.be.ok` — documented as DQ-IMPL-05 in
  `behavior_spec.md` so the quirk stays visible instead of silently reappearing if
  someone "fixes" the assertion to be more lenient.

### presave.js's `multiple`-element scoring can under/over-count vs. the runtime's own logic

- **Symptom:** while writing `H5P.DragQuestion.scoring`'s `calculateMaxScore` (mirroring
  the real `calculateMaxScore` in the bundle) alongside `presave.js`'s own inline
  max-score computation, the two disagreed for a `multiple` element accepted by more than
  one correct drop zone.
- **Cause:** `presave.js` weights a `multiple` element's contribution by
  `correctDropZones.length` (the **whole** sparse array's length — effectively the count
  of *distinct draggable ids* referenced anywhere across all drop zones' `correctElements`),
  not `correctDropZones[elementIndex].length` (that specific element's own correct-zone
  count). The runtime's `calculateMaxScore`, in contrast, correctly uses the per-element
  count. This is a genuine presave↔runtime `maxScore` divergence inherited from the
  shipped code.
- **Fix:** did **not** "fix" it — documented as DQ-IMPL-03, with a unit test on each side
  (`presave.spec.js`'s `multipleElement` case vs. `scoring.spec.js`'s `calculateMaxScore`
  "multiple" case) so the divergence is pinned and visible, not silently patched over.
  Analogous in spirit to MultiChoice's `Math.max(...,1)` quirk (MC-IMPL-01) but a distinct
  root cause — worth checking for in any future "list of ids referenced elsewhere" scoring
  logic.

### DragQuestion's upgrade 1.13 does NOT strip HTML from the title (unlike MultiChoice's)

- **Symptom:** by analogy with MultiChoice's upgrade step that derives
  `metadata.title` from a `question` field (stripping HTML tags via a jQuery `.text()`
  round-trip, MC-UPG-06), it would be easy to assume DragQuestion's equivalent step
  (`upgrades[1][13]`, deriving `metadata.title` from `question.settings.questionTitle`)
  does the same.
- **Cause:** reading the actual code shows it just assigns
  `metadata.title = parameters.question.settings.questionTitle` verbatim — no stripping,
  and (unlike MultiChoice) no fallback to an existing `extras.metadata.title` or a
  default string when `question.settings` is absent.
- **Fix:** wrote the test (`DQ-UPG-04`) to assert the **actual**, HTML-preserving,
  no-fallback behavior, and called out the divergence from MC-UPG-06 explicitly in
  `behavior_spec.md` rather than assuming parity across sibling content types just
  because the step numbers/purposes look similar.

---

## MultiChoice-specific (DOM-heavy, extra globals)

### A workspace member can safely depend on the shared package by semver, not just `github:`

- **Symptom:** the guide recommends pinning `h5p-js-testing-shared` via a GitHub URL for
  standalone-safety, but doing that for a *new* workspace member (`H5P.MultiChoice-1.16`
  had no `package.json` yet) would fetch a **separate** nested copy over the network
  (see "github spec bypasses the workspace symlink" above) — undesirable/flaky in an
  offline dev sandbox.
- **Fix:** inside this monorepo, a plain semver range (`"h5p-js-testing-shared": "^0.1.0"`,
  matching the workspace package's own version) resolves through the root
  `libraries/*` workspace symlink with **no network call** — the same mechanism
  `h5p2l-multi-choice`/`h5p2l-true-false` already rely on. A solo checkout would still need
  the GitHub URL (documented in the "npm install fails on a solo checkout" entry above);
  note the tradeoff in your `package.json` if you make this choice.

### `H5P.MultiChoice`'s `presave.js` needed a mock member TrueFalse never touched

- See "The Presave mock lacked `validateScore`" above — the concrete instance of the
  "second content type independently exercises the shared surface" scenario the guide
  anticipated (`docs/05-adding-a-content-type.md`'s MultiChoice worked notes).

### No upstream `.h5p` sample package to extract fixtures from

- **Symptom:** TrueFalse's fixtures are extracted from real `tf_*.h5p` packages
  (`tests/fixtures/content/*.json`); no equivalent existed for MultiChoice in this
  workspace.
- **Fix:** hand-authored `tests/fixtures/content/*.json` matching the current
  `semantics.json` shape as closely as possible (full `UI`/`behaviour`/`tipsAndFeedback`
  trees), and noted the provenance difference directly in `tests/behavior_spec.md`'s
  fixtures table so it doesn't get mistaken for an extracted package later.

### Extract-to-leaf doesn't have to rewire the shipped file

- **Symptom:** the guide's Step 5 describes extracting trapped logic (scoring, here) into
  an additive leaf module the legacy file "consumes... via the global namespace" — which
  reads like it requires editing `js/multichoice.js`'s internals to call the new leaf.
- **Cause/observation:** re-checking `H5P.TrueFalse`'s own precedent
  (`scripts/h5p-true-false-scoring.js`) showed its shipped `h5p-true-false.js` does **not**
  actually call into `H5P.TrueFalse.scoring` — the leaf exists in parallel, independently
  unit-tested, without the main class being rewired to consume it.
- **Fix:** followed the same lower-risk pattern for `js/multichoice-scoring.js`
  (`H5P.MultiChoice.scoring`): added to `library.json`'s `preloadedJs` **after** the main
  script (purely additive — the main constructor function already exists by then, so
  attaching `.scoring` as a static property can't clobber it), but left
  `js/multichoice.js`'s own `calcScore`/`calculateMaxScore` untouched. If/when the shipped
  code is refactored to actually delegate to the leaf, re-tier `MC-IMPL-02` in
  `behavior_spec.md` from "extracted (parallel)" to "wired".

### `H5P.Question` is read both as an instance base AND for its statics

- **Symptom:** stubbing `H5P.Question` as just a constructor with prototype methods
  isn't enough — `js/multichoice.js` also reads
  `H5P.Question.determineOverallFeedback` and `new H5P.Question.ScorePoints()` directly
  off the **constructor function**, not the instance.
- **Fix:** the local stub in `tests/setup/h5p-globals.js` attaches both prototype methods
  (`setIntroduction`, `addButton`, `trigger`/`on`/`off` via the shared `EventDispatcher`
  mock, etc.) **and** the two static members, mirroring how `H5P.Question` actually
  extends `H5P.EventDispatcher` in the real core.

---

## Template for a new entry

```md
### <short title>

- **Symptom:** what you saw.
- **Cause:** why it happened.
- **Fix:** what to do (with a snippet if useful).
```

