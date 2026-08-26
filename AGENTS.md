# AGENTS.md — h5p-js-testing-shared

Orientation for anyone (human or AI agent) working in or *with* this package. Read this
first, then follow the links into [`docs/`](./docs/README.md) for detail.

> ⚠️ **Experimental — for now.** The shape, name, and API of this package are not stable
> and may change. It's the current best home for shared H5P JS test tooling; treat it as a
> living experiment, not a frozen contract.

## What this package is

`h5p-js-testing-shared` is a **plain npm package** (consumed over a GitHub URL) that gives
every H5P content-type library **one shared JS testing toolkit** instead of each repo
copy-pasting its own. It is **not** a real H5P library — it never ships to the H5P hub.

It provides three things:

1. **A harness** for running *legacy global-IIFE* H5P scripts (the concatenated,
   `H5P.*`-globals-reading files with no build step) inside Node + jsdom.
2. **Generic mocks** for the H5P-internal collaborators those scripts need
   (`H5P.EventDispatcher`, `H5PEditor.Presave`).
3. **Contract suites** that assert the shared surface, plus a `loadRealCore()` helper — so
   the *same* assertions run against the mocks (fast, offline) **and** the real H5P core
   (integration), proving the mocks are a faithful stand-in.

Future: shared **Playwright page-object models** for e2e will live here too, under a
dedicated subpath.

## The mental model (read this)

There are **three test tiers**. Know which one you're writing:

| Tier | Runs against | Speed / deps | Command |
|---|---|---|---|
| **unit** | **mocks** (from this package) | fast, offline, `npm install` only | `npm test` / `test:unit` |
| **integration** | the **real** H5P core JS | needs the real packages installed | `test:integration` |
| **e2e** | the full player in a browser | slow, Playwright (future) | `test:e2e` |

The single most important idea: **mock↔real parity is proven once, here.** Content types
consume the mocks and *trust* that guarantee — they write **mock-based unit tests** and do
**not** re-run the generic parity check. See
[docs/03-contracts-and-parity.md](./docs/03-contracts-and-parity.md).

## The public surface (what you import)

```js
const {
  createHarness,        // (libRoot) => { resetGlobals, loadScript, createTitle, jQuery, LIB_ROOT }
  makeEventDispatcher,  // generic mock: H5P.EventDispatcher
  makePresaveStub,      // generic mock: H5PEditor.Presave
  contracts,            // { eventDispatcher, presave } — runner-agnostic contract factories
  loadRealCore          // ({ eventDispatcher?, presave? }) => { …, found } — resolves the real core
} = require('h5p-js-testing-shared');
```

## Golden rules

1. **Pick the right tier.** Generic collaborators (`EventDispatcher`, `Presave`) → mock in
   unit. Your *own* module against the real core → integration. Full render → e2e.
2. **Don't duplicate parity.** Never re-test "does the mock match real" in a content type.
   If a mock is missing behavior you need, **grow the contract *here*** (mock + contract +
   parity together), not a one-off test in the content type.
3. **Keep the harness runner-agnostic.** No Mocha/Chai/Sinon inside `src/` — tests inject
   `{ describe, it, expect }` into the contract factories.
4. **Keep the exported surface small and low-DOM-first.** Add on demand.
5. **Standalone-first.** A content type's `npm install && npm test` (unit) must pass with no
   monorepo and no real core at run time.
6. **Pin dependencies.** Consume the real core and this package via pinned GitHub refs
   (commit/tag preferred; a branch is the loose interim). See
   [docs/04-real-core-and-consumption.md](./docs/04-real-core-and-consumption.md).

## Where to look

- **New here / need the concepts:** [docs/README.md](./docs/README.md) (start there).
- **Why the tests look like this** (global-IIFE, load-time vs. construction-time globals, the
  stub catalogue, unit vs. integration on one file):
  [docs/07-testing-legacy-code.md](./docs/07-testing-legacy-code.md) — **read this before your
  first content type.**
- **Adding tests to a new content type (MultiChoice, Drag, …):**
  [docs/05-adding-a-content-type.md](./docs/05-adding-a-content-type.md).
- **Something surprised you:** [docs/06-gotchas-and-field-notes.md](./docs/06-gotchas-and-field-notes.md)
  — and **add to it** when you learn something.

## Working agreements for updating these docs

- These docs are **permanent, living records**. When a pattern changes or a new type teaches
  us something, **update the relevant doc in the same change** — don't let the code and docs
  drift.
- New surprises → append to the **field notes** ([06](./docs/06-gotchas-and-field-notes.md)).
- New reusable stub/contract → document it in [02](./docs/02-shared-harness.md) /
  [03](./docs/03-contracts-and-parity.md) and add it to the guide's checklist.

