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

