# 02 · The shared harness

Legacy H5P content types are **global-IIFE** scripts: concatenated files with no build step
that read `H5P.*` globals at load time and *assign* their result back onto those globals.
Nothing is `import`ed or `module.exports`ed. For example:

```js
// h5p-true-false.js
H5P.TrueFalse = (function ($, Question) { /* … */ })(H5P.jQuery, H5P.Question);
// answer-group.js
H5P.TrueFalse.AnswerGroup = (function ($, EventDispatcher) { /* … */ })(H5P.jQuery, H5P.EventDispatcher);
```

To test these in Node you must **build the globals first, evaluate the file, then read the
result off the global namespace.** The harness automates exactly that.

> This doc is the **API reference** for the harness. For the reasoning behind it — why
> `require()` can't work, and the critical distinction between globals read at **load time**
> vs. **construction time** vs. **render time** — read
> [07 · Testing legacy code](./07-testing-legacy-code.md) first.

## `createHarness(libRoot)`

The harness cannot know your library's root, so it's a factory bound to it:

```js
const path = require('path');
const { createHarness } = require('h5p-js-testing-shared');

const harness = createHarness(path.resolve(__dirname, '..', '..')); // your library root
const { resetGlobals, loadScript, createTitle, jQuery, LIB_ROOT } = harness;
```

What it does:

- **Registers a real DOM (jsdom)** on `global` — lazily, once. Importing the package for just
  the mocks/contracts never pulls jsdom.
- **Wires real jQuery** onto `H5P.jQuery` (jQuery is public/MIT and runs on jsdom, so we use
  the real thing — an exact `$.extend(true, …)` deep-merge and real DOM behaviour).
- Returns the helpers below.

### `resetGlobals()`

(Re)builds a fresh fake namespace on `global`. Call it in `beforeEach` so no state leaks
between tests. It installs:

```js
global.H5P        = { jQuery, EventDispatcher: makeEventDispatcher(), createTitle };
global.H5PUpgrades = {};
global.H5PPresave  = {};
global.H5PEditor   = { Presave: makePresaveStub() };
```

### `loadScript(relPath)`

Reads a file relative to `libRoot` and evaluates it against the current globals via
`vm.runInThisContext`. Returns nothing — you read the result off `global.*` afterward:

```js
resetGlobals();
loadScript('upgrades.js');
const upgrades = global.H5PUpgrades['H5P.TrueFalse'];
```

> ⚠️ **Gotcha:** because `loadScript` uses `vm.runInThisContext`, a file's top-level
> `var H5P` becomes the **global** `H5P`. This matters when mixing the real core with the
> mock harness — see [06 · Gotchas](./06-gotchas-and-field-notes.md#the-real-eventdispatcher-reads-h5pevent-off-the-global).

## The generic mocks

These are the reusable, type-agnostic stubs. They carry **no** test-runner dependency.

### `makeEventDispatcher()`

Minimal `H5P.EventDispatcher`: `on` / `off` / `trigger`. `trigger` hands listeners an
event-shaped object with `.data` (matching the real `H5P.Event.data`) plus a convenience
`getData()`.

```js
const { makeEventDispatcher } = require('h5p-js-testing-shared');
const EventDispatcher = makeEventDispatcher();
const ed = new EventDispatcher();
ed.on('checked', e => { /* e.data */ });
ed.trigger('checked', { value: true });
```

Scope: only the shared subset. Real-only extras (`once`, wildcard `*`, `newListener`,
TypeError on a non-function listener) are **not** mocked — they aren't part of the shared
contract. If you need one, [grow the contract](./03-contracts-and-parity.md).

### `makePresaveStub()`

Stub for `H5PEditor.Presave` exposing the members every `presave.js` reads:
`checkNestedRequirements(content, 'content.question')`, `validateScore(score)`, and
`exceptions.{InvalidContentSemanticsException, InvalidMaxScoreException}`.

> **Documented drift:** the mock's `InvalidContentSemanticsException(message)` hardcodes
> `.name = 'InvalidContentSemanticsException'`; the **real** one takes the *name* first and
> sets `.code = 'H5P-P400'`/`'H5P-P500'`. The shared contract asserts only what both honor.
> If your content type cares about the real exception shape, pin it in an **integration**
> test (see TrueFalse's `presave-real.spec.js`).
>
> `validateScore` was added when `H5P.MultiChoice`'s `presave.js` needed it (TrueFalse never
> called it) — grown here, in the shared mock + contract, rather than stubbed per-repo.

## Per-type stubs stay in the content type

Anything specific to one content type (e.g. `H5P.TrueFalse.Answer`) does **not** live in this
package. Each library layers its own type stub in `tests/setup/` on top of the shared
harness. Keep this package generic.

## What the harness deliberately does *not* do

- It does not run a full content-type lifecycle or render — that's e2e.
- It does not bundle Mocha/Chai/Sinon — the consuming repo provides its runner.
- It does not import the real H5P runtime — that's the integration tier via `loadRealCore`.

