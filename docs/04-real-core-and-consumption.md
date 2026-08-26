# 04 · Real core & consumption

The integration tier runs against the **real** H5P core JS. Rather than checking out the PHP
repos and loading files by path, we consume the real code as **versioned packages**.

## The real-core packages

These are the upstream H5P repos, made importable **additively** (a root `package.json` +
a curated no-build entry; no existing files moved):

| Package name | From repo | Curated exports |
|---|---|---|
| `h5p-js-library` | `h5p-php-library` | `EventDispatcher`, `Event`, `XAPIEvent`, `Version`, `utils`, and the mutated `H5P` namespace |
| `h5p-editor-php-library` | `h5p-editor-php-library` | `Presave` (with `checkNestedRequirements` + `exceptions`) |

Both install **no-build**: `npm install github:…` runs `prepare` (which they don't need), not
the publish/build lifecycle, so a plain `require()` works with no compile step. A tight
`files` whitelist ships only the curated surface.

## Why a content type's tests need the *editor* library

This surprises everyone, so it is worth stating plainly: **`h5p-editor-php-library` is not
here for the editing UI.** It is here for one small, pure, DOM-free class.

Every content type ships a file called **`presave.js`** at its root. Despite living in the
content type, that file does not run in the player — it runs inside the **editor's save
pipeline**, computing `maxScore` when an author saves content so the host LMS knows the point
value without instantiating the player. And it reads its helpers off `H5PEditor.Presave`:

```js
H5PPresave['H5P.TrueFalse'] = function (content, finished) {
  var presave = H5PEditor.Presave;                        // ← lives in h5p-editor-php-library
  if (!presave.checkNestedRequirements(content, 'content.question')) {
    throw new presave.exceptions.InvalidContentSemanticsException('…');
  }
  finished({ maxScore: 1 });
};
```

So `Presave` is a **collaborator of a file the content type ships**, and it happens to live in
the editor repo (`scripts/h5peditor-pre-save.js`). Nothing about the editor runtime, DOM, or
UI comes along — the curated `src/presave.js` entry supplies minimal `H5PEditor.libraryFromString`
/ `H5PEditor.t` fallbacks so the class works standalone.

Which tier uses which:

| Tier | Uses the real package? | How |
|---|---|---|
| **unit** (`tests/unit/presave.spec.js`) | ❌ no | `makePresaveStub()` from this package |
| **integration** (`tests/integration/presave-real.spec.js`) | ✅ yes | `loadRealCore({ presave: true })` |
| **parity** (this package's integration tier) | ✅ yes | the Presave contract, run against the real class |

**Content types never `require('h5p-editor-php-library')` directly** — they always go through
`loadRealCore`. It is therefore a dependency of *this* package, and consumers get it
transitively. See "Consuming this package + the real core" below.

## `loadRealCore(opts)`

The bridge from a test to the real implementations. **Presence-gated** — it never throws when
a real source is absent; it returns `found` flags so tests can gate:

```js
const { loadRealCore } = require('h5p-js-testing-shared');
const real = loadRealCore({ eventDispatcher: true, presave: true });
// real.EventDispatcher, real.Event, real.Presave, real.H5P, real.found = { eventDispatcher, presave }
```

Presence policy:

- **soft-skip locally** — a dev box may not have the real packages; the integration suite
  skips cleanly.
- **hard-fail in CI** — CI installs the pinned packages, so a missing dep there means the net
  has rotted. Gate on `process.env.CI` (GitHub Actions sets `CI=true` automatically):

```js
before(function () {
  if (!real.found.eventDispatcher || !real.found.presave) {
    if (process.env.CI) throw new Error('Real core did not resolve but CI requires it');
    this.skip();
  }
});
```

## Consuming this package + the real core (GitHub pinning)

Nothing here is published to npm — everything is consumed via **GitHub URLs**.

```jsonc
// a content type's package.json  (devDependencies)
"h5p-js-testing-shared":   "github:h5p/h5p-js-testing-shared",           // this package (root URL = default branch)
"h5p-editor-php-library":  "github:h5p/h5p-editor-php-library#<ref>",    // only if you write your own Presave integration test
```

```jsonc
// this package's own devDependencies (for its parity suite)
"h5p-js-library":          "github:h5p/h5p-php-library#<ref>",
"h5p-editor-php-library":  "github:h5p/h5p-editor-php-library#<ref>",
```

### Ref discipline

- **Prefer a pinned commit or tag** (`#<sha>` / `#v1.2.3`) — reproducible.
- A **bare URL or branch** (`github:owner/repo` / `#some-branch`) tracks a *moving* tip; npm
  freezes whatever it resolved into `package-lock.json`, so new pushes aren't picked up until
  you refresh the lock. Fine while iterating; tighten to a commit/tag before "stable."
- `github:` resolves to `git+ssh` when an SSH key is present and falls back to `git+https` for
  **public** repos, so CI without a key still fetches them. Force https with
  `git+https://github.com/owner/repo#<ref>` if a runner must avoid SSH.

### Standalone caveat

A content type is only **solo-installable** if *every* GitHub ref it depends on is resolvable
(pushed + public). Inside the monorepo, sibling packages resolve via the `libraries/*`
workspace even before they're pushed; a truly standalone checkout needs the pushed refs.

## CI

This package ships `.github/workflows/ci.yml`:

1. `npm install` (fetches the pinned real core from GitHub).
2. `npm run test:unit` — contracts vs. the mocks (offline).
3. `npm run test:integration` with `CI=true` — the **same** contracts vs. the **real** core,
   **hard-failing** if the real deps didn't resolve.

That job is the authoritative parity net the whole ecosystem trusts.

