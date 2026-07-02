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

## Template for a new entry

```md
### <short title>

- **Symptom:** what you saw.
- **Cause:** why it happened.
- **Fix:** what to do (with a snippet if useful).
```

