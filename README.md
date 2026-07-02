# h5p-js-testing-shared

> ⚠️ **Experimental — for now.** This is an experiment in centralizing shared H5P JS test
> tooling. The shape, name, and API are not stable and may change or be replaced. Don't
> depend on it for anything critical yet.

Shared JS testing package for H5P content-type libraries. **Not a real H5P library** —
it is a plain npm package consumed over a GitHub URL as a **devDependency**.

Consume it:

```jsonc
// in a content type's package.json devDependencies
"h5p-js-testing-shared": "github:h5p/h5p-js-testing-shared"
```

```js
const {
  createHarness,          // structural Tier-2 harness (jsdom + real jQuery + resetGlobals + loadScript)
  makeEventDispatcher,    // generic mock: H5P.EventDispatcher
  makePresaveStub,        // generic mock: H5PEditor.Presave
  contracts,              // runner-agnostic mock↔real contract suites
  loadRealCore            // resolve the real core (h5p-js-library / h5p-editor-php-library)
} = require('h5p-js-testing-shared');
```

## What's here

- **Harness** (`src/harness.js`) — `createHarness(libRoot)` registers jsdom once, wires the
  real jQuery onto `H5P.jQuery`, and returns `{ resetGlobals, loadScript, createTitle, jQuery }`
  for evaluating legacy global-IIFE scripts in Node.
- **Mocks** (`src/mocks.js`) — `makeEventDispatcher()` and `makePresaveStub()`: the generic,
  type-agnostic collaborator stubs every legacy content type needs.
- **Contracts** (`src/contracts/`) — runner-agnostic `(getImpl, { describe, it, expect })`
  factories asserting the shared surface. Run them against the mock (unit) and the real core
  (integration) to prove the mock is a faithful stand-in.
- **`loadRealCore`** (`src/load-real-core.js`) — presence-gated resolver for the real core
  packages (soft-skip locally, hard-fail in CI).

## Where parity lives (the point of this package)

Generic mock↔real parity is verified **here, once** (`npm run test:integration`), against the
real `h5p-js-library` / `h5p-editor-php-library`. Content types consume the mocks via this
package and **trust** that guarantee — they write mock-based unit tests and do **not** re-run
the generic parity check. New real behavior a mock lacks → **grow the contract here**, not a
per-repo test.

## Scripts

| Script | Runs |
|---|---|
| `npm test` / `npm run test:unit` | contracts against the **mocks** (offline) |
| `npm run test:integration` | contracts against the **real** core (github devDeps) |

## Future

Shared **Playwright page-object models** will be added under a dedicated subpath
(`h5p-js-testing-shared/playwright`) so the Node harness stays dependency-light.

