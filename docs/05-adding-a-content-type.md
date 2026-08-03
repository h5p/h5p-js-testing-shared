# 05 · Adding tests for a new content type

The how-to guide. Use it when bringing a new legacy content type (MultiChoice, DragQuestion,
Question, …) under test. Keep it open alongside [06 · Gotchas](./06-gotchas-and-field-notes.md).

> This guide is for **Tier-2 legacy global-IIFE** libraries (no build step, read `H5P.*`
> globals). Build-based ("modern") libraries follow a different setup.

## Prerequisites

- Node 18+.
- The content type's repo checked out (or a workspace copy).
- Know the three tiers ([01](./01-test-tiers.md)) and the parity rule ([03](./03-contracts-and-parity.md)).

## Step 0 — Write down the durable expectations first

Before any code, capture *what must always be true* in a `tests/behavior_spec.md`, tiered by
**durability** (not by test type):

- `Invariant` / `Contract` / `Property` — durable truths (survive a rewrite).
- `Impl-detail` — coupled to current structure; expected to be discarded on rewrite.

Bind each expectation to the test(s) that prove it, and note when a `Contract` is proven only
against a **mock** (it needs an integration binding to be fully honored). This becomes your
map of what to build and what's still missing.

## Step 1 — Scaffold the test setup

Standard layout:

```
<library>/
  tests/
    behavior_spec.md
    setup/h5p-globals.js        # wires the shared harness + this type's stubs
    unit/*.spec.js
    integration/*.spec.js       # optional: your own modules vs. the real core
    fixtures/                   # real params extracted from .h5p packages + minimal factories
  .mocharc.json                 # spec: tests/unit/**, require: tests/setup/h5p-globals.js
  .mocharc.integration.json     # spec: tests/integration/**
```

`package.json` devDependencies (minimum): `mocha`, `chai`, `jquery`, `jsdom`, `global-jsdom`,
`c8`, and `h5p-js-testing-shared` (the harness). Add `h5p-editor-php-library` /
`h5p-js-library` only if you write your own integration tests against the real core. Scripts:

```jsonc
"test": "npm run test:unit",
"test:unit": "mocha",
"test:integration": "mocha --config .mocharc.integration.json"
```

## Step 2 — Wire the harness + your type-specific stubs

`tests/setup/h5p-globals.js` binds the **shared** harness to your library root and layers
**only** this type's collaborator stubs on top:

```js
const path = require('path');
const { createHarness } = require('h5p-js-testing-shared');

const LIB_ROOT = path.resolve(__dirname, '..', '..');
const { jQuery, resetGlobals, loadScript } = createHarness(LIB_ROOT);

// --- type-specific stub(s) stay local to this repo ---
function installAnswerStub() {
  global.H5P.MultiChoice = global.H5P.MultiChoice || {};
  global.H5P.MultiChoice.SomeCollaborator = /* … */;
}

resetGlobals();                 // establish base globals on require
module.exports = { jQuery, LIB_ROOT, resetGlobals, loadScript, installAnswerStub };
```

Generic stubs (`EventDispatcher`, `Presave`) come from the harness. **Do not** copy them here.

## Step 3 — Triage the files (easiest & most durable first)

Order your work to get value fast:

1. **Pure transforms — no DOM/jQuery:** `upgrades.js` (version migrations), `presave.js`
   (validation/maxScore). These are the cleanest wins and durable `Contract`s.
2. **Event-wired logic (mock `EventDispatcher`):** selection/mutual-exclusion/checking logic.
3. **DOM-touching logic (real jQuery on jsdom):** element creation, class toggles.
4. **Trapped logic → extract-to-leaf** (Step 5).

For each: `resetGlobals()` → (install type stubs) → `loadScript('the-file.js')` → read the
result off `global.*` → assert.

## Step 4 — Write mock-based unit tests

Use the mocks for H5P-internal collaborators; assert behavior, not structure where possible.

```js
const { resetGlobals, loadScript } = require('../setup/h5p-globals');

beforeEach(() => { resetGlobals(); loadScript('presave.js'); });

it('yields {maxScore: N} for valid content', () => {
  const presave = global.H5PPresave['H5P.MultiChoice'];
  let result; presave(validContent, d => { result = d; });
  expect(result).to.deep.equal({ maxScore: /* … */ });
});
```

Remember: you're testing against the **mock** here. That's correct — generic mock↔real parity
is proven centrally (see [03](./03-contracts-and-parity.md)).

## Step 5 — Extract-and-test when logic is trapped

When valuable logic is locked behind a runtime-coupled constructor (e.g. scoring inside DOM
event handlers), don't fight the harness:

1. Extract the pure logic into a **new leaf module** (`js/scoring.js`) exporting plain
   functions.
2. Have the legacy file consume it via the global namespace (assign onto
   `H5P.MultiChoice.scoring`) — **additive**, introduces no new load-order requirement, and
   doesn't break H5P's concat model.
3. Unit-test the leaf directly with zero H5P mocking.

Prefer harness-based tests of shipped code first; extract only where the harness leaves a real
gap.

## Step 6 — (Optional) integration tests for your OWN modules

If your module depends on a *real* collaborator in a way the contract doesn't cover (e.g. the
real `Presave` exception shape), add `tests/integration/*.spec.js` that swaps the mock for the
real implementation via `loadRealCore`, presence-gated (soft-skip local, hard-fail CI). See
TrueFalse's `presave-real.spec.js` for the pattern. **Do not** re-run the generic parity
suite here — that lives in this package.

## Step 7 — CI

Run `test:unit` on every PR (offline). If you added an integration tier, run
`test:integration` in a job that installs the pinned real core and sets `CI=true` so a missing
dep hard-fails.

---

## Worked notes: MultiChoice (DOM-heavy, extra globals)

MultiChoice is meaningfully harder than TrueFalse — record what you learn in
[06](./06-gotchas-and-field-notes.md). Known deltas going in:

- **Extra globals** beyond TrueFalse: `H5P.Question` (base class), `H5P.JoubelUI`, and
  `H5P.Components.*` (the runtime UI component library — note: *unrelated* to this testing
  package despite the name). Enumerate precisely which members are read at load time; add
  minimal stubs in `tests/setup/`.
- **DOM/jQuery-heavy:** most logic is entangled with rendering and event handlers. Expect to
  lean on **extract-to-leaf** (Step 5) for scoring/answer-checking, and to keep full-render
  assertions in e2e.
- **Start pure:** `upgrades.js` and `presave.js` first for quick, durable coverage before
  touching the main constructor.
- **Second validator for the shared surface:** MultiChoice's `presave.js` also calls
  `checkNestedRequirements`, and it constructs an `EventDispatcher` — so it independently
  exercises the shared mocks/contracts. If it needs a collaborator behavior the mock lacks,
  **grow the contract in this package** ([03](./03-contracts-and-parity.md)) rather than
  stubbing locally.

## Worked notes: DragQuestion (widest global surface; webpack-built runtime file)

DragQuestion has the widest global surface ported so far. Full details in
[06](./06-gotchas-and-field-notes.md)'s "DragQuestion-specific" section — summary:

- **The runtime file is a webpack-built, minified bundle** (`h5p-drag-question.js`,
  built from `src/drag-question.js` per `webpack.config.js`) — but it's still checked in
  as a plain global-IIFE with no build step required to load it in the harness. Confirm
  this for any future content type with its own `webpack.config.js`/`src/`: check whether
  `library.json`'s `preloadedJs` points at the checked-in root file (pre-built, Tier-2) or
  a `dist/` path expected to be regenerated (a different story).
- **Load-time vs. render-time globals matter.** `H5P.jQuery`/`H5P.EventDispatcher`/
  `H5P.Question` are read while the script *evaluates* (so they must exist before
  `loadScript()`, not just before construction); `H5P.JoubelUI`/`H5P.Components` are only
  reached from the DOM-render path (`registerDomElements`). Construction-time-only unit
  specs never need the latter to be behaviorally faithful — just present enough not to
  throw if a future spec reaches them.
- **A `library.json` dependency doesn't guarantee a direct global read.** `jQuery.ui` is
  listed as a dependency but the bundle never reads it directly — it's presumably used
  internally by whatever `H5P.Components.Draggable` does at runtime, which this harness
  stubs wholesale. Don't assume every `preloadedDependencies` entry needs its own local
  stub; verify by reading what the file under test actually touches.
- **Compose collaborator mocks per-instance where the shipped code constructs more than
  one.** DragQuestion wires several `this.on(...)` listeners per `H5P.Question` instance
  and some specs construct multiple instances per test — its `H5P.Question` stub calls
  `EventDispatcher.call(this)` inside the constructor (not shared via the prototype) to
  avoid cross-instance listener leakage.
- **Sibling content types can diverge in similar-looking upgrade/presave logic.** Don't
  assume parity with MultiChoice's equivalent step just because the step number/purpose
  looks similar — DragQuestion's title-metadata upgrade step does NOT strip HTML (unlike
  MultiChoice's), and its presave `multiple`-element scoring has its own, distinct
  quirk from MultiChoice's `Math.max(...,1)` one. Verify by reading the actual code.

## Checklist

- [ ] `behavior_spec.md` with tiered, bound expectations.
- [ ] `tests/setup/h5p-globals.js` uses `createHarness`; only type-specific stubs are local.
- [ ] Pure files (`upgrades`, `presave`) covered by unit tests first.
- [ ] Trapped logic extracted to additive leaf modules where needed.
- [ ] `npm test` passes **standalone & offline**.
- [ ] (If applicable) integration tests for your own modules vs. real core, presence-gated.
- [ ] New collaborator needs folded into the shared mock + contract, not stubbed per-repo.
- [ ] New surprises appended to [06 · Gotchas](./06-gotchas-and-field-notes.md).

