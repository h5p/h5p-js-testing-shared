# 03 · Contracts & parity

The mocks in this package are only trustworthy if they behave like the real H5P core. We
prove that with **contract suites** run **both** ways — against the mock and against the real
implementation. When both pass, the mock is a faithful stand-in; any drift shows up as a
failure in one tier.

## Contract suites are runner-agnostic factories

A contract describes behavior of "an implementation of X" without knowing which
implementation or which test runner. Each contract is a function that takes a factory for the
implementation and the runner globals:

```js
// signature
contract(getImpl, { describe, it, expect });
```

This package ships two:

```js
const { contracts } = require('h5p-js-testing-shared');
const { expect } = require('chai');
const ctx = { describe, it, expect };

// against the mock (unit tier)
contracts.eventDispatcher(() => new (makeEventDispatcher())(), ctx);
contracts.presave(() => makePresaveStub(), ctx);

// against the real core (integration tier)
const real = loadRealCore();
contracts.eventDispatcher(() => new real.EventDispatcher(), ctx);
contracts.presave(() => real.Presave, ctx);
```

Because the runner is injected, the contract files carry no Mocha/Chai dependency and can run
under any framework.

### Scope discipline

A contract asserts **only** what *both* the mock and the real implementation honor — the
shared surface. Real-only behavior (e.g. `EventDispatcher.once`, wildcard `*`) is **not** in
the contract; it's validated in the core repo's own tests. Deliberately-not-asserted drift
(e.g. the exact `.name`/`.code` of `InvalidContentSemanticsException`) is documented in the
mock and the contract.

## Where parity lives (do NOT duplicate it per content type)

Generic mock↔real parity is a property of the **(mock, real) pair**, and the mock lives here.
So it is verified **once, in this package** (`npm run test:integration`). Content types then
**trust it transitively** by consuming the mocks via a versioned dependency.

Concretely:

- **Content types run mock-based unit tests only** for the generic collaborators
  (`EventDispatcher`, `Presave`). They do **not** re-run the generic contract against the real
  core — that would repeat the same invariant O(N) times.
- **Content types keep their OWN integration tests** for *their own modules* against real
  dependencies (e.g. TrueFalse's shipped `presave.js` vs. the real `Presave`). Different
  category — "does my code work with the real thing" — which this package knows nothing about.
- **New real behavior a mock lacks → grow the contract *here*** (extend the mock **and** the
  contract together), not a bespoke per-repo test. This keeps the shared surface the single
  source of truth.

## What makes the transitive trust sound

1. This package's **parity CI is authoritative and hard-fails** on drift (the integration job
   sets `CI=true`, so a missing real dependency fails instead of silently skipping).
2. **Verify-what-you-ship:** the mock a content type imports is the *same* module this package
   validates.
3. **Versioning discipline:** when the mock — or the real-core ref it validates against —
   changes, this package's version bumps, so any version a content type resolves has already
   passed parity.
4. The guarantee only covers the **contract surface** defined here. Anything a content type
   needs beyond that surface is the trigger to **expand the contract**.

## Adding to a contract (the common evolution)

When a new content type needs a collaborator behavior the mock doesn't have yet:

1. Add the behavior to the **mock** (`src/mocks.js`).
2. Add an assertion to the **contract** (`src/contracts/*.contract.js`) — only if the real
   implementation also honors it.
3. Run `npm run test:integration` to confirm the real core passes the new assertion (parity).
4. Now every content type can rely on it via the mock, with the parity net covering it.

