# 01 · Test tiers

Every test belongs to exactly one of three **execution tiers**. Choosing the right tier is
the first decision you make — it determines what you mock, what you install, and how fast
the test runs.

## The three tiers

| Tier | Runs the code against… | Dependencies at run time | Command | Lives in |
|---|---|---|---|---|
| **unit** | **mocks** of H5P-internal collaborators + real public libs (jQuery) | none beyond `npm install` — **offline** | `npm test` / `npm run test:unit` | `tests/unit/` |
| **integration** | the **real** H5P core JS (and/or real sibling libraries) | the real packages installed (GitHub devDeps) | `npm run test:integration` | `tests/integration/` |
| **e2e** | the full H5P player in a real browser | Playwright + a built package | `npm run test:e2e` | `tests/e2e/` |

`npm test` is **always** the unit tier and must pass **standalone and offline** (a fresh
`cd <library> && npm install && npm test`, no monorepo, no `h5p-cli`, no live core).
`test:integration` is opt-in (`--if-present` from an orchestrator).

## The mock-vs-real placement rule

This is the rule that decides what a unit test is allowed to touch:

- **Standalone public packages → use the real thing.** jQuery is MIT and runs on jsdom, so
  we import real `jquery`. No mock to maintain, no accuracy gap.
- **H5P-internal collaborators → mock/stub them in unit.** `H5P.EventDispatcher`,
  `H5PEditor.Presave`, `H5P.Question`, `H5P.JoubelUI`, `H5P.Components.*`, and per-type
  collaborators (e.g. `H5P.TrueFalse.Answer`) are not standalone packages — importing them
  "real" drags in the H5P runtime we're trying to avoid, and for a unit test we *want* them
  isolated so we can assert interactions.
- **Pure files → no DOM/jQuery at all** (`upgrades.js`, `presave.js`). These are the easiest,
  highest-value first targets.

> **Why this rule exists at all** — i.e. what "H5P-internal" means structurally, and why you
> can't just `require()` these files — is covered in
> [07 · Testing legacy code](./07-testing-legacy-code.md).

## Why the split exists

- **Speed & reproducibility:** the unit tier has no network, no browser, no real core, so it
  runs in milliseconds and passes anywhere.
- **Confidence:** the integration tier proves the shipped code works against the *real*
  collaborators, catching anything the mocks simplify away.
- **Independent oracle:** the mocks (this package) and the real core (separate packages) come
  from **different sources**, so running the same contract against both is a genuine
  cross-check, not a tautology. See [03 · Contracts & parity](./03-contracts-and-parity.md).

## What goes where — quick reference

| You're testing… | Tier | Against |
|---|---|---|
| `upgrades.js` param transforms | unit | (pure — no collaborators) |
| `presave.js` validation logic | unit | **mock** `H5PEditor.Presave` |
| `presave.js` **with the real Presave** | integration | real `h5p-editor-php-library` |
| A pure leaf module (scoring, mapping) | unit | (pure) |
| Event wiring between components | unit | **mock** `EventDispatcher` |
| "Does the mock match the real core?" | integration | **this package's** parity suite (don't duplicate per type) |
| Full render / xAPI / state round-trip | e2e | real player |

