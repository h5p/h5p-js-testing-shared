# 07 · Testing legacy code

Docs [01](./01-test-tiers.md)–[03](./03-contracts-and-parity.md) tell you *which tier* a test
belongs to and *what* the harness gives you. This doc answers the question underneath both:
**why do H5P content-type tests look like this at all?**

The short answer: these libraries predate JS modules. Their structure dictates the shape of
every test you will write. Once you understand that structure, the harness stops looking like
ceremony and starts looking like the minimum viable adapter.

Read this before writing tests for a content type that has none yet.

---

## 1. What "legacy global-IIFE" actually means

A modern JS library exports things. A legacy H5P content type **assigns things to globals**.
There is no `import`, no `export`, no `module.exports`, and — for hand-written types — no
build step. Each file is an IIFE that *reads* collaborators off the `H5P` namespace and
*writes* its result back onto that same namespace:

```js
// scripts/h5p-true-false.js
H5P.TrueFalse = (function ($, Question) {
  // …
})(H5P.jQuery, H5P.Question);
```

```js
// scripts/h5p-true-false-answer-group.js
H5P.TrueFalse.AnswerGroup = (function ($, EventDispatcher) {
  // …
})(H5P.jQuery, H5P.EventDispatcher);
```

`library.json`'s `preloadedJs` lists these files in order; the H5P player concatenates and
serves them, and the browser evaluates them top to bottom against one shared `window.H5P`.
That ordering *is* the dependency system.

### Why `require()` cannot work

```js
const TrueFalse = require('../scripts/h5p-true-false.js'); // ← undefined
```

Three separate reasons:

1. **Nothing is exported.** There is no `module.exports`, so `require` yields `{}`.
2. **The globals must exist first.** The IIFE's arguments are evaluated *at call time* —
   `H5P.jQuery` and `H5P.Question` are read the instant the file runs. If `H5P` is undefined,
   the file throws before it defines anything.
3. **The result lands on a global, not a return value.** Even if it loaded, the thing you
   want is at `global.H5P.TrueFalse`, not in `require`'s return.

So the harness inverts the usual order.

---

## 2. The load sequence: build globals → evaluate → read back

Every unit spec for a legacy file follows the same three beats:

```js
// 1. BUILD — install the namespace the file expects to find
resetGlobals();          // H5P.jQuery, H5P.EventDispatcher, H5PEditor.Presave, H5PUpgrades, H5PPresave
installQuestionStub();   // per-type collaborators (see §5)

// 2. EVALUATE — run the file against those globals
loadScript('js/multichoice.js');

// 3. READ BACK — pick the result off the global namespace
const MultiChoice = global.H5P.MultiChoice;
```

`loadScript` is deliberately tiny — it is just "read the file, eval it in this context":

```js
function loadScript(relPath) {
  const abs = path.resolve(LIB_ROOT, relPath);
  const code = fs.readFileSync(abs, 'utf8');
  vm.runInThisContext(code, { filename: abs });
}
```

That's the whole trick. `vm.runInThisContext` evaluates the source with the *current* Node
globals as its global object, which is exactly the environment the browser would have given
it after the player concatenated the files.

### Isolation between tests

Because the file mutates shared global state, tests leak into each other unless you rebuild
the namespace. Always:

```js
beforeEach(function () {
  resetGlobals();   // fresh H5P, H5PUpgrades, H5PPresave, H5PEditor every test
  // …re-install per-type stubs, re-load the script
});
```

`resetGlobals()` constructs **new** objects each call (new `EventDispatcher` class, new
`Presave` stub) — it does not clear the old ones in place. Anything you captured from a
previous call is stale after the next one.

### The `vm.runInThisContext` side effect worth knowing

A file's top-level `var H5P` becomes the **global** `H5P`. This is usually invisible, but it
matters the moment you mix the real core with the mock harness in one process — see
[06 · the real EventDispatcher reads `H5P.Event` off the global](./06-gotchas-and-field-notes.md#the-real-eventdispatcher-reads-h5pevent-off-the-global).

---

## 3. Load-time vs. construction-time globals

⚠️ **This is the single most important principle in this document, and the one most likely to
cost you an afternoon.**

Not every global a file needs is needed at the same moment. There are three distinct timings:

| Timing | When the global is read | Consequence if missing |
|---|---|---|
| **Load time** | while `loadScript()` is still executing | **`loadScript` throws.** Must exist *before* the call. |
| **Construction time** | during `new H5P.Foo(...)` | constructor throws |
| **Render / interaction time** | inside `registerDomElements()`, event handlers, … | nothing throws until a spec renders |

### Load-time is the surprising one

Legacy files do real work at evaluation time — most commonly setting up a prototype chain:

```js
// h5p-drag-question.js, at the top level of the IIFE
DragQuestion.prototype = Object.create(H5P.Question.prototype);
```

That line runs **while the script is being evaluated**. So `H5P.Question` must be installed
*before* `loadScript('h5p-drag-question.js')` — not merely before `new H5P.DragQuestion(...)`.
Getting this wrong produces a confusing failure inside `loadScript` rather than in your test
body.

### Practical rule

Before porting a new type, walk the file and sort every `H5P.*` reference into the three
buckets above. Then:

- **Load time** → must be installed, and must be behaviorally adequate for whatever the file
  does with it at load (usually just `.prototype`).
- **Construction time** → must be installed, and faithful enough for the methods your specs
  call.
- **Render time** → only needs to *exist* so nothing throws if a spec ever renders. A stub
  returning a bare DOM node is fine. Full fidelity here is a signal you have crossed into
  e2e territory.

DragQuestion is the worked example: `H5P.jQuery`, `H5P.EventDispatcher`, and `H5P.Question`
are load-time; `H5P.JoubelUI.createTip` and `H5P.Components.Dropzone`/`Draggable` are
render-time only. That split is why its stub set looks lopsided — see
[06 · enumerating globals from a minified bundle](./06-gotchas-and-field-notes.md).

> **Minified files are still Tier-2.** A webpack-built bundle (DragQuestion) is still a plain
> global-IIFE with no module wrapper, so `loadScript` handles it identically. No build step is
> needed to *test* it. The only cost is that enumerating globals means reading minified code.

---

## 4. What gets mocked, and why

The placement rule from [01](./01-test-tiers.md), restated with the reasoning:

| Kind of collaborator | Unit tier uses | Why |
|---|---|---|
| **Standalone public package** (jQuery) | the **real** package | MIT, runs on jsdom, zero H5P runtime. A mock would be strictly worse: more to maintain, less accurate. We want real `$.extend(true, …)` deep-merge semantics. |
| **H5P-internal collaborator** (`H5P.EventDispatcher`, `H5PEditor.Presave`, `H5P.Question`, `H5P.JoubelUI`, `H5P.Components`) | a **mock/stub** | Importing the real one drags in the H5P runtime we are trying to avoid — and for a unit test we *want* it isolated so we can assert interactions and control state. |
| **Pure logic** (`upgrades.js`, `presave.js`, extracted scoring modules) | **nothing** | No DOM, no jQuery, no collaborators beyond `Presave`. Easiest and highest-value targets. |

Two consequences worth internalizing:

- **Mocks are deliberately a strict subset.** The mock `EventDispatcher` implements `on`/
  `off`/`trigger` and nothing else. The real one also has `once`, wildcard `*` listeners, and
  throws on a non-function listener. Those are validated in the core repo's own tests, not
  here, and are **not** in the shared contract. Asserting only the intersection is what makes
  the contract meaningful.
- **You do not verify the mocks yourself.** Mock↔real parity is proven once, centrally, in
  this package's integration tier. Content types inherit it. If a mock lacks something you
  need, [grow the contract here](./03-contracts-and-parity.md) — never work around it locally.

---

## 5. The stub catalogue

What the shared harness gives you, and what each content type has had to add on top. This is
the empirical record from the first three ports.

### Provided by the shared harness (`resetGlobals()`)

| Global | Provided as |
|---|---|
| `H5P.jQuery` | **real** `jquery` |
| `H5P.EventDispatcher` | `makeEventDispatcher()` mock |
| `H5P.createTitle` | identity function |
| `H5PEditor.Presave` | `makePresaveStub()` mock |
| `H5PUpgrades`, `H5PPresave` | empty objects for scripts to populate |

### Layered per type, in `tests/setup/h5p-globals.js`

| Stub | TrueFalse | MultiChoice | DragQuestion | Timing |
|---|:--:|:--:|:--:|---|
| `H5P.TrueFalse.Answer` | ✅ | — | — | construction |
| `H5P.Question` (+ statics) | — | ✅ | ✅ | **load** |
| `H5P.JoubelUI` | — | ✅ | ✅ | render |
| `H5P.Components` | — | — | ✅ | render |
| `H5P.shuffleArray` | — | ✅ | — | construction |

Notes that explain the gaps:

- **TrueFalse has no `H5P.Question` stub** because its unit specs never load the main
  `h5p-true-false.js` — they cover `scoring`, `answer-group`, `upgrades`, and `presave`. It is
  the least-covered of the three at the top level.
- **`H5P.Question` is read both as an instance base and for its statics.** Content types call
  `H5P.Question.call(self, …)` *and* read `H5P.Question.determineOverallFeedback` /
  `H5P.Question.ScorePoints` directly off the constructor. A stub must provide both.
- **Compose `EventDispatcher` per instance, not on the prototype.** The real `H5P.Question`
  extends `H5P.EventDispatcher` per-instance. A stub that binds one shared dispatcher onto
  the prototype leaks listeners between instances constructed in the same test. Use
  `EventDispatcher.call(this)` inside the stub constructor. (MultiChoice's stub predates this
  finding; DragQuestion's is correct.)

> **`H5P.Question` is not really per-type.** It is the base class for *every* question type,
> and it is currently duplicated — and already divergent — between MultiChoice and
> DragQuestion. Promoting it into this package is a known, planned extraction. Until then,
> copy DragQuestion's version, not MultiChoice's.

---

## 6. Unit vs. integration, on the same file

The clearest way to feel the difference is to look at one file tested both ways. Every content
type ships `presave.js`, which runs in the **editor's save pipeline** to compute `maxScore`:

```js
// presave.js — shipped by the content type
H5PPresave['H5P.TrueFalse'] = function (content, finished) {
  var presave = H5PEditor.Presave;                       // ← the collaborator
  if (!presave.checkNestedRequirements(content, 'content.question')) {
    throw new presave.exceptions.InvalidContentSemanticsException('…');
  }
  finished({ maxScore: 1 });
};
```

### Unit — against the mock

```js
// tests/unit/presave.spec.js
beforeEach(function () {
  resetGlobals();                        // installs the MOCK H5PEditor.Presave
  loadScript('presave.js');
  presave = global.H5PPresave['H5P.TrueFalse'];
});

it('yields {maxScore: 1} for valid content', function () {
  let result;
  presave(fixtures.content.withRetryShow(), function (d) { result = d; });
  expect(result).to.deep.equal({ maxScore: 1 });
});
```

Fast, offline, no real core. Answers: **is my logic correct?**

### Integration — against the real `Presave`

```js
// tests/integration/presave-real.spec.js
const real = loadRealCore({ eventDispatcher: false, presave: true });

beforeEach(function () {
  resetGlobals();
  global.H5PEditor.Presave = real.Presave;   // swap the mock for the REAL class
  loadScript('presave.js');
  presave = global.H5PPresave['H5P.TrueFalse'];
});

it('throws the real exception with code H5P-P500', function () {
  expect(function () { presave({ correct: 'true' }, function () {}); })
    .to.throw().with.property('code', 'H5P-P500');
});
```

Same shipped file, same fixtures, **different collaborator**. Answers: **does my code work
against the real thing?**

Note what the integration test asserts: `.code === 'H5P-P500'`. The mock deliberately does
*not* model `.code` (documented drift — the real constructor takes the *name* first). The
shared contract asserts only what both honor, and the content type pins the real-world shape
in its own integration tier. That division is the whole design in miniature.

### Summary

|  | unit | integration |
|---|---|---|
| Collaborators | mocks from this package | real core via `loadRealCore` |
| Speed | milliseconds | milliseconds (still Node, no browser) |
| Deps at run time | `npm install` only | real core packages installed |
| Config | `.mocharc.json` → `tests/unit/**` | `.mocharc.integration.json` → `tests/integration/**` |
| Missing deps | n/a | soft-skip locally, **hard-fail when `CI=true`** |
| Question | "is my logic correct?" | "does it work with the real thing?" |

Both tiers are Node + Mocha and both are fast. **Integration ≠ slow.** The distinction is
*what you run against*, not how long it takes. Browser-level testing is e2e, a separate tier.

---

## 7. Checklist for a new legacy type

1. Write `tests/behavior_spec.md` first — durable expectations with stable IDs
   (`XX-DATA-01`), and which tier will cover each.
2. Read `library.json` `preloadedJs` to learn file order — that is the dependency graph.
3. Walk each file and bucket its `H5P.*` reads into **load / construction / render** time.
4. Scaffold `tests/setup/h5p-globals.js`: `createHarness(LIB_ROOT)` + only the stubs step 3
   proved you need.
5. Start with the pure files — `upgrades.js`, `presave.js`. No DOM, immediate value.
6. Move to extracted or extractable leaf logic (scoring). If logic is trapped inside a
   constructor closure, extract it to its own file, register it in `library.json`, and test
   the leaf.
7. Add integration tests only for **your own** modules against real collaborators. Never
   re-run the generic mock↔real parity suite.
8. Log every surprise in [06 · gotchas & field notes](./06-gotchas-and-field-notes.md).

See [05 · Adding a content type](./05-adding-a-content-type.md) for the step-by-step version
with worked examples.


