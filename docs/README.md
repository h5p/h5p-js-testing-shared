# docs/ — h5p-js-testing-shared

Permanent, living documentation for the shared H5P JS testing patterns. Start with
[`AGENTS.md`](../AGENTS.md) at the repo root for orientation, then read these in order.

## Reading order

| # | Doc | What it covers | Stability |
|---|---|---|---|
| 01 | [Test tiers](./01-test-tiers.md) | unit / integration / e2e; the mock-vs-real placement rule | stable |
| 02 | [The shared harness](./02-shared-harness.md) | `createHarness`, loading legacy global-IIFE scripts, the generic mocks | stable |
| 03 | [Contracts & parity](./03-contracts-and-parity.md) | contract suites, "where parity lives", grow-the-contract | stable |
| 04 | [Real core & consumption](./04-real-core-and-consumption.md) | the real core packages, GitHub pinning, `loadRealCore`, CI | evolving |
| 05 | [Adding a content type](./05-adding-a-content-type.md) | **the how-to guide** (MultiChoice/Drag/…), step-by-step + tips | evolving |
| 06 | [Gotchas & field notes](./06-gotchas-and-field-notes.md) | surprises and their fixes — **append as you learn** | living log |

## How to use these

- **Humans:** read 01→03 once for the model, keep 05 open while adding a type, and skim 06
  before you start (it will save you hours).
- **Agents:** load [`AGENTS.md`](../AGENTS.md) + [05](./05-adding-a-content-type.md) +
  [06](./06-gotchas-and-field-notes.md) into context before writing tests for a new type.

## Maintenance

Treat docs as code. Any change to the harness API, the tier rules, or the pinning strategy
**must** update the matching doc in the same change. New surprises go in
[06](./06-gotchas-and-field-notes.md).

