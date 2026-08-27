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

### Transitive real-core packages

Both real-core packages are **`dependencies`** of this package (not `devDependencies`).
`devDependencies` are not installed transitively — a consumer that `require()`s this package
via `loadRealCore` would otherwise need to *also* declare `h5p-editor-php-library`/
`h5p-js-library` itself purely so `npm install` fetches something nothing in the consumer's own
code ever imports. That's exactly what happened before this was fixed: every content type
carried a redundant `h5p-editor-php-library` devDependency whose only purpose was to make
`loadRealCore`'s `require('h5p-editor-php-library')` resolve — plumbing that belongs to the
package that owns `loadRealCore` and the parity suite, not to every consumer. (It also meant a
stale copy could get vendored and accidentally committed in a consumer — see the workbench's P3
task notes for the MultiChoice incident this caused.)

Trade-offs of making them `dependencies` here:

- Every consumer now installs both real-core packages even for unit-only work. Acceptable:
  both are small, source-only, no-build.
- The `h5p-php-library` repo → `h5p-js-library` package name mismatch (table above) becomes
  more visible, since it's no longer something each consumer separately opts into.
- A content type that needs `Presave` *outside* `loadRealCore` (a bespoke integration test that
  imports the real editor lib directly) would still declare `h5p-editor-php-library` itself.
  None currently do.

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
`loadRealCore`. It is therefore a dependency of *this* package (both real-core packages are —
see "Transitive real-core packages" below), and consumers get them transitively without ever
declaring them.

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
// a content type's package.json (devDependencies) — the only entry needed
"h5p-js-testing-shared": "github:h5p/h5p-js-testing-shared",
```

```jsonc
// this package's own dependencies (for its parity suite, and transitively for consumers)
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
(pushed + public) — including this package's own `main`. Any local, unpushed edit to this
package (a dependency-shape change, a version bump, a doc update) is invisible to a solo
checkout, and to any in-workspace content type that isn't using the local-linking setup below,
until it's pushed.

## Local development: linking the workspace copy

The `github:` spec above is what makes a content type solo-installable, but it has a real cost
**inside this monorepo**: `github:` is not a semver range, so npm workspaces does **not**
auto-link a sibling workspace package for it the way it would for e.g. `"^0.2.0"`. Verified
directly: even though `libraries/h5p-js-testing-shared` sits right next to every content type as
a workspace member, each content type's own `node_modules/h5p-js-testing-shared` gets its own
separately-fetched, non-symlinked copy of whatever is currently pushed to `origin/main`. Editing
the live checkout under `libraries/h5p-js-testing-shared` has **no effect** on any content
type's tests until that edit is pushed and reinstalled.

Two mechanisms were tried and rejected before landing on the one below:

- **Root-level `overrides`** (`{ "h5p-js-testing-shared": "file:libraries/h5p-js-testing-shared" }`)
  — `npm install` hard-fails with `EOVERRIDE: conflicts with direct dependency`. npm refuses an
  override that targets a package which is itself a workspace member.
- **Manual `npm link`** — works the moment you run it, but does not survive the next plain
  `npm install`: a fresh install re-fetches and re-vendors each content type's own copy from
  GitHub, silently undoing the link. Not durable enough to rely on.

What actually works: a small idempotent script, run explicitly (not as a `postinstall` hook —
both this repo and the workbench scaffold set `ignore-scripts=true` deliberately, as a
supply-chain guard against arbitrary lifecycle scripts from any dependency, and this task does
not touch that), that replaces each content type's vendored copy with a symlink to the live
workspace checkout:

```bash
npm run link:js-testing
```

Run it once after `npm install` (and again any time you suspect it's gone stale, e.g. after
adding a new content type). It's safe to re-run — it's a no-op for anything already correctly
symlinked, and it no-ops entirely outside this monorepo (a solo checkout has no
`libraries/h5p-js-testing-shared` to link to, so it just keeps npm's normal GitHub-fetched
copy). See `scripts/link-js-testing.sh`.

## CI

This package ships `.github/workflows/ci.yml`:

1. `npm install` (fetches the pinned real core from GitHub).
2. `npm run test:unit` — contracts vs. the mocks (offline).
3. `npm run test:integration` with `CI=true` — the **same** contracts vs. the **real** core,
   **hard-failing** if the real deps didn't resolve.

That job is the authoritative parity net the whole ecosystem trusts.

